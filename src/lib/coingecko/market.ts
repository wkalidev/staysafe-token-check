import "server-only";
import { parseMintAddress } from "@/lib/address";
import { THRESHOLDS } from "@/lib/score/rules";
import { CoinGeckoError, coingeckoGet } from "./client";
import { TOKEN_TEXT_LIMITS, cleanTokenText } from "./token-text";
import {
  PoolSchema,
  PoolsResponseSchema,
  TokenResponseSchema,
  TopHoldersResponseSchema,
  type Pool,
} from "./schemas";

const NETWORK = "solana";
const DAY_MS = 86_400_000;
const NETWORK_PREFIX = `${NETWORK}_`;
/** CoinGecko returns pools 20 per page. A shorter page means we saw every pool. */
export const POOLS_PAGE_SIZE = 20;

export type MarketPool = {
  address: string;
  name: string;
  dexId: string | null;
  baseTokenAddress: string;
  quoteTokenAddress: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  createdAt: string | null;
  /** True when the reserve is out of line with the pool's trading (see THRESHOLDS.poolPlausibility). */
  implausibleReserve: boolean;
};

export type CoinGeckoTopHolders = {
  holders: { rank: number; address: string; label: string | null; percentage: number }[];
  top10Share: number;
  lastUpdatedAt: string | null;
};

export type TokenMarket = {
  status: "listed";
  token: { name: string; symbol: string } | null;
  /** Liquidity used for the verdict. See getTokenMarket for how it is chosen. */
  totalLiquidityUsd: number;
  volume24hUsd: number;
  /** "all_pools": covers every pool. "top_pools": only the 20 most traded pools (CoinGecko total unavailable). */
  liquidityScope: "all_pools" | "top_pools";
  /** Oldest creation date among the pools we saw. Only the token's oldest pool when `allPoolsSeen`. */
  oldestPoolAgeDays: number | null;
  /** When that oldest pool was created (ISO), same caveat. Optional: results cached before it existed lack it. */
  oldestPoolCreatedAt?: string | null;
  /** True when the token has at most one page of pools, so every pool was checked. */
  allPoolsSeen: boolean;
  /** Pools left out of the totals because their reserve is implausible for their volume. */
  implausiblePools: number;
  pools: MarketPool[];
  /** Pools dropped because their payload failed validation. */
  skippedPools: number;
  /** Only present when requested; null if the endpoint failed or the plan lacks it. */
  topHolders?: CoinGeckoTopHolders | null;
};

export type TokenMarketResult = TokenMarket | { status: "not_listed" };

export type GetTokenMarketOptions = {
  /** Extra request to the top_holders endpoint (Analyst plan, beta). Off by default to save quota. */
  includeTopHolders?: boolean;
  now?: Date;
};

/**
 * Below this, CoinGecko's token-level total is treated as not computed yet. For tokens a few hours old it
 * returns figures like $0.00000036 while their only pool holds six figures; capping our sum by that
 * showed "Total liquidity is $0" for every new token.
 */
export const CG_TOTAL_MIN_USD = 1;

function computedTotal(value: number | null | undefined): number | null {
  return value === null || value === undefined || value < CG_TOTAL_MIN_USD ? null : value;
}

/**
 * Market data for a Solana mint from CoinGecko onchain.
 *
 * Pools are ranked by 24h volume, not by CoinGecko's default (volume x liquidity): spam pools that pair a
 * token with a fake-priced coin claim billions in reserves and push the real pools off the first page.
 * Pools whose reserve is wildly out of line with their volume are ignored (THRESHOLDS.poolPlausibility).
 *
 * Liquidity and volume:
 * - every pool seen (one page or less): our sum over the plausible pools, capped by CoinGecko's own total;
 * - more pools than one page: CoinGecko's token-level total (all pools, the GeckoTerminal figure),
 *   or our sum over the 20 most traded plausible pools if that total is missing.
 *
 * Throws CoinGeckoError on transport, auth or schema failures of the pools request.
 */
export async function getTokenMarket(
  mint: string,
  options: GetTokenMarketOptions = {},
): Promise<TokenMarketResult> {
  const address = requireMint(mint);
  const base = `/onchain/networks/${NETWORK}/tokens/${encodeURIComponent(address)}`;

  const [poolsResponse, info, topHolders] = await Promise.all([
    coingeckoGet(`${base}/pools`, PoolsResponseSchema, { query: { sort: "h24_volume_usd_desc" } }).catch((err: unknown) => {
      if (err instanceof CoinGeckoError && err.kind === "not_found") return null;
      throw err;
    }),
    // Name, symbol and CoinGecko's all-pools totals. Never fail the check because of them.
    coingeckoGet(base, TokenResponseSchema).catch(() => null),
    options.includeTopHolders ? fetchTopHolders(base) : Promise.resolve(undefined),
  ]);

  if (!poolsResponse || poolsResponse.data.length === 0) return { status: "not_listed" };

  const pools: MarketPool[] = [];
  let skippedPools = 0;
  for (const raw of poolsResponse.data) {
    const parsed = PoolSchema.safeParse(raw);
    if (parsed.success) pools.push(toMarketPool(parsed.data));
    else skippedPools++;
  }
  if (pools.length === 0) {
    throw new CoinGeckoError("invalid_response", `CoinGecko ${base}/pools: no pool matched the schema`);
  }

  const now = (options.now ?? new Date()).getTime();
  const createdTimes = pools
    .map((p) => (p.createdAt ? Date.parse(p.createdAt) : NaN))
    .filter((t) => Number.isFinite(t));
  const oldest = createdTimes.length ? Math.min(...createdTimes) : null;

  const allPoolsSeen = poolsResponse.data.length < POOLS_PAGE_SIZE;
  const plausible = pools.filter((p) => !p.implausibleReserve);
  const ownLiquidity = sum(plausible.map((p) => p.liquidityUsd));
  const ownVolume = sum(plausible.map((p) => p.volume24hUsd));

  const attrs = info?.data.attributes;
  const cgLiquidity = computedTotal(attrs?.total_reserve_in_usd);
  const cgVolume = computedTotal(attrs?.volume_usd?.h24);

  let totalLiquidityUsd: number;
  let volume24hUsd: number;
  if (allPoolsSeen) {
    // Every pool was checked: CoinGecko's total can only lower the figure, never add unverified pools.
    totalLiquidityUsd = cgLiquidity === null ? ownLiquidity : Math.min(ownLiquidity, cgLiquidity);
    volume24hUsd = cgVolume === null ? ownVolume : Math.min(ownVolume, cgVolume);
  } else {
    totalLiquidityUsd = cgLiquidity ?? ownLiquidity;
    volume24hUsd = cgVolume ?? ownVolume;
  }

  const result: TokenMarket = {
    status: "listed",
    // Attacker-chosen text: cleaned here, once, for every consumer (see token-text.ts).
    token: attrs
      ? {
          name: cleanTokenText(attrs.name, TOKEN_TEXT_LIMITS.name),
          symbol: cleanTokenText(attrs.symbol, TOKEN_TEXT_LIMITS.symbol),
        }
      : null,
    totalLiquidityUsd,
    volume24hUsd,
    liquidityScope: allPoolsSeen || cgLiquidity !== null ? "all_pools" : "top_pools",
    oldestPoolAgeDays: oldest === null ? null : Math.max(0, Math.floor((now - oldest) / DAY_MS)),
    oldestPoolCreatedAt: oldest === null ? null : new Date(oldest).toISOString(),
    allPoolsSeen,
    implausiblePools: pools.length - plausible.length,
    pools,
    skippedPools,
  };
  if (topHolders !== undefined) result.topHolders = topHolders;
  return result;
}

async function fetchTopHolders(base: string): Promise<CoinGeckoTopHolders | null> {
  try {
    const res = await coingeckoGet(`${base}/top_holders`, TopHoldersResponseSchema, {
      query: { holders: 10 },
    });
    const holders = [...res.data.attributes.holders]
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 10)
      .map((h) => ({ rank: h.rank, address: h.address, label: h.label ?? null, percentage: h.percentage }));
    // An empty list (seen on tokens minutes old) means CoinGecko has no data yet, not "nobody holds
    // anything": report it as unavailable so the check falls back to on-chain token accounts.
    if (holders.length === 0) return null;
    return {
      holders,
      top10Share: round(sum(holders.map((h) => h.percentage)), 4),
      lastUpdatedAt: res.data.attributes.last_updated_at ?? null,
    };
  } catch {
    return null;
  }
}

/** A pool claiming real money must show trading to match: spam pools claim billions on little volume. */
export function hasImplausibleReserve(liquidityUsd: number | null, volume24hUsd: number | null): boolean {
  const { minReserveUsd, maxReserveToVolume } = THRESHOLDS.poolPlausibility;
  if (liquidityUsd === null || liquidityUsd < minReserveUsd) return false;
  return liquidityUsd > maxReserveToVolume * (volume24hUsd ?? 0);
}

function toMarketPool(pool: Pool): MarketPool {
  const { attributes: a, relationships: r } = pool;
  const liquidityUsd = a.reserve_in_usd ?? null;
  const volume24hUsd = a.volume_usd?.h24 ?? null;
  return {
    address: a.address,
    name: cleanTokenText(a.name, TOKEN_TEXT_LIMITS.poolName),
    dexId: r.dex?.data.id ?? null,
    baseTokenAddress: stripNetwork(r.base_token.data.id),
    quoteTokenAddress: stripNetwork(r.quote_token.data.id),
    liquidityUsd,
    volume24hUsd,
    createdAt: a.pool_created_at ?? null,
    implausibleReserve: hasImplausibleReserve(liquidityUsd, volume24hUsd),
  };
}

// Token ids look like "solana_<mint>".
function stripNetwork(id: string): string {
  return id.startsWith(NETWORK_PREFIX) ? id.slice(NETWORK_PREFIX.length) : id;
}

function requireMint(mint: string): string {
  const address = parseMintAddress(mint);
  if (!address) throw new TypeError("getTokenMarket: invalid mint address");
  return address;
}

function sum(values: (number | null)[]): number {
  return values.reduce<number>((acc, v) => acc + (v ?? 0), 0);
}

function round(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
