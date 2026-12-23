import * as Sentry from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createExplainer, createGroqClient, type Explainer } from "@/lib/explain/ai";
import { createMemoryExplanationCache } from "@/lib/explain/cache";
import { summarizeScout } from "@/lib/explain/scout";
import { breakers } from "@/lib/net/breaker";
import { agentSpan } from "@/lib/observability/spans";
import { createRateLimiter } from "@/lib/rate-limit";
import type { TokenCheck } from "@/lib/score/check";
import { jsonResponse, mockFetch } from "../helpers";
import { MINT, cleanMint, healthyMarket } from "../score/factories";
import type { FakeSentry, FakeSpan } from "./fake-sentry";

vi.mock("@sentry/nextjs", async () => (await import("./fake-sentry")).createFakeSentry());
const fake = Sentry as unknown as FakeSentry;

const KEY = "gsk_test_key_not_real_000";
const CHAT_ID = 987654321;
const QUESTION = "is my private question kept out of the trace?";
const GOOD = "Nobody can create more of this token, which protects holders from dilution.";
const BAD = "This token is safe.";
const CHECK: TokenCheck = {
  mint: MINT,
  verdict: "looks_ok",
  signals: [],
  data: { market: healthyMarket(), mint: cleanMint(), holders: null, errors: {} },
  checkedAt: "2026-12-08T12:00:00.000Z",
};
const USAGE = {
  prompt_tokens: 500,
  completion_tokens: 60,
  total_tokens: 560,
  prompt_tokens_details: { cached_tokens: 128 },
  completion_tokens_details: { reasoning_tokens: 20 },
};

const completion = (content: string, extra: object = {}) =>
  jsonResponse({
    id: "chatcmpl-1",
    model: "openai/gpt-oss-20b",
    choices: [{ finish_reason: "stop", message: { role: "assistant", content } }],
    usage: USAGE,
    ...extra,
  });

function answers(...responses: (() => Response)[]) {
  let i = 0;
  mockFetch(() => responses[Math.min(i++, responses.length - 1)]!());
}
const client = () => createGroqClient({ apiKey: KEY, model: "openai/gpt-oss-20b" });
const explainer = (): Explainer => createExplainer({ client: client() });
const names = () => fake.spans.map((s) => s.name);
const agent = () => fake.spans[0] as FakeSpan;

beforeEach(() => {
  fake.spans.length = 0;
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("bot answers", () => {
  it("one agent run: a model call with its metadata, then the validator", async () => {
    answers(() => completion(GOOD));
    expect(await explainer().explain(CHECK, CHAT_ID)).toEqual({ text: GOOD, source: "ai" });
    expect(names()).toEqual([
      "invoke_agent telegram-explainer",
      "chat openai/gpt-oss-20b",
      "execute_tool validate_answer",
    ]);
    expect(agent()).toMatchObject({
      op: "gen_ai.invoke_agent",
      parent: null,
      attributes: {
        "gen_ai.operation.name": "invoke_agent",
        "gen_ai.agent.name": "telegram-explainer",
        "staysafe.validator.result": "accepted",
        "staysafe.retry.used": false,
        "staysafe.fallback.used": false,
        "staysafe.breaker.state": "closed",
        "staysafe.answer.source": "ai",
      },
    });
    expect(fake.spans[1]!.parent).toBe(agent());
    expect(fake.spans[1]).toMatchObject({
      op: "gen_ai.chat",
      attributes: {
        "gen_ai.operation.name": "chat",
        "gen_ai.provider.name": "groq",
        "gen_ai.agent.name": "telegram-explainer",
        "gen_ai.request.model": "openai/gpt-oss-20b",
        "gen_ai.response.model": "openai/gpt-oss-20b",
        "gen_ai.response.finish_reasons": '["stop"]',
        "gen_ai.usage.input_tokens": 500,
        "gen_ai.usage.output_tokens": 60,
        "gen_ai.usage.total_tokens": 560,
        "gen_ai.usage.cache_read.input_tokens": 128,
        "gen_ai.usage.reasoning.output_tokens": 20,
        "staysafe.llm.attempt": 1,
      },
    });
  });

  it("a rejected answer: the rule, the retry as a second model call, then accepted", async () => {
    answers(() => completion(BAD), () => completion(GOOD));
    await explainer().explain(CHECK, CHAT_ID);
    const [, chat1, check1, chat2, check2] = fake.spans;
    expect(fake.spans).toHaveLength(5);
    expect([chat1!.attributes["staysafe.llm.attempt"], chat2!.attributes["staysafe.llm.attempt"]]).toEqual([1, 2]);
    expect(check1!.attributes).toMatchObject({ "staysafe.validator.result": "rejected", "staysafe.validator.rule": "safe" });
    expect(check2!.attributes["staysafe.validator.result"]).toBe("accepted");
    expect(agent().attributes).toMatchObject({
      "staysafe.retry.used": true,
      "staysafe.validator.result": "accepted",
      "staysafe.validator.rule": "safe",
      "staysafe.fallback.used": false,
    });
  });

  it("shows misread_pool when an answer calls an ignored pool hidden", async () => {
    const misread = "A large pool that was not fully accounted for suggests some activity may be hidden from the public view.";
    answers(() => completion(misread), () => completion(GOOD));
    expect((await explainer().explain(CHECK, CHAT_ID)).source).toBe("ai");
    expect(fake.spans[2]!.attributes["staysafe.validator.rule"]).toBe("misread_pool");
    expect(agent().attributes["staysafe.validator.rule"]).toBe("misread_pool");
  });

  it.each([
    ["rejected twice", () => completion(BAD), "rejected", "rejected", 0],
    ["rate limited", () => jsonResponse({}, 429), "rate_limited", "rate_limited", 1],
    ["an HTTP error", () => jsonResponse({}, 500), "error", "http", 1],
    ["a timeout", () => { throw Object.assign(new Error("x"), { name: "TimeoutError" }); }, "timeout", "timeout", 1],
    ["no content", () => completion(""), "error", "invalid_response", 1],
  ] as const)("falls back when %s, with the reason", async (_name, response, reason, errorKind, issues) => {
    answers(response as () => Response);
    expect((await explainer().explain(CHECK, CHAT_ID)).source).toBe("rules");
    const expected = { "staysafe.fallback.reason": reason, "staysafe.fallback.error_kind": errorKind };
    expect(agent().attributes).toMatchObject({ "staysafe.fallback.used": true, "staysafe.answer.source": "rules", ...expected });
    expect(fake.spans.at(-1)).toMatchObject({ name: "execute_tool rule_based_fallback", attributes: expected });
    expect(fake.captureException).toHaveBeenCalledTimes(issues);
  });

  // The headers Groq really sent on 2026-12-23, when the daily quota was used up.
  const DAILY = {
    "retry-after": "864",
    "x-ratelimit-limit-requests": "100",
    "x-ratelimit-remaining-requests": "0",
    "x-ratelimit-reset-requests": "24h0m0s",
  };

  it("a 429 shows which Groq limit was hit and what is left, without Groq's message", async () => {
    const message = "Rate limit reached for model `m` in organization `org_private` on requests per day (RPD): Limit 100";
    answers(() => jsonResponse({ error: { message } }, 429, DAILY));
    await explainer().explain(CHECK, CHAT_ID);
    expect(fake.spans[1]!.attributes).toMatchObject({
      "staysafe.ratelimit.hit": "requests_per_day",
      "staysafe.ratelimit.limit_requests": 100,
      "staysafe.ratelimit.remaining_requests": 0,
      "staysafe.ratelimit.reset_requests": "24h0m0s",
      "staysafe.ratelimit.retry_after": 864,
    });
    expect(agent().attributes).toMatchObject({
      "staysafe.fallback.reason": "rate_limited",
      "staysafe.fallback.limit_source": "groq",
    });
    expect(JSON.stringify(fake.spans.map((s) => s.attributes))).not.toContain("org_private");
  });

  it.each([
    [{ error: { message: "on tokens per day (TPD): Limit 200000" } }, DAILY, "tokens_per_day"],
    [{}, DAILY, "requests_per_day"],
    [{}, { "x-ratelimit-remaining-tokens": "0" }, "tokens_per_minute"],
    [{}, {}, "unknown"],
  ])("names the limit from the message, else from the headers", async (body, headers, hit) => {
    answers(() => jsonResponse(body, 429, headers));
    await explainer().explain(CHECK, CHAT_ID);
    expect(fake.spans[1]!.attributes["staysafe.ratelimit.hit"]).toBe(hit);
  });

  it("a short wait: the refused call and the retry are two model spans", async () => {
    const left = { "x-ratelimit-remaining-requests": "42", "x-ratelimit-remaining-tokens": "<b>", "x-ratelimit-reset-tokens": "7.66s" };
    answers(() => jsonResponse({}, 429, { "retry-after": "0.01" }), () => {
      const ok = completion(GOOD);
      for (const [k, v] of Object.entries(left)) ok.headers.set(k, v);
      return ok;
    });
    expect((await explainer().explain(CHECK, CHAT_ID)).source).toBe("ai");
    const [run, refused, retried] = fake.spans;
    expect(refused!.attributes).toMatchObject({ "error.type": "rate_limited", "staysafe.llm.attempt": 1 });
    expect(retried!.attributes).toMatchObject({
      "staysafe.llm.attempt": 2,
      "staysafe.ratelimit.remaining_requests": 42,
      "staysafe.ratelimit.reset_tokens": "7.66s",
    });
    expect(retried!.attributes).not.toHaveProperty("staysafe.ratelimit.remaining_tokens");
    expect(retried!.attributes).not.toHaveProperty("staysafe.ratelimit.hit");
    expect(run!.attributes).toMatchObject({ "staysafe.ratelimit.waited_seconds": 0.01, "staysafe.fallback.used": false });
  });

  it("an open circuit: no model span, since nothing was sent", async () => {
    for (let i = 0; i < 3; i++) breakers.groq.failure();
    await explainer().explain(CHECK, CHAT_ID);
    expect(names()).toEqual(["invoke_agent telegram-explainer", "execute_tool rule_based_fallback"]);
    expect(agent().attributes).toMatchObject({ "staysafe.breaker.state": "open", "staysafe.fallback.reason": "circuit_open" });
  });

  it("the chat's own limit, and no model configured, are their own reasons", async () => {
    const none = createRateLimiter({ limit: 1, windowMs: 60_000 });
    none.check(`chat:${CHAT_ID}`);
    await createExplainer({ client: client(), perMinute: none }).explain(CHECK, CHAT_ID);
    expect(agent().attributes).toMatchObject({
      "staysafe.fallback.reason": "rate_limited",
      "staysafe.fallback.limit_source": "internal",
    });
    expect(names()).not.toContain("chat openai/gpt-oss-20b");
    fake.spans.length = 0;
    await createExplainer({ client: null }).explain(CHECK, CHAT_ID);
    expect(agent().attributes["staysafe.fallback.reason"]).toBe("not_configured");
  });

  it("shows a cache miss, then a hit with no model call", async () => {
    answers(() => completion(GOOD));
    const e = createExplainer({ client: client(), cache: createMemoryExplanationCache() });
    await e.explain(CHECK, CHAT_ID);
    expect(agent().attributes["staysafe.explain.cache"]).toBe("miss");
    fake.spans.length = 0;
    await e.explain(CHECK, CHAT_ID);
    expect(names()).toEqual(["invoke_agent telegram-explainer"]);
    expect(agent().attributes).toMatchObject({ "staysafe.explain.cache": "hit", "staysafe.answer.source": "ai" });
    fake.spans.length = 0;
    await e.followUp(CHECK, QUESTION, CHAT_ID, "reply");
    expect(agent().attributes).not.toHaveProperty("staysafe.explain.cache");
  });

  it("odd or missing usage never breaks an answer", async () => {
    answers(() => completion(GOOD, { usage: { prompt_tokens: "many" }, model: 5, id: null }));
    expect((await explainer().explain(CHECK, CHAT_ID)).source).toBe("ai");
    expect(fake.spans[1]!.attributes).not.toHaveProperty("gen_ai.usage.input_tokens");
    expect(fake.spans[1]!.attributes["gen_ai.response.model"]).toBe("openai/gpt-oss-20b");
  });

  it("privacy: no question, answer, prompt, token, chat id or key in any span or issue", async () => {
    answers(() => completion(BAD), () => completion(GOOD), () => jsonResponse({}, 500));
    const e = explainer();
    await e.followUp(CHECK, QUESTION, CHAT_ID, "reply");
    await e.followUp(CHECK, QUESTION, CHAT_ID, "reply");
    expect(agent().name).toBe("invoke_agent telegram-follow-up");
    const sent = JSON.stringify([
      fake.spans.map((s) => [s.op, s.name, s.attributes, s.status]),
      fake.captureException.mock.calls.map(([error, hint]) => [String(error), hint]),
    ]);
    for (const secret of [QUESTION, GOOD, BAD, String(CHAT_ID), MINT, KEY, "You explain the result"]) {
      expect(sent).not.toContain(secret);
    }
    expect(sent).not.toMatch(/gen_ai\.(input|output)\.messages|system_instructions|tool\.call/);
  });
});

describe("scout summary", () => {
  it("an accepted answer that is too long for the brief falls back, and says why", async () => {
    answers(() => completion("Most tokens raised warnings. ".repeat(12)));
    const run = () => summarizeScout(client(), { flagged: "most", findings: [] });
    await agentSpan("new-pool-scout", {}, () => "x", run);
    expect(agent().attributes).toMatchObject({ "staysafe.validator.result": "accepted", "staysafe.fallback.reason": "too_long" });
  });
});
