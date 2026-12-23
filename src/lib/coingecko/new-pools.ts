import "server-only";
import { parseMintAddress } from "@/lib/address";
import { annotateSpan, reportError, toolSpan } from "@/lib/observability/spans";
import { CoinGeckoError, coingeckoGet } from "./client";
import { PoolSchema, PoolsResponseSchema, type Pool } from "./schemas";

/** The new-pools list is cached this long, shared by every visitor, to protect the CoinGecko quota. */
export const NEW_POOLS_CACHE_MS = 60_000;

/** A fresh pool qualifies with at least this much liquidity and 24h volume (USD). */
export const FRESH_POOL_MIN = { reserveUsd: 2_000, volumeH24Usd: 1_000 } as const;

// Quote tokens: a pool whose base is one of these is not checking a new token.
const QUOTE_MINTS = new Set([
  "So11111111111111111111111111111111111111112", // Wrapped SOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

type Cached = { at: number; mints: string[] };
let cache: Cached | null = null;

export function clearNewPoolsCache(): void {
  cache = null;
}

/** "solana_<mint>" -> mint, or null when it is not a valid mint address. */
function mintFromTokenId(id: string): string | null {
  return parseMintAddress(id.startsWith("solana_") ? id.slice("solana_".length) : null);
}

/** Base token mints of recent pools with some liquidity and volume, newest first, deduplicated. */
export function freshPoolMints(pools: Pool[]): string[] {
  const seen = new Set<string>();
  for (const pool of pools) {
    const reserve = pool.attributes.reserve_in_usd ?? 0;
    const volume = pool.attributes.volume_usd?.h24 ?? 0;
    if (reserve < FRESH_POOL_MIN.reserveUsd || volume < FRESH_POOL_MIN.volumeH24Usd) continue;
    const mint = mintFromTokenId(pool.relationships.base_token.data.id);
    if (mint && !QUOTE_MINTS.has(mint)) seen.add(mint);
  }
  return [...seen];
}

/**
 * Candidate mints from CoinGecko's Solana new pools (one request per NEW_POOLS_CACHE_MS at most).
 * Pools that fail validation are skipped; throws CoinGeckoError when the request itself fails.
 */
export async function getFreshPoolMints(now: number = Date.now()): Promise<string[]> {
  if (cache && now - cache.at < NEW_POOLS_CACHE_MS) return cache.mints;
  const res = await coingeckoGet("/onchain/networks/solana/new_pools", PoolsResponseSchema);
  const pools = res.data.flatMap((raw) => {
    const parsed = PoolSchema.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  cache = { at: now, mints: freshPoolMints(pools) };
  return cache.mints;
}

/** One candidate at random, so repeated clicks do not keep landing on the same token. */
export function pickFreshMint(mints: string[], random: () => number = Math.random): string | null {
  if (mints.length === 0) return null;
  return mints[Math.min(mints.length - 1, Math.floor(random() * mints.length))] ?? null;
}

/** The daily scout checks at most this many tokens per run. */
export const SCOUT_MAX_CANDIDATES = 20;

// Megafilter (Analyst plan and above): Solana pools created in the last 24 hours with some liquidity and
// volume, most traded first: the new tokens people are most likely to be buying.
const MEGAFILTER_QUERY = {
  networks: "solana",
  pool_created_hour_max: 24,
  reserve_in_usd_min: FRESH_POOL_MIN.reserveUsd,
  h24_volume_usd_min: FRESH_POOL_MIN.volumeH24Usd,
  sort: "h24_volume_usd_desc",
  page: 1,
} as const;

function validPools(data: unknown[]): Pool[] {
  return data.flatMap((raw) => {
    const parsed = PoolSchema.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
}

export type ScoutCandidates = { source: "megafilter" | "new_pools"; mints: string[] };

/**
 * Base token mints for the daily scout, at most `limit`. Megafilter first; if it fails for any reason
 * (plan without access, outage), the plain new pools list. Throws only when both fail.
 */
export async function getScoutCandidates(limit: number = SCOUT_MAX_CANDIDATES): Promise<ScoutCandidates> {
  try {
    const mints = await toolSpan("coingecko_megafilter", {}, candidateErrorKind, async () => {
      const res = await coingeckoGet("/onchain/pools/megafilter", PoolsResponseSchema, { query: MEGAFILTER_QUERY });
      return scoutMints(res.data, limit);
    });
    if (mints.length > 0) return { source: "megafilter", mints };
  } catch (err) {
    // Kind only. The fallback below still runs.
    console.error("[scout] megafilter unavailable, using new_pools", { kind: candidateErrorKind(err) });
    reportError("scout.megafilter", candidateErrorKind(err), "warning");
  }
  const mints = await toolSpan("coingecko_new_pools", {}, candidateErrorKind, async () => {
    const res = await coingeckoGet("/onchain/networks/solana/new_pools", PoolsResponseSchema);
    return scoutMints(res.data, limit);
  });
  return { source: "new_pools", mints };
}

function scoutMints(data: unknown[], limit: number): string[] {
  const mints = freshPoolMints(validPools(data)).slice(0, limit);
  annotateSpan({ "staysafe.pools.returned": data.length, "staysafe.tokens.candidates": mints.length });
  return mints;
}

function candidateErrorKind(err: unknown): string {
  return err instanceof CoinGeckoError ? err.kind : "unexpected";
}
