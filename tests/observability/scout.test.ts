import * as Sentry from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TokenCheck } from "@/lib/score/check";
import { createScout } from "@/lib/scout/run";
import { MINT, cleanMint, healthyMarket } from "../score/factories";
import type { FakeSentry } from "./fake-sentry";

vi.mock("@sentry/nextjs", async () => (await import("./fake-sentry")).createFakeSentry());
const fake = Sentry as unknown as FakeSentry;
const OTHER = "So11111111111111111111111111111111111111112";
const THIRD = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function result(mint: string, errors: TokenCheck["data"]["errors"] = {}): TokenCheck {
  return {
    mint,
    verdict: "caution",
    signals: [],
    data: { market: healthyMarket(), mint: cleanMint({ mint }), holders: null, errors },
    checkedAt: "2026-12-09T12:00:00.000Z",
  };
}

function scout(overrides: Partial<Parameters<typeof createScout>[0]> = {}) {
  return createScout({
    candidates: async () => ({ source: "megafilter", mints: [MINT, OTHER, THIRD] }),
    check: async (mint) => {
      if (mint === THIRD) throw new Error("https://rpc.test/?api-key=test-key-not-real");
      return result(mint, mint === OTHER ? { market: "timeout" } : {});
    },
    summarize: async () => ({ text: "Some tokens raised warnings.", source: "rules" }),
    channel: { alreadyPosted: async () => false, post: async () => {} },
    errorKind: () => "timeout",
    now: () => new Date("2026-12-09T12:00:05Z"),
    ...overrides,
  });
}

beforeEach(() => {
  fake.spans.length = 0;
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("scout run trace", () => {
  it("one agent run with every step inside it, and the counts on the run", async () => {
    await scout().run();
    const [run, ...steps] = fake.spans;
    expect(run).toMatchObject({
      op: "gen_ai.invoke_agent",
      name: "invoke_agent new-pool-scout",
      attributes: {
        "staysafe.scout.status": "posted",
        "staysafe.scout.source": "megafilter",
        "staysafe.tokens.candidates": 3,
        "staysafe.tokens.checked": 2,
        "staysafe.tokens.failed": 1,
        "staysafe.tokens.partial": 1,
        "staysafe.tokens.flagged": 2,
        "staysafe.answer.source": "rules",
      },
    });
    expect(steps.map((s) => s.attributes["gen_ai.tool.name"])).toEqual([
      "telegram_find_brief",
      "check_token",
      "check_token",
      "check_token",
      "telegram_post_brief",
    ]);
    expect(steps.every((s) => s.op === "gen_ai.execute_tool" && s.parent === run)).toBe(true);
    const byMint = (mint: string) => steps.find((s) => s.attributes["staysafe.mint"] === mint)!;
    expect(byMint(OTHER).attributes).toMatchObject({ "staysafe.check.partial": true, "staysafe.check.error.market": "timeout" });
    expect(byMint(THIRD).status).toEqual({ code: 2, message: "timeout" });
    expect(fake.captureException).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([steps.map((s) => s.attributes), String(fake.captureException.mock.calls[0]![0])])).not.toContain("api-key");
  });

  it("concurrent triggers are one run; a repeat the same day is a short run", async () => {
    const s = scout();
    await Promise.all([s.run(), s.run()]);
    expect(fake.spans.filter((x) => x.op === "gen_ai.invoke_agent")).toHaveLength(1);
    fake.spans.length = 0;
    await s.run();
    expect(fake.spans).toHaveLength(1);
    expect(fake.spans[0]!.attributes["staysafe.scout.status"]).toBe("already_posted");
  });

  it("a failed post marks the step and the run with its kind", async () => {
    const down = { alreadyPosted: async () => false, post: () => Promise.reject(new Error("down")) };
    await expect(scout({ channel: down }).run()).rejects.toThrow("down");
    expect(fake.spans[0]!.status).toEqual({ code: 2, message: "timeout" });
    expect(fake.spans.at(-1)).toMatchObject({ name: "execute_tool telegram_post_brief", status: { code: 2 } });
  });
});
