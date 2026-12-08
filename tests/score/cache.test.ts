import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTokenMarket } from "@/lib/coingecko/market";
import { getTopHolders } from "@/lib/solana/holders";
import { getMintSecurity } from "@/lib/solana/mint";
import { CHECK_CACHE_TTL_MS, checkToken, clearTokenCheckCache } from "@/lib/score/check";
import { AUTHORITY, MINT, cleanMint, healthyMarket } from "./factories";

vi.mock("@/lib/coingecko/market", () => ({ getTokenMarket: vi.fn() }));
vi.mock("@/lib/solana/mint", () => ({ getMintSecurity: vi.fn() }));
vi.mock("@/lib/solana/holders", () => ({ getTopHolders: vi.fn() }));

const market = vi.mocked(getTokenMarket);
const mint = vi.mocked(getMintSecurity);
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
    vi.setSystemTime(Date.now() + CHECK_CACHE_TTL_MS - 1);
    const second = await checkToken(MINT);
    expect(second).toBe(first);
    expect(market).toHaveBeenCalledTimes(1);
    expect(mint).toHaveBeenCalledTimes(1);
  });

  it("fetches again once the 60s TTL has passed", async () => {
    await checkToken(MINT);
    vi.setSystemTime(Date.now() + CHECK_CACHE_TTL_MS);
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

  it("caches a partial-failure result too (protects quota while a source is down)", async () => {
    market.mockRejectedValueOnce(new Error("down"));
    const first = await checkToken(MINT);
    expect(first.verdict).toBe("unknown");
    const second = await checkToken(MINT);
    expect(second).toBe(first);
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
