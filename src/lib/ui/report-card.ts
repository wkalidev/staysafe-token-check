// What the shareable report image shows for a token in the feed. Pure: no React, no server-only imports.
// The text comes from feed records, which were already cleaned and length-capped when they were stored.
import type { FeedItem } from "@/lib/feed/item";
import type { Verdict } from "@/lib/score/types";
import { truncateAddress } from "./format";
import { VERDICT_PILL } from "./hub";
import { reportDate } from "./report";

export const REPORT_IMAGE_PATH = "/api/report-image";
/** A report image changes only when the token is checked again; a fallback card should give way to it soon. */
export const REPORT_IMAGE_CACHE = "public, max-age=300, s-maxage=600, stale-while-revalidate=600";
export const FALLBACK_IMAGE_CACHE = "public, max-age=60, s-maxage=60";

/** Where the report image for a mint lives. The mint is a validated base58 address, so it needs no escaping. */
export function reportImageUrl(mint: string): string {
  return `${REPORT_IMAGE_PATH}?mint=${encodeURIComponent(mint)}`;
}

/** Stamp colors on the dark card, the same as the site's dark theme. */
export const REPORT_TONE: Record<Verdict, string> = {
  high_risk: "#ff7a5c",
  caution: "#f2a93b",
  looks_ok: "#b8f400",
  unknown: "#a9a294",
};

const CARD_LIMITS = { name: 28, reason: 64 } as const;

/**
 * Keeps printable Latin-script text only. The image renderer fetches a font or an emoji image from a CDN for any
 * glyph it lacks; dropping those characters means token text can never make the server request anything.
 */
export function imageSafeText(text: string, max: number): string {
  const kept = text
    .normalize("NFC")
    .replace(/[^ -~ -ɏ–—‘’“”…]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return kept.length > max ? `${kept.slice(0, max - 1).trimEnd()}…` : kept;
}

export type ReportCard = {
  name: string;
  symbol: string | null;
  mint: string;
  verdict: Verdict;
  stamp: string;
  tone: string;
  date: string;
  reasons: string[];
};

export function reportCard(item: FeedItem): ReportCard {
  const name = item.nameHidden ? "" : imageSafeText(item.name ?? "", CARD_LIMITS.name);
  const symbol = item.nameHidden ? "" : imageSafeText(item.symbol ?? "", 12);
  return {
    name: name || symbol || "A Solana token",
    symbol: name && symbol ? symbol : null,
    mint: truncateAddress(item.mint),
    verdict: item.verdict,
    stamp: VERDICT_PILL[item.verdict].toUpperCase(),
    tone: REPORT_TONE[item.verdict],
    date: reportDate(item.checkedAt),
    reasons: item.reasons.map((r) => imageSafeText(r.label, CARD_LIMITS.reason)).filter(Boolean).slice(0, 3),
  };
}
