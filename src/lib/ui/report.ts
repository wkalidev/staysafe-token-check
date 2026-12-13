// Pure helpers for the result view: risk meter, "why it matters", holder bars and share links.
// No React and no server-only imports: safe in the browser.
import { NO_SIGNALS_EXPLANATION, SIGNAL_EXPLANATIONS, explainSignal } from "@/lib/explain/content";
import { reportUrl } from "@/lib/site";
import { VERDICT_EMOJI } from "@/lib/telegram/legend";
import type { Severity, SignalId, Verdict } from "@/lib/score/types";
import { prioritizeReasons } from "@/lib/score/reason-order";
import { truncateAddress } from "./format";

type UiSignal = { id: string; severity: Severity; label: string; detail: string };

export type SignalCounts = Record<Severity, number>;

export function signalCounts(signals: readonly { severity: Severity }[]): SignalCounts {
  const counts: SignalCounts = { critical: 0, warn: 0, info: 0 };
  for (const s of signals) counts[s.severity] += 1;
  return counts;
}

/**
 * Where the verdict sits on the four-step risk meter (0 = no major red flags … 3 = high risk). The meter shows
 * the verdict's band, never a made-up percentage: the checks are rules, not a calibrated probability.
 * "Not enough data" has no position.
 */
export function meterStep(verdict: Verdict, counts: SignalCounts): 0 | 1 | 2 | 3 | null {
  switch (verdict) {
    case "unknown":
      return null;
    case "looks_ok":
      return 0;
    case "caution":
      return counts.warn >= 3 ? 2 : 1;
    case "high_risk":
      return 3;
  }
}

function isSignalId(id: string): id is SignalId {
  return Object.hasOwn(SIGNAL_EXPLANATIONS, id);
}

/** "Why it matters" for one signal, from the rule-based explanations; the detail line if the id is unknown. */
export function whyItMatters(signal: UiSignal, mint: string): string {
  if (!isSignalId(signal.id)) return signal.detail;
  return explainSignal({ ...signal, id: signal.id }, mint);
}

/** The rule-based "What this means": the top three signals explained, impersonation then most severe first, no repeats. */
export function ruleBasedSummary(signals: readonly UiSignal[], mint: string): string {
  const top = prioritizeReasons(signals).slice(0, 3);
  if (top.length === 0) return NO_SIGNALS_EXPLANATION;
  return [...new Set(top.map((s) => whyItMatters(s, mint)))].join(" ");
}

export type HolderBar = { key: string; label: string; percentage: number; infrastructure: boolean };

/**
 * Bars for the holder chart: the top holders (labeled when CoinGecko knows them) and one "Everyone else" bar,
 * so the bars always add up to 100%. Percentages are clamped to 0..100.
 */
export function holderBars(
  holders: readonly { address: string; label: string | null; percentage: number; infrastructure: boolean }[],
  max = 10,
): HolderBar[] {
  const clamp = (n: number) => Math.min(100, Math.max(0, Number.isFinite(n) ? n : 0));
  const top = [...holders].sort((a, b) => b.percentage - a.percentage).slice(0, max);
  const bars: HolderBar[] = top.map((h) => ({
    key: h.address,
    label: h.label ?? truncateAddress(h.address),
    percentage: clamp(h.percentage),
    infrastructure: h.infrastructure,
  }));
  const rest = clamp(100 - bars.reduce((sum, b) => sum + b.percentage, 0));
  if (bars.length > 0 && rest >= 0.01) bars.push({ key: "rest", label: "Everyone else", percentage: rest, infrastructure: false });
  return bars;
}

const SHARE_VERDICT: Record<Verdict, string> = {
  high_risk: `${VERDICT_EMOJI.high_risk} High risk`,
  caution: `${VERDICT_EMOJI.caution} Caution`,
  looks_ok: `${VERDICT_EMOJI.looks_ok} No major red flags (not a guarantee)`,
  unknown: `${VERDICT_EMOJI.unknown} Not enough data`,
};

/** Text for X and Telegram. Never includes the token name: names are attacker-chosen and could carry a scam link. */
export function shareText(verdict: Verdict, mint: string): string {
  return `${SHARE_VERDICT[verdict]} for Solana token ${truncateAddress(mint)}. Checked with StaySafe Token Check:`;
}

export function shareLinks(verdict: Verdict, mint: string): { url: string; x: string; telegram: string } {
  const url = reportUrl(mint);
  const text = shareText(verdict, mint);
  const q = (params: Record<string, string>) => new URLSearchParams(params).toString();
  return {
    url,
    x: `https://x.com/intent/post?${q({ text, url })}`,
    telegram: `https://t.me/share/url?${q({ url, text })}`,
  };
}

type HolderSourceInfo = { source: "coingecko" | "rpc"; ownersChecked: boolean; holders: readonly { infrastructure: boolean }[] };

/**
 * The note under "Largest holders", naming where each part of the data came from. With CoinGecko listing the token, the
 * holder list is CoinGecko's and only the pool/program tags come from the Solana RPC; otherwise the whole list is read
 * on-chain, and those token accounts are not grouped by owner.
 */
export function holderSourceNote(holders: HolderSourceInfo): string {
  const pools = holders.holders.some((h) => h.infrastructure)
    ? "Pools and programs (marked “pool”) hold tokens for trading, not for one person. "
    : "";
  if (holders.source === "rpc") {
    return `${pools}Largest token accounts read directly from the Solana RPC: CoinGecko had no holder data for this token. One owner can hold several accounts.`;
  }
  return holders.ownersChecked
    ? `${pools}Holder data by CoinGecko API. Pool and program owners checked on the Solana RPC.`
    : `${pools}Holder data by CoinGecko API.`;
}

/** The watch report's date line, always in UTC so every reader sees the same: "Dec 13, 2026 · 14:02 UTC". */
export function reportDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(date);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  return `${day} · ${time} UTC`;
}

/**
 * The watch report's top reasons: an impersonation reason first, then the most serious signals, at most `max`.
 * Info signals only when nothing serious fired (then they are the whole story, e.g. a regulated issuer's powers).
 */
export function topReasons<T extends { severity: Severity; label: string; id?: string }>(signals: readonly T[], max = 3): T[] {
  const sorted = prioritizeReasons(signals);
  const serious = sorted.filter((s) => s.severity !== "info");
  return (serious.length > 0 ? serious : sorted).slice(0, max);
}
