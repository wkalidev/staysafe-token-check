import type { TokenMarket, TokenMarketResult } from "@/lib/coingecko/market";
import type { MintSecurity } from "@/lib/solana/mint";
import type { Severity, Signal, Verdict } from "./types";

// Pure rules: no I/O, no clock. Tune risk levels here only.
export const THRESHOLDS = {
  /** Total USD liquidity across the top pools. Below `warn` -> warn, below `critical` -> critical. */
  liquidityUsd: { warn: 10_000, critical: 1_000 },
  /** Oldest pool younger than this many days -> warn. */
  minPoolAgeDays: 2,
  /** 24h volume / liquidity above this -> warn (possible wash trading). */
  maxVolumeToLiquidity: 10,
  /** Top 10 share of supply in percent. Above `warn` -> warn, above `critical` -> critical. */
  top10SharePct: { warn: 50, critical: 80 },
  /** Warnings needed (without any critical) for a "caution" verdict. */
  warningsForCaution: 2,
  /** How long checkToken caches a result per mint, in ms. `partial` applies when any source failed. */
  cacheTtlMs: { full: 60_000, partial: 15_000 },
} as const;

export type HolderSnapshot = {
  /** "coingecko" = owner wallets; "rpc" = raw token accounts (LP vaults and exchanges included). */
  source: "coingecko" | "rpc";
  top10Share: number;
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const pct = (n: number) => `${Number(n.toFixed(2))}%`;

export function mintAuthorityRule(mint: MintSecurity): Signal | null {
  if (mint.mintAuthority === null) return null;
  return {
    id: "mint_authority_active",
    severity: "critical",
    label: "Mint authority is active",
    detail: "An account can still create new tokens, which can dilute every holder.",
  };
}

export function freezeAuthorityRule(mint: MintSecurity): Signal | null {
  if (mint.freezeAuthority === null) return null;
  return {
    id: "freeze_authority_active",
    severity: "critical",
    label: "Freeze authority is active",
    detail:
      "An account can freeze holder balances so they cannot be sold or moved. Some regulated stablecoins keep this on purpose.",
  };
}

export function permanentDelegateRule(mint: MintSecurity): Signal | null {
  if (!mint.isToken2022 || !mint.extensions.includes("permanentDelegate")) return null;
  return {
    id: "permanent_delegate",
    severity: "critical",
    label: "Token-2022 permanent delegate is set",
    detail: "A delegate can transfer or burn tokens from any holder's account at any time.",
  };
}

export function transferHookRule(mint: MintSecurity): Signal | null {
  if (!mint.isToken2022 || !mint.extensions.includes("transferHook")) return null;
  return {
    id: "transfer_hook",
    severity: "warn",
    label: "Token-2022 transfer hook is set",
    detail: "Every transfer runs a custom program, which can be changed to block or tax sells.",
  };
}

export function liquidityRule(market: TokenMarket): Signal | null {
  const { liquidityUsd } = THRESHOLDS;
  const value = market.totalLiquidityUsd;
  if (value >= liquidityUsd.warn) return null;
  const severity: Severity = value < liquidityUsd.critical ? "critical" : "warn";
  return {
    id: "low_liquidity",
    severity,
    label: `Total liquidity is ${usd.format(value)}`,
    detail: `Below ${usd.format(severity === "critical" ? liquidityUsd.critical : liquidityUsd.warn)}. Small pools are easy to drain and prices move sharply on small trades.`,
  };
}

export function poolAgeRule(market: TokenMarket): Signal | null {
  const age = market.oldestPoolAgeDays;
  if (age === null || age >= THRESHOLDS.minPoolAgeDays) return null;
  return {
    id: "new_pool",
    severity: "warn",
    label: age === 0 ? "Oldest pool was created less than a day ago" : `Oldest pool is ${age} day${age === 1 ? "" : "s"} old`,
    detail: `Pools younger than ${THRESHOLDS.minPoolAgeDays} days have little trading history.`,
  };
}

export function volumeToLiquidityRule(market: TokenMarket): Signal | null {
  if (market.totalLiquidityUsd <= 0) return null; // covered by liquidityRule
  const ratio = market.volume24hUsd / market.totalLiquidityUsd;
  if (ratio <= THRESHOLDS.maxVolumeToLiquidity) return null;
  return {
    id: "high_volume_to_liquidity",
    severity: "warn",
    label: `24h volume is ${Number(ratio.toFixed(1))}x the liquidity`,
    detail: `Above ${THRESHOLDS.maxVolumeToLiquidity}x. Volume this high relative to liquidity can be a sign of wash trading.`,
  };
}

export function holderConcentrationRule(holders: HolderSnapshot): Signal | null {
  const { warn, critical } = THRESHOLDS.top10SharePct;
  const share = holders.top10Share;
  if (share <= warn) return null;
  const base: Severity = share > critical ? "critical" : "warn";

  if (holders.source === "coingecko") {
    return {
      id: "holder_concentration",
      severity: base,
      label: `Top 10 wallets hold ${pct(share)} of supply`,
      detail: `Above ${base === "critical" ? critical : warn}%. A few wallets can move the price a lot by selling.`,
    };
  }
  // Token accounts, not owners: LP vaults, exchanges and burn accounts inflate the number,
  // so the evidence is weaker and severity drops one step.
  return {
    id: "holder_concentration",
    severity: base === "critical" ? "warn" : "info",
    label: `Top 10 token accounts hold ${pct(share)} of supply`,
    detail:
      "Measured per token account, not per wallet. Liquidity pool and exchange accounts are included and can inflate this figure.",
  };
}

export function notListedRule(market: TokenMarketResult): Signal | null {
  if (market.status !== "not_listed") return null;
  return {
    id: "not_listed",
    severity: "info",
    label: "No pools found on CoinGecko",
    detail: "Liquidity, volume and pool age could not be checked.",
  };
}

export type RuleInput = {
  mint: MintSecurity | null;
  market: TokenMarketResult | null;
  holders: HolderSnapshot | null;
};

/** Runs every rule on the data that is available. Missing inputs simply skip their rules. */
export function evaluateRules({ mint, market, holders }: RuleInput): Signal[] {
  const results: (Signal | null)[] = [];
  if (mint) {
    results.push(mintAuthorityRule(mint), freezeAuthorityRule(mint), permanentDelegateRule(mint), transferHookRule(mint));
  }
  if (market) {
    results.push(notListedRule(market));
    if (market.status === "listed") {
      results.push(liquidityRule(market), poolAgeRule(market), volumeToLiquidityRule(market));
    }
  }
  if (holders) results.push(holderConcentrationRule(holders));
  return results.filter((s): s is Signal => s !== null);
}

/**
 * Evidence escalates, missing data never clears:
 * any critical -> high_risk; enough warnings -> caution; missing core data -> unknown; else looks_ok.
 */
export function computeVerdict(signals: Signal[], options: { coreDataMissing?: boolean } = {}): Verdict {
  if (signals.some((s) => s.severity === "critical")) return "high_risk";
  const warnings = signals.filter((s) => s.severity === "warn").length;
  if (warnings >= THRESHOLDS.warningsForCaution) return "caution";
  if (options.coreDataMissing) return "unknown";
  return "looks_ok";
}
