// Real CoinGecko responses captured on 2026-12-08 (trimmed to the fields we read).
import { describe, expect, it } from "vitest";
import { getTokenMarket } from "@/lib/coingecko/market";
import { computeVerdict, evaluateRules } from "@/lib/score/rules";
import bonkByVolume from "../fixtures/coingecko/bonk-pools-by-volume.json";
import bonkDefaultRank from "../fixtures/coingecko/bonk-pools-default-rank.json";
import bonkToken from "../fixtures/coingecko/bonk-token.json";
import usdcByVolume from "../fixtures/coingecko/usdc-pools-by-volume.json";
import usdcDefaultRank from "../fixtures/coingecko/usdc-pools-default-rank.json";
import usdcToken from "../fixtures/coingecko/usdc-token.json";
import { cleanMint } from "../score/factories";
import { jsonResponse, mockFetch } from "../helpers";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const SCAM = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";
const NOW = new Date("2026-12-08T12:00:00Z");

type PoolsPayload = { data: { attributes: { reserve_in_usd: string | null } }[] };

function serve(mint: string, pools: unknown, token: unknown | null) {
  return mockFetch((url) => {
    const last = url.pathname.split("/").pop();
    if (last === "pools") return jsonResponse(pools);
    if (last === mint && token) return jsonResponse(token);
    return jsonResponse({ errors: [{ status: "404" }] }, 404);
  });
}

/** What the old code showed: the sum of every reserve on the first page, whatever its trading. */
function naivePageSum(payload: PoolsPayload): number {
  return payload.data.reduce((acc, p) => acc + Number(p.attributes.reserve_in_usd ?? 0), 0);
}

describe("USDC: spam pools with fake-priced pairs", () => {
  it("used to sum to $56.9B on the default ranking", () => {
    expect(Math.round(naivePageSum(usdcDefaultRank))).toBe(56_880_794_561);
  });

  it("now reports CoinGecko's all-pools total and asks for pools ranked by 24h volume", async () => {
    const fetch = serve(USDC, usdcByVolume, usdcToken);
    const m = await getTokenMarket(USDC, { now: NOW });
    if (m.status !== "listed") throw new Error("expected listed");

    expect(Math.round(m.totalLiquidityUsd)).toBe(297_675_472);
    expect(Math.round(m.volume24hUsd)).toBe(580_173_337);
    expect(m.liquidityScope).toBe("all_pools");
    expect(m.allPoolsSeen).toBe(false);
    // MONERO / USDC: $869.6M claimed on $4.4M of volume.
    expect(m.implausiblePools).toBe(1);
    expect(m.pools.find((p) => p.implausibleReserve)?.name).toBe("MONERO / USDC");

    const poolsUrl = fetch.mock.calls.map(([u]) => String(u)).find((u) => u.includes("/pools"));
    expect(new URL(poolsUrl ?? "").searchParams.get("sort")).toBe("h24_volume_usd_desc");
  });

  it("no longer jumps when spam pools change between two requests a minute apart", async () => {
    // Second snapshot: the same pools with the spam reserves moved, as seen in production ($48.47B vs $56.88B).
    const later = structuredClone(usdcDefaultRank) as PoolsPayload;
    for (const p of later.data.slice(0, 10)) {
      p.attributes.reserve_in_usd = String(Number(p.attributes.reserve_in_usd) * 0.6);
    }
    expect(naivePageSum(later)).toBeLessThan(naivePageSum(usdcDefaultRank) - 8e9);

    const results: number[] = [];
    for (const snapshot of [usdcDefaultRank, later]) {
      serve(USDC, snapshot, usdcToken);
      const m = await getTokenMarket(USDC, { now: NOW });
      if (m.status !== "listed") throw new Error("expected listed");
      results.push(m.totalLiquidityUsd);
      // Every spam pool on that page is caught by the volume check.
      expect(m.implausiblePools).toBeGreaterThanOrEqual(19);
    }
    expect(results[0]).toBe(results[1]);
    expect(Math.round(results[0] ?? 0)).toBe(297_675_472);
  });

  it("falls back to the plausible top pools when CoinGecko's total is missing, and says so", async () => {
    serve(USDC, usdcByVolume, null);
    const m = await getTokenMarket(USDC, { now: NOW });
    if (m.status !== "listed") throw new Error("expected listed");
    // $924.1M on the page minus the $869.6M MONERO pool.
    expect(Math.round(m.totalLiquidityUsd)).toBe(54_496_647);
    expect(m.liquidityScope).toBe("top_pools");
  });
});

describe("BONK: liquidity spread over many pools", () => {
  it("used to count only the first 20 pools ($721,577)", () => {
    expect(Math.round(naivePageSum(bonkDefaultRank))).toBe(721_577);
  });

  it("now reports CoinGecko's all-pools total, with nothing ignored", async () => {
    serve(BONK, bonkByVolume, bonkToken);
    const m = await getTokenMarket(BONK, { now: NOW });
    if (m.status !== "listed") throw new Error("expected listed");
    expect(Math.round(m.totalLiquidityUsd)).toBe(1_299_253);
    expect(m.implausiblePools).toBe(0);
    expect(m.allPoolsSeen).toBe(false);
  });
});

describe("a token faking its own liquidity", () => {
  const pool = (address: string, quote: string, reserve: string, volume: string) => ({
    id: `solana_${address}`,
    attributes: {
      address,
      name: `SCAM / ${quote.slice(0, 4)}`,
      reserve_in_usd: reserve,
      volume_usd: { h24: volume },
      pool_created_at: "2026-12-01T00:00:00Z",
    },
    relationships: {
      base_token: { data: { id: `solana_${SCAM}` } },
      quote_token: { data: { id: `solana_${quote}` } },
      dex: { data: { id: "raydium" } },
    },
  });
  // A $5M pool against a fake-priced coin with $3k of trading, and the real $4,200 pool.
  const pools = {
    data: [
      pool("Pool1111111111111111111111111111111111111111", "Fake111111111111111111111111111111111111111", "5000000", "3000"),
      pool("Pool2222222222222222222222222222222222222222", "So11111111111111111111111111111111111111112", "4200", "1500"),
    ],
  };
  const token = {
    data: { attributes: { address: SCAM, name: "Scam", symbol: "SCAM", total_reserve_in_usd: "5004200", volume_usd: { h24: "4500" } } },
  };

  it("shows only the real pool and the verdict reflects it", async () => {
    serve(SCAM, pools, token);
    const market = await getTokenMarket(SCAM, { now: NOW });
    if (market.status !== "listed") throw new Error("expected listed");
    expect(market.allPoolsSeen).toBe(true);
    expect(market.totalLiquidityUsd).toBe(4200);

    const signals = evaluateRules({ mint: cleanMint(), market, holders: null });
    expect(signals).toContainEqual(expect.objectContaining({ id: "low_liquidity", severity: "warn" }));
    expect(signals).toContainEqual(expect.objectContaining({ id: "implausible_pools", severity: "warn" }));
    expect(computeVerdict(signals)).toBe("caution");
  });
});
