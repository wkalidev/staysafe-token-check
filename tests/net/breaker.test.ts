import { describe, expect, it } from "vitest";
import { CoinGeckoError, coingeckoGet } from "@/lib/coingecko/client";
import { breakers, createCircuitBreaker } from "@/lib/net/breaker";
import { SolanaDataError, sendWithTimeout } from "@/lib/solana/rpc";
import { z } from "zod";
import { jsonResponse, mockFetch, rpcRequest } from "../helpers";

// Security F9: during an outage, calls fail fast instead of every request waiting for its own timeout.

describe("createCircuitBreaker", () => {
  it("opens after the threshold, fails fast, then lets one trial through after the cool-down", () => {
    const b = createCircuitBreaker({ failureThreshold: 3, cooldownMs: 1_000 });
    for (let i = 0; i < 3; i++) {
      expect(b.allow(0)).toBe(true);
      b.failure(0);
    }
    expect(b.state(500)).toBe("open");
    expect(b.allow(500)).toBe(false);
    expect(b.state(1_000)).toBe("half_open");
    expect(b.allow(1_000)).toBe(true);
    expect(b.allow(1_001)).toBe(false); // only one trial at a time
    b.success();
    expect(b.state(1_002)).toBe("closed");
  });

  it("a failed trial opens it again for a full cool-down", () => {
    const b = createCircuitBreaker({ failureThreshold: 1, cooldownMs: 1_000 });
    b.failure(0);
    expect(b.allow(1_000)).toBe(true);
    b.failure(1_000);
    expect(b.allow(1_500)).toBe(false);
    expect(b.allow(2_000)).toBe(true);
  });

  it("a success resets the failure count", () => {
    const b = createCircuitBreaker({ failureThreshold: 2 });
    b.failure();
    b.success();
    b.failure();
    expect(b.state()).toBe("closed");
  });
});

describe("CoinGecko behind the breaker", () => {
  const schema = z.object({ ok: z.boolean() });

  it("after repeated 5xx it stops calling CoinGecko and fails fast as unavailable", async () => {
    const fetch = mockFetch(() => jsonResponse({}, 503));
    for (let i = 0; i < 5; i++) {
      await expect(coingeckoGet("/x", schema, { retryDelayMs: 0 })).rejects.toBeInstanceOf(CoinGeckoError);
    }
    const calls = fetch.mock.calls.length;
    await expect(coingeckoGet("/x", schema)).rejects.toMatchObject({ kind: "unavailable" });
    expect(fetch.mock.calls.length).toBe(calls);
  });

  it("a 404 is an answer, not an outage", async () => {
    mockFetch(() => jsonResponse({}, 404));
    for (let i = 0; i < 10; i++) await expect(coingeckoGet("/x", schema)).rejects.toMatchObject({ kind: "not_found" });
    expect(breakers.coingecko.state()).toBe("closed");
  });
});

describe("Solana RPC behind the breaker", () => {
  it("fails fast as unavailable after repeated failures", async () => {
    for (let i = 0; i < 5; i++) {
      await expect(sendWithTimeout("getAccountInfo", rpcRequest(new Error("down")))).rejects.toMatchObject({ kind: "rpc" });
    }
    await expect(sendWithTimeout("getAccountInfo", rpcRequest({ ok: true }))).rejects.toEqual(
      new SolanaDataError("unavailable", "Solana RPC getAccountInfo: temporarily unavailable"),
    );
  });
});
