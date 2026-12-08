import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoinGeckoError } from "@/lib/coingecko/client";
import {
  FRESH_POOL_MIN,
  NEW_POOLS_CACHE_MS,
  clearNewPoolsCache,
  freshPoolMints,
  getFreshPoolMints,
  getScoutCandidates,
  SCOUT_MAX_CANDIDATES,
  pickFreshMint,
} from "@/lib/coingecko/new-pools";
import { PoolSchema, type Pool } from "@/lib/coingecko/schemas";
import newPools from "../fixtures/coingecko/new-pools.json";
import { jsonResponse, mockFetch } from "../helpers";

// Real response of GET /onchain/networks/solana/new_pools, captured 2026-12-08: 20 pools minutes old,
// one of which (POOL / PUMP, $2,488 liquidity, $1,533 24h volume) clears the bar.
const REAL_PICK = "DdM3tRNwKHCH9nUDyMkPvRu6Fpktuy3tDt1Rw2Lhpump";
const A = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";
const B = "AVzP2GeRmqGphJsMxWoqjpUifPpCret7LqWhD8NWQK49";
const WSOL = "So11111111111111111111111111111111111111112";

function pool(base: string, reserve: string | null, volume: string | null, quote = WSOL): Pool {
  return PoolSchema.parse({
    id: `solana_pool_${base}`,
    attributes: { address: `pool_${base}`, name: "X / SOL", reserve_in_usd: reserve, volume_usd: { h24: volume } },
    relationships: { base_token: { data: { id: `solana_${base}` } }, quote_token: { data: { id: `solana_${quote}` } } },
  });
}

beforeEach(() => clearNewPoolsCache());

describe("freshPoolMints", () => {
  it("keeps only the real pool with some liquidity and volume", () => {
    const pools = newPools.data.map((p) => PoolSchema.parse(p));
    expect(freshPoolMints(pools)).toEqual([REAL_PICK]);
  });

  it("needs both thresholds, skips quote tokens and bad ids, and deduplicates", () => {
    const { reserveUsd: r, volumeH24Usd: v } = FRESH_POOL_MIN;
    const pools = [
      pool(A, String(r), String(v)),
      pool(A, "50000", "50000"), // same token again
      pool(B, String(r - 1), "50000"), // not enough liquidity
      pool(B, "50000", String(v - 1)), // not enough volume
      pool(B, null, null),
      pool(WSOL, "50000", "50000", A), // base is a quote token
      pool("not-a-mint", "50000", "50000"),
    ];
    expect(freshPoolMints(pools)).toEqual([A]);
  });
});

describe("getFreshPoolMints", () => {
  it("reads the Solana new pools endpoint once per cache window", async () => {
    const fetch = mockFetch((url) => {
      expect(url.pathname).toMatch(/\/onchain\/networks\/solana\/new_pools$/);
      return jsonResponse(newPools);
    });
    const t0 = 1_000_000;
    expect(await getFreshPoolMints(t0)).toEqual([REAL_PICK]);
    expect(await getFreshPoolMints(t0 + NEW_POOLS_CACHE_MS - 1)).toEqual([REAL_PICK]);
    expect(fetch).toHaveBeenCalledTimes(1);
    await getFreshPoolMints(t0 + NEW_POOLS_CACHE_MS);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("skips pools that fail validation", async () => {
    mockFetch(() => jsonResponse({ data: [{ id: "broken" }, ...newPools.data] }));
    expect(await getFreshPoolMints()).toEqual([REAL_PICK]);
  });

  it("caches an empty result too, and throws CoinGeckoError when the request fails", async () => {
    const fetch = mockFetch(() => jsonResponse({ data: [] }));
    expect(await getFreshPoolMints(0)).toEqual([]);
    expect(await getFreshPoolMints(1)).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);

    clearNewPoolsCache();
    mockFetch(() => jsonResponse({ error: "nope" }, 401));
    await expect(getFreshPoolMints()).rejects.toBeInstanceOf(CoinGeckoError);
  });
});

describe("pickFreshMint", () => {
  it("picks at random among candidates, null when there are none", () => {
    expect(pickFreshMint([A, B], () => 0)).toBe(A);
    expect(pickFreshMint([A, B], () => 0.99)).toBe(B);
    expect(pickFreshMint([A, B], () => 1)).toBe(B);
    expect(pickFreshMint([])).toBeNull();
  });
});

describe("getScoutCandidates", () => {
  let logged: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    logged = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => logged.mockRestore());

  /** Valid base58 mints that differ, for the cap test. */
  const many = Array.from({ length: SCOUT_MAX_CANDIDATES + 5 }, (_, i) => `${"1".repeat(30)}${"ABCDEFGHJKLMNPQRSTUVWXYZabc"[i]}${"2"}`);
  const raw = (base: string) => ({
    id: `solana_pool_${base}`,
    attributes: { address: `pool_${base}`, name: "X / SOL", reserve_in_usd: "50000", volume_usd: { h24: "50000" } },
    relationships: { base_token: { data: { id: `solana_${base}` } }, quote_token: { data: { id: `solana_${WSOL}` } } },
  });

  it("uses the megafilter for Solana pools of the last 24 hours, most traded first", async () => {
    const fetch = mockFetch((url) => {
      expect(url.pathname).toMatch(/\/onchain\/pools\/megafilter$/);
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        networks: "solana",
        pool_created_hour_max: "24",
        reserve_in_usd_min: String(FRESH_POOL_MIN.reserveUsd),
        h24_volume_usd_min: String(FRESH_POOL_MIN.volumeH24Usd),
        sort: "h24_volume_usd_desc",
      });
      return jsonResponse({ data: [raw(A), raw(B)] });
    });
    expect(await getScoutCandidates()).toEqual({ source: "megafilter", mints: [A, B] });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("caps the run at the limit", async () => {
    mockFetch(() => jsonResponse({ data: many.map(raw) }));
    const { mints } = await getScoutCandidates();
    expect(many.every((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m))).toBe(true);
    expect(mints).toHaveLength(SCOUT_MAX_CANDIDATES);
  });

  it.each([
    ["is not on the plan (403)", () => jsonResponse({ error: "forbidden" }, 403)],
    ["returns nothing usable", () => jsonResponse({ data: [] })],
  ])("falls back to new_pools when the megafilter %s, logging the kind only", async (_case, megafilter) => {
    mockFetch((url) => (url.pathname.endsWith("/megafilter") ? megafilter() : jsonResponse(newPools)));
    expect(await getScoutCandidates()).toEqual({ source: "new_pools", mints: [REAL_PICK] });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("test-key-not-real");
  });

  it("throws when both endpoints fail", async () => {
    mockFetch(() => jsonResponse({ error: "forbidden" }, 403));
    await expect(getScoutCandidates()).rejects.toBeInstanceOf(CoinGeckoError);
  });
});
