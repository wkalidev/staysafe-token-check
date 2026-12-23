import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createExplainer, type LlmClient } from "@/lib/explain/ai";
import {
  EXPLANATION_TTL_SECONDS,
  createKvExplanationCache,
  createMemoryExplanationCache,
  explanationKey,
  type ExplanationCache,
} from "@/lib/explain/cache";
import { KvError } from "@/lib/kv";
import type { TokenCheck } from "@/lib/score/check";
import type { Signal } from "@/lib/score/types";
import { MINT, cleanMint, healthyMarket } from "../score/factories";

const GOOD = "Nobody can create more of this token, which protects holders from dilution.";
const OTHER_MINT = "So11111111111111111111111111111111111111112";
const ignored = (claimed: string): Signal => ({
  id: "implausible_pools",
  severity: "info",
  label: `1 pool ignored: ${claimed} claimed on little trading`,
  detail: "",
});

function check(overrides: Partial<TokenCheck> = {}): TokenCheck {
  return {
    mint: MINT,
    verdict: "looks_ok",
    signals: [ignored("$1,494,983,926")],
    data: { market: healthyMarket(), mint: cleanMint(), holders: null, errors: {} },
    checkedAt: "2026-12-08T12:00:00.000Z",
    ...overrides,
  };
}

function setup(cache: ExplanationCache = createMemoryExplanationCache(), answer = GOOD) {
  const complete = vi.fn<LlmClient["complete"]>(() => Promise.resolve(answer));
  return { complete, explainer: createExplainer({ client: { model: "m", complete }, cache }) };
}

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  logged.mockRestore();
  vi.useRealTimers();
});

describe("cached explanations", () => {
  it("same token and findings: one model call, for any chat, even when the figures moved", async () => {
    const { complete, explainer } = setup();
    expect(await explainer.explain(check(), 1)).toEqual({ text: GOOD, source: "ai" });
    const later = check({ signals: [ignored("$1,486,776,107")] });
    expect(await explainer.explain(later, 2)).toEqual({ text: GOOD, source: "ai" });
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("lasts an hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = Date.now();
    const { complete, explainer } = setup();
    await explainer.explain(check(), 1);
    vi.setSystemTime(start + EXPLANATION_TTL_SECONDS * 1000 - 1);
    await explainer.explain(check(), 1);
    expect(complete).toHaveBeenCalledTimes(1);
    vi.setSystemTime(start + EXPLANATION_TTL_SECONDS * 1000);
    await explainer.explain(check(), 1);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("another token, verdict, finding, wording, model or prompt has another key", () => {
    const paused = (label: string) => check({ signals: [{ id: "pausable", severity: "critical", label, detail: "" }] });
    const keys = [
      explanationKey(check(), "m", "p"),
      explanationKey(check({ mint: OTHER_MINT }), "m", "p"),
      explanationKey(check({ verdict: "caution" }), "m", "p"),
      explanationKey(check({ signals: [] }), "m", "p"),
      explanationKey(check({ signals: [{ ...ignored("$1"), severity: "warn" }] }), "m", "p"),
      explanationKey(paused("Transfers can be paused"), "m", "p"),
      explanationKey(paused("Transfers are paused right now"), "m", "p"),
      explanationKey(check(), "m2", "p"),
      explanationKey(check(), "m", "p2"),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.join()).not.toContain(MINT);
  });

  it("never keeps the rule-based text: the next check asks the model again", async () => {
    const { complete, explainer } = setup(undefined, "This token is safe.");
    expect((await explainer.explain(check(), 1)).source).toBe("rules");
    await explainer.explain(check(), 1);
    expect(complete).toHaveBeenCalledTimes(4); // each one asked, rejected, and retried
  });

  it("a hit uses none of the chat's AI limit; follow-up answers are never cached", async () => {
    const { complete, explainer } = setup();
    for (let i = 0; i < 20; i++) expect((await explainer.explain(check(), 1)).source).toBe("ai");
    expect(complete).toHaveBeenCalledTimes(1);
    await explainer.followUp(check(), "why?", 1, "reply");
    await explainer.followUp(check(), "why?", 1, "reply");
    expect(complete).toHaveBeenCalledTimes(3);
  });

  it("stored text that breaks a rule is not shown", async () => {
    const { complete, explainer } = setup({ get: async () => "Buy now at scam.io", set: async () => {} });
    expect(await explainer.explain(check(), 1)).toEqual({ text: GOOD, source: "ai" });
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("memory is bounded, dropping the oldest", async () => {
    const cache = createMemoryExplanationCache(2);
    for (const key of ["a", "b", "c"]) await cache.set(key, key);
    expect(await Promise.all(["a", "b", "c"].map((k) => cache.get(k)))).toEqual([null, "b", "c"]);
  });
});

describe("KV store", () => {
  it("writes with a one-hour expiry under a hashed key, and reads it back", async () => {
    const stored = new Map<unknown, unknown>();
    const command = vi.fn(async ([name, key, value]: (string | number)[]) =>
      name === "SET" ? (stored.set(key, value), "OK") : (stored.get(key) ?? null),
    );
    const { explainer } = setup(createKvExplanationCache(command));
    await explainer.explain(check(), 1);
    expect(command).toHaveBeenLastCalledWith(["SET", expect.stringMatching(/^staysafe:explain:v1:[0-9a-f]{64}$/), GOOD, "EX", 3600]);
    // Another instance: its own explainer, the same store.
    const other = setup(createKvExplanationCache(command));
    expect(await other.explainer.explain(check(), 9)).toEqual({ text: GOOD, source: "ai" });
    expect(other.complete).not.toHaveBeenCalled();
  });

  it("a failing store never costs the user an answer", async () => {
    const { complete, explainer } = setup(createKvExplanationCache(() => Promise.reject(new KvError("timeout"))));
    expect(await explainer.explain(check(), 1)).toEqual({ text: GOOD, source: "ai" });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls).toEqual([
      ["[explain] cache read failed", { kind: "timeout" }],
      ["[explain] cache write failed", { kind: "timeout" }],
    ]);
  });
});
