import "server-only";
import { parseMintAddress } from "@/lib/address";
import { CoinGeckoError } from "@/lib/coingecko/client";
import { annotateSpan } from "@/lib/observability/spans";
import { getTokenMarket, type TokenMarketResult } from "@/lib/coingecko/market";
import { getTopHolders } from "@/lib/solana/holders";
import { getMintSecurity, type MintSecurityResult } from "@/lib/solana/mint";
import { getOwnerKinds, type OwnerKind } from "@/lib/solana/owners";
import { SolanaDataError } from "@/lib/solana/rpc";
import { THRESHOLDS, computeVerdict, evaluateRules, holdersUncheckedRule, type HolderSnapshot } from "./rules";
import type { Signal, Verdict } from "./types";

export type SourceError = string; // error kind only, e.g. "timeout", "rate_limited"

export type HolderRow = {
  address: string;
  label: string | null;
  percentage: number;
  /** Labeled "LP" by CoinGecko or owned by a program: left out of the concentration figure. */
  infrastructure: boolean;
};

export type TokenCheck = {
  mint: string;
  verdict: Verdict;
  signals: Signal[];
  data: {
    market: TokenMarketResult | null;
    mint: MintSecurityResult | null;
    holders: (HolderSnapshot & { holders: HolderRow[] }) | null;
    /** Which sources failed, by error kind. Never raw messages. */
    errors: { market?: SourceError; mint?: SourceError; holders?: SourceError };
  };
  checkedAt: string;
};

const CHECK_CACHE_MAX_ENTRIES = 500;

// Per server instance (each serverless instance has its own). Protects CoinGecko quota when
// the same mint is checked repeatedly. Stores the promise so concurrent calls share one fetch.
// TTLs count from when the check started: THRESHOLDS.cacheTtlMs.full for a complete result,
// shortened to .partial once the result shows a failed source, so recovery is picked up sooner.
const cache = new Map<string, { expiresAt: number; result: Promise<TokenCheck> }>();

/**
 * Runs every check for a mint, cached per mint (60s, or 15s when a source failed). Never throws for a source failure:
 * a failed source is reported in `data.errors`, adds an info signal and can only push the
 * verdict to "unknown". Throws TypeError for an invalid mint address.
 */
export function checkToken(mint: string): Promise<TokenCheck> {
  const address = parseMintAddress(mint);
  if (!address) return Promise.reject(new TypeError("checkToken: invalid mint address"));

  const now = Date.now();
  const hit = cache.get(address);
  const cached = hit !== undefined && hit.expiresAt > now;
  annotateSpan({ "staysafe.cache": cached ? "hit" : "miss" });
  if (cached) return hit.result;

  const result = runCheck(address);
  cache.delete(address); // re-insert at the end so eviction order stays oldest-first
  cache.set(address, { expiresAt: now + THRESHOLDS.cacheTtlMs.full, result });
  result.then(
    (check) => {
      const entry = cache.get(address);
      if (entry?.result === result && hasSourceError(check)) entry.expiresAt = now + THRESHOLDS.cacheTtlMs.partial;
    },
    // runCheck shouldn't reject, but never keep a rejected promise around.
    () => {
      if (cache.get(address)?.result === result) cache.delete(address);
    },
  );
  evict(now);
  return result;
}

function hasSourceError(check: TokenCheck): boolean {
  return Object.keys(check.data.errors).length > 0;
}

/** Test helper and manual reset. */
export function clearTokenCheckCache(): void {
  cache.clear();
}

function evict(now: number): void {
  if (cache.size <= CHECK_CACHE_MAX_ENTRIES) return;
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
  while (cache.size > CHECK_CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

async function runCheck(address: string): Promise<TokenCheck> {
  const errors: TokenCheck["data"]["errors"] = {};
  const [marketSettled, mintSettled] = await Promise.allSettled([
    getTokenMarket(address, { includeTopHolders: true }),
    getMintSecurity(address),
  ]);

  const market = marketSettled.status === "fulfilled" ? marketSettled.value : null;
  if (marketSettled.status === "rejected") errors.market = errorKind(marketSettled.reason);

  const mintResult = mintSettled.status === "fulfilled" ? mintSettled.value : null;
  if (mintSettled.status === "rejected") errors.mint = errorKind(mintSettled.reason);
  const mintSecurity = mintResult?.status === "ok" ? mintResult : null;

  // Prefer CoinGecko owner-level holders; fall back to RPC token accounts (one extra RPC round).
  let holders: TokenCheck["data"]["holders"] = null;
  if (market?.status === "listed" && market.topHolders) {
    const top = market.topHolders.holders;
    // One extra RPC call (8s timeout): accounts owned by a known DEX/perps program are infrastructure.
    // If it fails, fall back to CoinGecko's "LP" labels only.
    let kinds: Map<string, OwnerKind> | null = null;
    try {
      kinds = await getOwnerKinds(top.map((h) => h.address));
    } catch {
      kinds = null;
    }
    const rows: HolderRow[] = top.map((h) => ({
      address: h.address,
      label: h.label,
      percentage: h.percentage,
      infrastructure: isLpLabel(h.label) || kinds?.get(h.address) === "infrastructure",
    }));
    holders = {
      source: "coingecko",
      top10Share: market.topHolders.top10Share,
      otherShare: round4(rows.filter((r) => !r.infrastructure).reduce((acc, r) => acc + r.percentage, 0)),
      ownersChecked: kinds !== null,
      holders: rows,
    };
  } else if (mintSecurity) {
    try {
      const rpcHolders = await getTopHolders(address);
      if (rpcHolders.top10Share !== null) {
        holders = {
          source: "rpc",
          top10Share: rpcHolders.top10Share,
          otherShare: null,
          ownersChecked: false,
          holders: rpcHolders.holders.map((h) => ({
            address: h.tokenAccount,
            label: null,
            percentage: h.percentage,
            infrastructure: false,
          })),
        };
      }
    } catch (err) {
      errors.holders = errorKind(err);
    }
  }

  const unchecked = holdersUncheckedRule(market, holders !== null);
  const signals = [
    ...evaluateRules({ address, mint: mintSecurity, market, holders }),
    ...(unchecked ? [unchecked] : []),
    ...availabilitySignals(market, mintResult),
    ...(holders === null && mintSecurity && !unchecked ? [HOLDERS_UNAVAILABLE] : []),
  ];
  // Fail closed: without mint data, market data or holders, the check can never read as clear.
  const coreDataMissing = !mintSecurity || market?.status !== "listed" || holders === null;

  return {
    mint: address,
    verdict: computeVerdict(signals, { coreDataMissing }),
    signals,
    data: { market, mint: mintResult, holders, errors },
    checkedAt: new Date().toISOString(),
  };
}

const HOLDERS_UNAVAILABLE: Signal = {
  id: "holders_unavailable",
  severity: "info",
  label: "Holders could not be checked",
  detail: "Holder concentration was not measured, so no verdict can say the token looks clear. Try again in a minute.",
};

function availabilitySignals(market: TokenMarketResult | null, mint: MintSecurityResult | null): Signal[] {
  const out: Signal[] = [];
  if (mint === null) {
    out.push({
      id: "mint_data_unavailable",
      severity: "info",
      label: "On-chain mint data could not be loaded",
      detail: "Mint and freeze authorities were not checked. Try again in a minute.",
    });
  } else if (mint.status !== "ok") {
    out.push({
      id: "not_a_mint",
      severity: "info",
      label: mint.status === "not_found" ? "No account exists at this address" : "This address is not a token mint",
      detail: "Paste the token's mint address, not a wallet, pool or token account.",
    });
  }
  if (market === null) {
    out.push({
      id: "market_data_unavailable",
      severity: "info",
      label: "Market data could not be loaded",
      detail: "Liquidity, volume and pool age were not checked. Try again in a minute.",
    });
  }
  return out;
}

/** CoinGecko labels liquidity pool holders "LP" (the only infrastructure label seen in real responses). */
function isLpLabel(label: string | null): boolean {
  return label?.trim().toUpperCase() === "LP";
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function errorKind(err: unknown): SourceError {
  if (err instanceof CoinGeckoError || err instanceof SolanaDataError) return err.kind;
  return "unexpected";
}
