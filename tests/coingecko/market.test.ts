import { describe, expect, it } from "vitest";
import { CoinGeckoError } from "@/lib/coingecko/client";
import { getTokenMarket } from "@/lib/coingecko/market";
import pools from "../fixtures/coingecko/pools.json";
import poolsEmpty from "../fixtures/coingecko/pools-empty.json";
import poolsMissingFields from "../fixtures/coingecko/pools-missing-fields.json";
import tokenInfo from "../fixtures/coingecko/token.json";
import topHolders from "../fixtures/coingecko/top-holders.json";
import { jsonResponse, mockFetch } from "../helpers";

const MINT = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";
const NOW = new Date("2026-12-08T00:00:00Z");

type Routes = Partial<Record<"pools" | "token" | "top_holders", Response>>;

function serve(routes: Routes) {
  return mockFetch((url) => {
    const last = url.pathname.split("/").pop() ?? "";
    // GET .../tokens/{mint} is the token endpoint; the others end in their own name.
    const endpoint = (last === MINT ? "token" : last) as keyof Routes;
    return routes[endpoint] ?? jsonResponse({ errors: [{ status: "404" }] }, 404);
  });
}

describe("getTokenMarket", () => {
  it("aggregates a valid pools payload", async () => {
    serve({ pools: jsonResponse(pools), token: jsonResponse(tokenInfo) });
    const result = await getTokenMarket(MINT, { now: NOW });

    expect(result.status).toBe("listed");
    if (result.status !== "listed") return;
    expect(result.token).toEqual({ name: "Test Token", symbol: "TEST" });
    expect(result.totalLiquidityUsd).toBeCloseTo(150000.5, 6);
    expect(result.volume24hUsd).toBeCloseTo(50000, 6);
    // Oldest pool: 2026-10-09T08:30Z -> 59 full days before NOW.
    expect(result.oldestPoolAgeDays).toBe(59);
    expect(result.skippedPools).toBe(0);
    expect(result.topHolders).toBeUndefined();
    expect(result.pools[0]).toEqual({
      address: "2FWssNLwAAAGKhKsFXe75e1BgJp4hktZhUkjuZiQ3ixz",
      name: "TEST / SOL",
      dexId: "raydium",
      baseTokenAddress: MINT,
      quoteTokenAddress: "So11111111111111111111111111111111111111112",
      liquidityUsd: 125000.5,
      volume24hUsd: 48000.25,
      createdAt: "2026-11-01T12:00:00Z",
      implausibleReserve: false,
    });
    // Pool with null reserve, null created date and no dex.
    expect(result.pools[2]).toMatchObject({ liquidityUsd: null, createdAt: null, dexId: null, volume24hUsd: 0 });
  });

  it("only keeps the fields we use", async () => {
    serve({ pools: jsonResponse(pools), token: jsonResponse(tokenInfo) });
    const result = await getTokenMarket(MINT, { now: NOW });
    const json = JSON.stringify(result);
    expect(json).not.toContain("fdv_usd");
    expect(json).not.toContain("Unvetted text");
  });

  it("skips pools with missing or malformed fields and keeps the rest", async () => {
    serve({ pools: jsonResponse(poolsMissingFields) });
    const result = await getTokenMarket(MINT, { now: NOW });

    expect(result.status).toBe("listed");
    if (result.status !== "listed") return;
    expect(result.pools).toHaveLength(1);
    expect(result.skippedPools).toBe(2);
    expect(result.totalLiquidityUsd).toBe(1000);
    expect(result.volume24hUsd).toBe(0); // volume_usd absent -> null -> not counted
    expect(result.oldestPoolAgeDays).toBe(7);
    expect(result.token).toBeNull(); // info 404 is not fatal
  });

  it("ignores a token total CoinGecko has not computed yet, instead of reporting $0 liquidity", async () => {
    // Regression, 2026-12-08: a token hours old had one pool holding $183,450.98 while the token endpoint
    // said total_reserve_in_usd "0.0000003600568236". Capping by it showed "Total liquidity is $0".
    const fresh = {
      data: [
        {
          id: "solana_FRESHPOOL",
          type: "pool",
          attributes: {
            address: "FRESHPOOL",
            name: "FYRO / SOL",
            pool_created_at: "2026-12-07T20:22:14Z",
            reserve_in_usd: "183450.9769",
            volume_usd: { h24: "146896.48" },
          },
          relationships: {
            base_token: { data: { id: `solana_${MINT}`, type: "token" } },
            quote_token: { data: { id: "solana_So11111111111111111111111111111111111111112", type: "token" } },
          },
        },
      ],
    };
    const notComputed = {
      data: {
        attributes: {
          address: MINT,
          name: "Fyro",
          symbol: "FYRO",
          total_reserve_in_usd: "0.0000003600568236",
          volume_usd: { h24: "0.0" },
        },
      },
    };
    serve({ pools: jsonResponse(fresh), token: jsonResponse(notComputed) });
    const result = await getTokenMarket(MINT, { now: NOW });
    if (result.status !== "listed") throw new Error("expected listed");
    expect(result.totalLiquidityUsd).toBeCloseTo(183450.9769, 4);
    expect(result.volume24hUsd).toBeCloseTo(146896.48, 2);
    expect(result.liquidityScope).toBe("all_pools"); // every pool was seen
  });

  it("still lets a computed CoinGecko total lower our figure when every pool was seen", async () => {
    const lower = { data: { attributes: { address: MINT, name: "T", symbol: "T", total_reserve_in_usd: "1000" } } };
    serve({ pools: jsonResponse(pools), token: jsonResponse(lower) });
    const result = await getTokenMarket(MINT, { now: NOW });
    if (result.status !== "listed") throw new Error("expected listed");
    expect(result.totalLiquidityUsd).toBe(1000);
  });

  it("throws invalid_response when no pool passes validation", async () => {
    serve({ pools: jsonResponse({ data: [{ id: "x" }, { nope: true }] }) });
    await expect(getTokenMarket(MINT)).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("throws invalid_response when the envelope is wrong", async () => {
    serve({ pools: jsonResponse({ pools: [] }) });
    await expect(getTokenMarket(MINT)).rejects.toBeInstanceOf(CoinGeckoError);
  });

  it("returns not_listed when CoinGecko returns 404", async () => {
    serve({});
    await expect(getTokenMarket(MINT)).resolves.toEqual({ status: "not_listed" });
  });

  it("returns not_listed when there are no pools", async () => {
    serve({ pools: jsonResponse(poolsEmpty), token: jsonResponse(tokenInfo) });
    await expect(getTokenMarket(MINT)).resolves.toEqual({ status: "not_listed" });
  });

  it("propagates auth errors instead of pretending the token is unlisted", async () => {
    serve({ pools: jsonResponse({}, 401) });
    await expect(getTokenMarket(MINT)).rejects.toMatchObject({ kind: "unauthorized" });
  });

  it("adds CoinGecko top holders only when asked, sorted by rank", async () => {
    const fetch = serve({ pools: jsonResponse(pools), top_holders: jsonResponse(topHolders) });
    const result = await getTokenMarket(MINT, { includeTopHolders: true, now: NOW });

    if (result.status !== "listed") throw new Error("expected listed");
    expect(result.topHolders?.holders.map((h) => h.rank)).toEqual([1, 2, 3]);
    expect(result.topHolders?.holders[0]).toEqual({
      rank: 1,
      address: "EcUJNsAgbqDogPFafwKCwcZnHyeYaEpTYSRp8QvKouzB",
      label: "Raydium Vault",
      percentage: 31.0021,
    });
    expect(result.topHolders?.top10Share).toBe(39.1521);
    const holdersCall = fetch.mock.calls.map(([u]) => String(u)).find((u) => u.includes("top_holders"));
    expect(holdersCall).toContain("holders=10");
  });

  it("reports topHolders as null when that endpoint fails", async () => {
    serve({ pools: jsonResponse(pools), top_holders: jsonResponse({}, 403) });
    const result = await getTokenMarket(MINT, { includeTopHolders: true });
    if (result.status !== "listed") throw new Error("expected listed");
    expect(result.topHolders).toBeNull();
  });

  it("reports topHolders as null when CoinGecko returns an empty list (token minutes old)", async () => {
    // Real shape for a fresh pump token, 2026-12-08: no holders yet. Must not read as "top 10 hold 0%".
    const empty = { data: { id: `solana_${MINT}`, type: "top_holder", attributes: { last_updated_at: "2026-12-08T16:02:07.940Z", holders: [] } } };
    serve({ pools: jsonResponse(pools), top_holders: jsonResponse(empty) });
    const result = await getTokenMarket(MINT, { includeTopHolders: true });
    if (result.status !== "listed") throw new Error("expected listed");
    expect(result.topHolders).toBeNull();
  });

  it("rejects an invalid mint before any request", async () => {
    const fetch = serve({});
    await expect(getTokenMarket("not-a-mint")).rejects.toBeInstanceOf(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });
});
