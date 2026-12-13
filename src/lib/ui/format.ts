// Pure display helpers for the checker UI. No React, no server-only imports: safe in the browser.
import { prioritizeReasons } from "@/lib/score/reason-order";
import { VERDICT_TEXT, type Severity, type Verdict } from "@/lib/score/types";

export const EMPTY = "—";

export const HONESTY_NOTE =
  "This is a quick automated check, not financial advice. A clean result does not mean a token is safe.";

// Fraction digits are always set explicitly: the currency defaults differ between ICU versions
// (Node 22 renders compact $3.4B as "$3.40B", Node 24 as "$3.4B").
const usdWhole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const usdCents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** "$0.42", "$4,321", "$1.25M". Null or non-finite -> "—". */
export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY;
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return usdCompact.format(value);
  if (abs > 0 && abs < 1) return usdCents.format(value);
  return usdWhole.format(value);
}

/** Pool age in whole days -> "Less than a day", "1 day", "45 days", "4 months", "2 years". */
export function formatAge(days: number | null | undefined): string {
  if (days === null || days === undefined || !Number.isFinite(days) || days < 0) return EMPTY;
  const d = Math.floor(days);
  if (d < 1) return "Less than a day";
  if (d < 90) return d === 1 ? "1 day" : `${d} days`;
  if (d < 730) return `${Math.floor(d / 30)} months`;
  return `${Math.floor(d / 365)} years`;
}

/** 0..100 -> "12.5%", "100%", "<0.01%". */
export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY;
  if (value > 0 && value < 0.01) return "<0.01%";
  return `${Number(value.toFixed(2))}%`;
}

/** "BzJg…95jMi" style: keeps both ends so an address can still be compared by eye. */
export function truncateAddress(address: string, head = 4, tail = 4): string {
  if (address.length <= head + tail + 1) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export type Tone = "danger" | "warning" | "ok" | "neutral";

export type VerdictCopy = { title: string; note: string; tone: Tone; icon: "octagon" | "triangle" | "check" | "question" };

const VERDICT_STYLE: Record<Verdict, Pick<VerdictCopy, "tone" | "icon">> = {
  high_risk: { tone: "danger", icon: "octagon" },
  caution: { tone: "warning", icon: "triangle" },
  looks_ok: { tone: "ok", icon: "check" },
  unknown: { tone: "neutral", icon: "question" },
};

export function verdictCopy(verdict: Verdict): VerdictCopy {
  return { ...VERDICT_TEXT[verdict], ...VERDICT_STYLE[verdict] };
}

/**
 * The full signal list's order: the same rule as the short reason lists (an impersonation signal first), then
 * critical, warnings, info. Stable within each group. Ordering only: no rule or verdict depends on it.
 */
export function sortSignals<T extends { severity: Severity; label: string; id?: string }>(signals: readonly T[]): T[] {
  return prioritizeReasons(signals);
}

export type SourceErrors = { market?: string; mint?: string; holders?: string };

const SOURCE_NAME: Record<keyof SourceErrors, string> = {
  market: "Market data (CoinGecko)",
  mint: "On-chain mint data (Solana RPC)",
  holders: "Holder data (Solana RPC)",
};

/** One line per source that failed, e.g. "Market data (CoinGecko) was unavailable." */
export function sourceDownMessages(errors: SourceErrors): string[] {
  return (Object.keys(SOURCE_NAME) as (keyof SourceErrors)[])
    .filter((key) => errors[key] !== undefined)
    .map((key) => `${SOURCE_NAME[key]} was unavailable${errors[key] === "rate_limited" ? " (rate limited)" : ""}.`);
}

export function rateLimitMessage(retryAfterSeconds: number | null): string {
  if (retryAfterSeconds === null || !Number.isFinite(retryAfterSeconds) || retryAfterSeconds <= 0) {
    return "Too many checks. Please wait a moment and try again.";
  }
  const s = Math.ceil(retryAfterSeconds);
  return `Too many checks. Try again in ${s} second${s === 1 ? "" : "s"}.`;
}

/** Authority value -> "Revoked" or the address shortened. */
export function formatAuthority(authority: string | null): string {
  return authority === null ? "Revoked" : truncateAddress(authority);
}

/** Facts labels say exactly what was measured. "Top" = the 20 most traded pools CoinGecko lists. */
export function liquidityTerm(scope: "all_pools" | "top_pools" | null): string {
  return scope === "top_pools" ? "Liquidity (top pools)" : "Liquidity";
}

export function poolAgeTerm(allPoolsSeen: boolean | null): string {
  return allPoolsSeen === false ? "Oldest of top pools" : "Oldest pool age";
}

type FeeFact = { olderBps: number; newerBps: number; configAuthority: string | null };

/** "1%", "1% → 2%" when a higher fee is scheduled, plus "(changeable)" while a fee authority exists. */
export function formatTransferFee(fee: FeeFact): string {
  const pct = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;
  const rate = fee.newerBps !== fee.olderBps ? `${pct(fee.olderBps)} → ${pct(fee.newerBps)}` : pct(fee.newerBps);
  return fee.configAuthority ? `${rate} (changeable)` : rate;
}

/**
 * Second figure for the top holders fact, e.g. " (13.8% excluding pools and programs)".
 * Empty when nothing was excluded or for the RPC source (token accounts, no labels).
 */
export function holderShareSuffix(h: { top10Share: number; otherShare: number | null; ownersChecked: boolean }): string {
  if (h.otherShare === null || Math.abs(h.otherShare - h.top10Share) < 0.005) return "";
  const what = h.ownersChecked ? "pools and programs" : "labeled pools";
  return ` (${formatPercent(h.otherShare)} excluding ${what})`;
}
