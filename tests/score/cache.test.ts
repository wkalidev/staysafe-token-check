import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTokenMarket } from "@/lib/coingecko/market";
import { getTopHolders } from "@/lib/solana/holders";
import { getMintSecurity } from "@/lib/solana/mint";
import { SolanaDataError } from "@/lib/solana/rpc";
import { checkToken, clearTokenCheckCache } from "@/lib/score/check";
import { THRESHOLDS } from "@/lib/score/rules";
import { AUTHORITY, MINT, cleanMint, healthyMarket } from "./factories";

vi.mock("@/lib/coingecko/market", () => ({ getTokenMarket: vi.fn() }));
vi.mock("@/lib/solana/mint", () => ({ getMintSecurity: vi.fn() }));
vi.mock("@/lib/solana/holders", () => ({ getTopHolders: vi.fn() }));

const market = vi.mocked(getTokenMarket);
const mint = vi.mocked(getMintSecurity);
const { full: FULL_TTL, partial: PARTIAL_TTL } = THRESHOLDS.cacheTtlMs;
const OTHER_MINT = "So11111111111111111111111111111111111111112";

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
  clearTokenCheckCache();
  market.mockResolvedValue(healthyMarket({ topHolders: { holders: [], top10Share: 20, lastUpdatedAt: null } }));
  mint.mockResolvedValue(cleanMint());
  vi.mocked(getTopHolders).mockResolvedValue({ holders: [], top10Share: null, supply: "0", decimals: 6 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("checkToken cache", () => {
  it("serves a repeat check within 60s from cache", async () => {
    const first = await checkToken(MINT);
    vi.setSystemTime(Date.now() + FULL_TTL - 1);
    const second = await checkToken(MINT);
    expect(second).toBe(first);
    expect(market).toHaveBeenCalledTimes(1);
    expect(mint).toHaveBeenCalledTimes(1);
  });

  it("fetches again once the 60s TTL has passed", async () => {
    await checkToken(MINT);
    vi.setSystemTime(Date.now() + FULL_TTL);
    await checkToken(MINT);
    expect(market).toHaveBeenCalledTimes(2);
  });

  it("shares one fetch between concurrent calls", async () => {
    const [a, b, c] = await Promise.all([checkToken(MINT), checkToken(MINT), checkToken(MINT)]);
    expect(a).toBe(b);
    expect(b).toBe(c);
    expect(market).toHaveBeenCalledTimes(1);
  });

  it("caches per mint", async () => {
    await checkToken(MINT);
    await checkToken(OTHER_MINT);
    expect(market).toHaveBeenCalledTimes(2);
    expect(market).toHaveBeenNthCalledWith(2, OTHER_MINT, { includeTopHolders: true });
  });

  it("keys on the parsed address, so surrounding whitespace hits the same entry", async () => {
    await checkToken(MINT);
    await checkToken(`  ${MINT}\n`);
    expect(market).toHaveBeenCalledTimes(1);
  });

  it("uses a shorter TTL for partial results than for full ones", () => {
    expect(PARTIAL_TTL).toBe(15_000);
    expect(FULL_TTL).toBe(60_000);
  });

  it("caches a partial result just under 15s (protects quota while a source is down)", async () => {
    market.mockRejectedValueOnce(new Error("down"));
    const first = await checkToken(MINT);
    expect(first.data.errors).toEqual({ market: "unexpected" });
    vi.setSystemTime(Date.now() + PARTIAL_TTL - 1);
    expect(await checkToken(MINT)).toBe(first);
    expect(market).toHaveBeenCalledTimes(1);
  });

  it("refetches a partial result after 15s and keeps the recovered result for 60s", async () => {
    const start = Date.now();
    market.mockRejectedValueOnce(new Error("down"));
    await checkToken(MINT);
    vi.setSystemTime(start + PARTIAL_TTL);
    const recovered = await checkToken(MINT);
    expect(recovered.data.errors).toEqual({});
    expect(recovered.verdict).toBe("looks_ok");
    expect(market).toHaveBeenCalledTimes(2);

    vi.setSystemTime(start + PARTIAL_TTL + FULL_TTL - 1);
    expect(await checkToken(MINT)).toBe(recovered);
    expect(market).toHaveBeenCalledTimes(2);
  });

  it("treats any failed source as partial, including the RPC holder fallback", async () => {
    market.mockResolvedValue(healthyMarket({ topHolders: null }));
    vi.mocked(getTopHolders).mockRejectedValueOnce(new SolanaDataError("rpc", "failed"));
    const first = await checkToken(MINT);
    expect(first.data.errors).toEqual({ holders: "rpc" });
    vi.setSystemTime(Date.now() + PARTIAL_TTL);
    await checkToken(MINT);
    expect(mint).toHaveBeenCalledTimes(2);
  });

  it("does not shorten the TTL for a not-listed or non-mint result (no source failed)", async () => {
    market.mockResolvedValue({ status: "not_listed" });
    mint.mockResolvedValue({ status: "not_found" });
    const first = await checkToken(MINT);
    expect(first.data.errors).toEqual({});
    vi.setSystemTime(Date.now() + PARTIAL_TTL);
    expect(await checkToken(MINT)).toBe(first);
    expect(market).toHaveBeenCalledTimes(1);
  });

  it("concurrent callers share an in-flight check that later turns out partial", async () => {
    market.mockRejectedValueOnce(new Error("down"));
    const [a, b] = await Promise.all([checkToken(MINT), checkToken(MINT)]);
    expect(a).toBe(b);
    expect(market).toHaveBeenCalledTimes(1);
  });

  it("clearTokenCheckCache forces a fresh check", async () => {
    await checkToken(MINT);
    mint.mockResolvedValue(cleanMint({ mintAuthority: AUTHORITY }));
    clearTokenCheckCache();
    const fresh = await checkToken(MINT);
    expect(fresh.verdict).toBe("high_risk");
    expect(mint).toHaveBeenCalledTimes(2);
  });

  it("does not cache an invalid address", async () => {
    await expect(checkToken("bad")).rejects.toThrow(TypeError);
    await expect(checkToken("bad")).rejects.toThrow(TypeError);
    expect(market).not.toHaveBeenCalled();
  });
});
