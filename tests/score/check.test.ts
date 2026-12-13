import { beforeEach, describe, expect, it, vi } from "vitest";
import { CoinGeckoError } from "@/lib/coingecko/client";
import { getTokenMarket } from "@/lib/coingecko/market";
import { getTopHolders } from "@/lib/solana/holders";
import { getMintSecurity } from "@/lib/solana/mint";
import { SolanaDataError } from "@/lib/solana/rpc";
import { checkToken, clearTokenCheckCache } from "@/lib/score/check";
import { AUTHORITY, MINT, cleanMint, healthyMarket } from "./factories";

vi.mock("@/lib/coingecko/market", () => ({ getTokenMarket: vi.fn() }));
vi.mock("@/lib/solana/mint", () => ({ getMintSecurity: vi.fn() }));
vi.mock("@/lib/solana/holders", () => ({ getTopHolders: vi.fn() }));
// Owner lookup for CoinGecko holders: everyone is a plain wallet unless a test says otherwise.
vi.mock("@/lib/solana/owners", () => ({ getOwnerKinds: vi.fn(async () => new Map()) }));

const market = vi.mocked(getTokenMarket);
const mint = vi.mocked(getMintSecurity);
const holders = vi.mocked(getTopHolders);

const cgHolders = (top10Share: number) => ({
  holders: [{ rank: 1, address: AUTHORITY, label: "Raydium", percentage: top10Share }],
  top10Share,
  lastUpdatedAt: null,
});

const rpcHolders = (top10Share: number | null) => ({
  holders: [{ tokenAccount: AUTHORITY, amount: "1", percentage: top10Share ?? 0 }],
  top10Share,
  supply: "1000",
  decimals: 6,
});

const ids = (r: { signals: { id: string }[] }) => r.signals.map((s) => s.id);

beforeEach(() => {
  vi.resetAllMocks();
  clearTokenCheckCache();
  market.mockResolvedValue(healthyMarket({ topHolders: cgHolders(20) }));
  mint.mockResolvedValue(cleanMint());
  holders.mockResolvedValue(rpcHolders(20));
});

describe("checkToken", () => {
  it("rejects an invalid address without calling any source", async () => {
    await expect(checkToken("not-a-mint")).rejects.toThrow(TypeError);
    expect(market).not.toHaveBeenCalled();
    expect(mint).not.toHaveBeenCalled();
  });

  it("looks_ok with no signals when every source is healthy", async () => {
    const r = await checkToken(MINT);
    expect(r).toMatchObject({ mint: MINT, verdict: "looks_ok", signals: [], data: { errors: {} } });
    expect(r.data.holders).toMatchObject({ source: "coingecko", top10Share: 20 });
    expect(market).toHaveBeenCalledWith(MINT, { includeTopHolders: true });
    expect(new Date(r.checkedAt).toISOString()).toBe(r.checkedAt);
  });

  it("prefers CoinGecko holders and skips the RPC holder call", async () => {
    await checkToken(MINT);
    expect(holders).not.toHaveBeenCalled();
  });

  it("falls back to RPC token accounts when CoinGecko has no holders", async () => {
    market.mockResolvedValue(healthyMarket({ topHolders: null }));
    holders.mockResolvedValue(rpcHolders(90));
    const r = await checkToken(MINT);
    expect(holders).toHaveBeenCalledWith(MINT);
    expect(r.data.holders).toMatchObject({ source: "rpc", top10Share: 90 });
    expect(r.data.holders?.holders[0]).toEqual({ address: AUTHORITY, label: null, percentage: 90, infrastructure: false });
    expect(ids(r)).toContain("holder_concentration");
  });

  it("leaves holders null when RPC supply is zero", async () => {
    market.mockResolvedValue(healthyMarket({ topHolders: null }));
    holders.mockResolvedValue(rpcHolders(null));
    const r = await checkToken(MINT);
    expect(r.data.holders).toBeNull();
    expect(r.data.errors.holders).toBeUndefined();
  });

  it("flags high_risk when the mint authority is active", async () => {
    mint.mockResolvedValue(cleanMint({ mintAuthority: AUTHORITY }));
    const r = await checkToken(MINT);
    expect(r.verdict).toBe("high_risk");
    expect(ids(r)).toContain("mint_authority_active");
  });
});

describe("checkToken partial failures", () => {
  it("market down: reports the error kind, keeps mint rules, verdict unknown", async () => {
    market.mockRejectedValue(new CoinGeckoError("rate_limited", "GET /pools 429", 429));
    const r = await checkToken(MINT);
    expect(r.data.errors).toEqual({ market: "rate_limited" });
    expect(r.data.market).toBeNull();
    expect(ids(r)).toEqual(["market_data_unavailable"]);
    expect(r.verdict).toBe("unknown");
  });

  it("market down still shows mint evidence as high_risk", async () => {
    market.mockRejectedValue(new CoinGeckoError("timeout", "GET /pools timed out"));
    mint.mockResolvedValue(cleanMint({ freezeAuthority: AUTHORITY }));
    const r = await checkToken(MINT);
    expect(r.verdict).toBe("high_risk");
    expect(ids(r)).toEqual(["freeze_authority_active", "market_data_unavailable"]);
  });

  it("market down: falls back to RPC holders", async () => {
    market.mockRejectedValue(new CoinGeckoError("network", "GET /pools failed"));
    const r = await checkToken(MINT);
    expect(holders).toHaveBeenCalled();
    expect(r.data.holders).toMatchObject({ source: "rpc" });
  });

  it("RPC down: reports the error kind and skips the RPC holder call", async () => {
    mint.mockRejectedValue(new SolanaDataError("timeout", "getAccountInfo timed out"));
    market.mockResolvedValue(healthyMarket({ topHolders: null }));
    const r = await checkToken(MINT);
    expect(r.data.errors).toEqual({ mint: "timeout" });
    expect(holders).not.toHaveBeenCalled();
    expect(ids(r)).toEqual(["mint_data_unavailable"]);
    expect(r.verdict).toBe("unknown");
  });

  it("holder fallback failure is recorded, the rest of the check survives", async () => {
    market.mockResolvedValue(healthyMarket({ topHolders: null }));
    holders.mockRejectedValue(new SolanaDataError("rpc", "getTokenLargestAccounts failed"));
    const r = await checkToken(MINT);
    expect(r.data.errors).toEqual({ holders: "rpc" });
    expect(r.data.holders).toBeNull();
    // Fail closed (AUDIT F2): no holders, no green.
    expect(ids(r)).toEqual(["holders_unavailable"]);
    expect(r.verdict).toBe("unknown");
  });

  describe("holders unchecked on a pool less than a day old", () => {
    // Live case 2026-12-08: a pump token minutes old, CoinGecko had no holders yet and the RPC
    // lookup failed, and the check read "No major red flags".
    const fresh = () => healthyMarket({ topHolders: null, oldestPoolAgeDays: 0 });

    it("adds a warning and is at least caution even when it is the only warning", async () => {
      market.mockResolvedValue(fresh());
      holders.mockRejectedValue(new SolanaDataError("rpc", "getTokenLargestAccounts failed"));
      const r = await checkToken(MINT);
      const s = r.signals.find((x) => x.id === "holders_unchecked");
      expect(s).toMatchObject({ severity: "warn", label: "Holders could not be checked on a pool less than a day old" });
      expect(r.verdict).toBe("caution");
    });

    it("also when the RPC returns no usable supply", async () => {
      market.mockResolvedValue(fresh());
      holders.mockResolvedValue(rpcHolders(null));
      expect((await checkToken(MINT)).verdict).toBe("caution");
    });

    it("not when holders were checked, nor when the pool is a day old or more", async () => {
      market.mockResolvedValue(fresh());
      holders.mockResolvedValue(rpcHolders(20));
      expect(ids(await checkToken(MINT))).not.toContain("holders_unchecked");

      clearTokenCheckCache();
      market.mockResolvedValue(healthyMarket({ topHolders: null, oldestPoolAgeDays: 1 }));
      holders.mockRejectedValue(new SolanaDataError("rpc", "getTokenLargestAccounts failed"));
      const r = await checkToken(MINT);
      expect(ids(r)).not.toContain("holders_unchecked");
      expect(r.verdict).toBe("unknown");
    });

    it("a critical signal still wins", async () => {
      market.mockResolvedValue(fresh());
      holders.mockRejectedValue(new SolanaDataError("rpc", "getTokenLargestAccounts failed"));
      mint.mockResolvedValue(cleanMint({ mintAuthority: AUTHORITY }));
      expect((await checkToken(MINT)).verdict).toBe("high_risk");
    });
  });

  it("security F2: holders missing without an error (no usable supply) is unknown, never looks_ok", async () => {
    market.mockResolvedValue(healthyMarket({ topHolders: null, oldestPoolAgeDays: 400 }));
    holders.mockResolvedValue(rpcHolders(null));
    const r = await checkToken(MINT);
    expect(r.data.errors).toEqual({});
    expect(ids(r)).toEqual(["holders_unavailable"]);
    expect(r.verdict).toBe("unknown");
  });

  it("both sources down: unknown, never throws", async () => {
    market.mockRejectedValue(new CoinGeckoError("http", "GET /pools 500", 500));
    mint.mockRejectedValue(new SolanaDataError("rpc", "getAccountInfo failed"));
    const r = await checkToken(MINT);
    expect(r.verdict).toBe("unknown");
    expect(r.data.errors).toEqual({ market: "http", mint: "rpc" });
  });

  it("maps unknown errors to 'unexpected' and never leaks the message", async () => {
    market.mockRejectedValue(new Error("https://secret-rpc.example/?api-key=abc"));
    const r = await checkToken(MINT);
    expect(r.data.errors.market).toBe("unexpected");
    expect(JSON.stringify(r)).not.toContain("api-key");
  });

  it.each([
    [{ status: "not_found" as const }, "No account exists at this address"],
    [{ status: "not_a_mint" as const, owner: AUTHORITY }, "This address is not a token mint"],
  ])("non-mint account %j -> info signal and unknown", async (result, label) => {
    mint.mockResolvedValue(result);
    market.mockResolvedValue({ status: "not_listed" });
    const r = await checkToken(MINT);
    expect(r.signals).toContainEqual(expect.objectContaining({ id: "not_a_mint", severity: "info", label }));
    expect(holders).not.toHaveBeenCalled();
    expect(r.verdict).toBe("unknown");
  });

  it("not listed: unknown even with a clean mint", async () => {
    market.mockResolvedValue({ status: "not_listed" });
    holders.mockResolvedValue(rpcHolders(10));
    const r = await checkToken(MINT);
    expect(ids(r)).toEqual(["not_listed"]);
    expect(r.verdict).toBe("unknown");
  });
});
