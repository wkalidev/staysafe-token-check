import "server-only";
import { parseMintAddress } from "@/lib/address";
import { CoinGeckoError, coingeckoGet } from "./client";
import {
  PoolSchema,
  PoolsResponseSchema,
  TokenInfoResponseSchema,
  TopHoldersResponseSchema,
  type Pool,
} from "./schemas";

const NETWORK = "solana";
const DAY_MS = 86_400_000;
const NETWORK_PREFIX = `${NETWORK}_`;

export type MarketPool = {
  address: string;
  name: string;
  dexId: string | null;
  baseTokenAddress: string;
  quoteTokenAddress: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  createdAt: string | null;
};

export type CoinGeckoTopHolders = {
  holders: { rank: number; address: string; label: string | null; percentage: number }[];
  top10Share: number;
  lastUpdatedAt: string | null;
};

export type TokenMarket = {
  status: "listed";
  token: { name: string; symbol: string } | null;
  totalLiquidityUsd: number;
  volume24hUsd: number;
  oldestPoolAgeDays: number | null;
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
 * Market data for a Solana mint from CoinGecko onchain.
 * Totals cover the first page of pools (top 20, ranked by liquidity and 24h volume),
 * which carries almost all of a token's liquidity.
 * Throws CoinGeckoError on transport, auth or schema failures of the pools request.
 */
export async function getTokenMarket(
  mint: string,
  options: GetTokenMarketOptions = {},
): Promise<TokenMarketResult> {
  const address = requireMint(mint);
  const base = `/onchain/networks/${NETWORK}/tokens/${encodeURIComponent(address)}`;

  const [poolsResponse, info, topHolders] = await Promise.all([
    coingeckoGet(`${base}/pools`, PoolsResponseSchema).catch((err: unknown) => {
      if (err instanceof CoinGeckoError && err.kind === "not_found") return null;
      throw err;
    }),
    // Name and symbol are nice to have; never fail the check because of them.
    coingeckoGet(`${base}/info`, TokenInfoResponseSchema).catch(() => null),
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

  const attrs = info?.data.attributes;
  const result: TokenMarket = {
    status: "listed",
    token: attrs ? { name: attrs.name, symbol: attrs.symbol } : null,
    totalLiquidityUsd: sum(pools.map((p) => p.liquidityUsd)),
    volume24hUsd: sum(pools.map((p) => p.volume24hUsd)),
    oldestPoolAgeDays: oldest === null ? null : Math.max(0, Math.floor((now - oldest) / DAY_MS)),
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
    return {
      holders,
      top10Share: round(sum(holders.map((h) => h.percentage)), 4),
      lastUpdatedAt: res.data.attributes.last_updated_at ?? null,
    };
  } catch {
    return null;
  }
}

function toMarketPool(pool: Pool): MarketPool {
  const { attributes: a, relationships: r } = pool;
  return {
    address: a.address,
    name: a.name,
    dexId: r.dex?.data.id ?? null,
    baseTokenAddress: stripNetwork(r.base_token.data.id),
    quoteTokenAddress: stripNetwork(r.quote_token.data.id),
    liquidityUsd: a.reserve_in_usd ?? null,
    volume24hUsd: a.volume_usd?.h24 ?? null,
    createdAt: a.pool_created_at ?? null,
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
