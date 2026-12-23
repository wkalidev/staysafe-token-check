import * as Sentry from "@sentry/nextjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { coingeckoGet } from "@/lib/coingecko/client";
import { getScoutCandidates } from "@/lib/coingecko/new-pools";
import { breakers } from "@/lib/net/breaker";
import { agentSpan, annotateAgent, reportError, toolSpan } from "@/lib/observability/spans";
import { checkToken, clearTokenCheckCache } from "@/lib/score/check";
import { sendWithTimeout } from "@/lib/solana/rpc";
import newPools from "../fixtures/coingecko/new-pools.json";
import { jsonResponse, mockFetch, rpcRequest } from "../helpers";
import { MINT } from "../score/factories";
import type { FakeSentry } from "./fake-sentry";

vi.mock("@sentry/nextjs", async () => (await import("./fake-sentry")).createFakeSentry());
const fake = Sentry as unknown as FakeSentry;
const kind = () => "test_kind";

beforeEach(() => {
  fake.spans.length = 0;
  vi.clearAllMocks();
  clearTokenCheckCache();
});

describe("request spans", () => {
  it("CoinGecko: status, attempts and breaker state, with addresses out of the name", async () => {
    let calls = 0;
    mockFetch(() => (++calls === 1 ? jsonResponse({}, 500) : jsonResponse({ ok: true })));
    const schema = z.object({ ok: z.boolean() });
    await coingeckoGet(`/onchain/networks/solana/tokens/${MINT}/pools`, schema, { retryDelayMs: 0, query: { sort: "x" } });
    expect(fake.spans).toHaveLength(1);
    expect(fake.spans[0]).toMatchObject({
      op: "http.client",
      name: "GET coingecko /onchain/networks/solana/tokens/{address}/pools",
      attributes: { "http.response.status_code": 200, "staysafe.request.attempts": 2, "staysafe.breaker.state": "closed" },
    });
    expect(JSON.stringify(fake.spans[0]!.attributes)).not.toContain(MINT);
  });

  it("Solana RPC: the method, and a failure by kind only while the breaker is open", async () => {
    for (let i = 0; i < 5; i++) breakers.solanaRpc.failure();
    await expect(sendWithTimeout("getTokenSupply", rpcRequest(1))).rejects.toThrow();
    expect(fake.spans[0]).toMatchObject({
      name: "solana getTokenSupply",
      status: { code: 2, message: "unavailable" },
      attributes: { "error.type": "unavailable", "staysafe.breaker.state": "open" },
    });
  });
});

describe("scout candidates", () => {
  it("a failed megafilter call, then the new_pools fallback, each a tool span over its request", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetch((url) => (url.pathname.endsWith("megafilter") ? jsonResponse({}, 403) : jsonResponse(newPools)));
    await getScoutCandidates();
    const [tool1, req1, tool2, req2] = fake.spans;
    expect(tool1).toMatchObject({
      op: "gen_ai.execute_tool",
      name: "execute_tool coingecko_megafilter",
      attributes: { "gen_ai.tool.name": "coingecko_megafilter", "error.type": "unauthorized" },
    });
    expect(req1!.parent).toBe(tool1);
    expect(tool2!.name).toBe("execute_tool coingecko_new_pools");
    expect(tool2!.attributes["staysafe.tokens.candidates"]).toEqual(expect.any(Number));
    expect(req2!.parent).toBe(tool2);
  });
});

describe("checkToken", () => {
  it("marks the running span as a cache miss, then a hit without any request", async () => {
    mockFetch(() => jsonResponse({}, 404));
    const step = () => toolSpan("check_token", {}, kind, () => checkToken(MINT));
    await step();
    const first = fake.spans.length;
    await step();
    expect(fake.spans[0]!.attributes["staysafe.cache"]).toBe("miss");
    expect(first).toBeGreaterThan(1);
    expect(fake.spans.slice(1, first).some((s) => s.parent === fake.spans[0])).toBe(true);
    expect(fake.spans).toHaveLength(first + 1);
    expect(fake.spans[first]!.attributes["staysafe.cache"]).toBe("hit");
  });
});

describe("span helpers", () => {
  it("annotateAgent reaches the run from inside a tool, and is ignored outside a run", async () => {
    annotateAgent({ ignored: true });
    await agentSpan("a", {}, kind, () => toolSpan("t", {}, kind, async () => annotateAgent({ seen: true })));
    expect(fake.spans[0]!.attributes).toMatchObject({ "gen_ai.operation.name": "invoke_agent", seen: true });
    expect(fake.spans[1]!.attributes).toMatchObject({ "gen_ai.agent.name": "a", "gen_ai.operation.name": "execute_tool" });
  });

  it("a failure is rethrown unchanged and recorded by kind, never by message", async () => {
    const err = new Error("https://rpc.test/?api-key=test-key-not-real");
    await expect(agentSpan("a", {}, kind, () => Promise.reject(err))).rejects.toBe(err);
    expect(fake.spans[0]!.status).toEqual({ code: 2, message: "test_kind" });
    expect(JSON.stringify(fake.spans[0]!.attributes)).not.toContain("api-key");
  });

  it("reportError sends where and kind only", () => {
    reportError("scout.check", "timeout");
    const [error, hint] = fake.captureException.mock.calls[0]!;
    expect((error as Error).message).toBe("scout.check: timeout");
    expect(hint).toMatchObject({ fingerprint: ["scout.check", "timeout"], tags: { where: "scout.check", error_kind: "timeout" } });
  });
});
