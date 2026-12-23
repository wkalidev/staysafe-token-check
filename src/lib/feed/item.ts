// The live feed: one short record per token, built from our own checks and the daily scout. Never visitor text.
//
// What a record may hold is fixed here and nowhere else: the mint, the token's cleaned name and symbol, the verdict,
// up to three of our own reasons and timestamps. Nothing about who ran a check (no IP, no wallet, no user agent) is
// ever passed in, so nothing about them can be stored.
import { z } from "zod";
import { cleanTokenText } from "@/lib/coingecko/token-text";
import type { TokenCheck } from "@/lib/score/check";
import { establishedToken } from "@/lib/score/established";
import { IMPERSONATION_SIGNAL_IDS, prioritizeReasons } from "@/lib/score/reason-order";
import { regulatedIssuer } from "@/lib/score/regulated";

/** Shorter than the API's own limits: a feed card has one line for the name. */
export const FEED_TEXT_LIMITS = { name: 40, symbol: 12, reason: 90 } as const;
export const FEED_REASONS = 3;
/** Items kept in the store. Older ones fall off the end. */
export const FEED_CAP = 200;


// A link, domain, @handle or t.me invite in a token name is an advert or a phishing lure: we never show it.
const LINK_LIKE = /(https?:|www\.|t\.me|\bdiscord\.gg|@[a-z0-9_]{3,}|\b[a-z0-9-]{2,}\.(com|io|xyz|net|org|app|gg|fun|me|co|so|ly|link|site|online|pro|vip|top)\b)/i;

const SeveritySchema = z.enum(["critical", "warn", "info"]);
const VerdictSchema = z.enum(["high_risk", "caution", "looks_ok", "unknown"]);

export const FeedItemSchema = z.object({
  mint: z.string().min(32).max(44),
  name: z.string().max(FEED_TEXT_LIMITS.name).nullable(),
  symbol: z.string().max(FEED_TEXT_LIMITS.symbol).nullable(),
  /** True when the name or symbol was withheld because it carried a link or a handle. */
  nameHidden: z.boolean(),
  verdict: VerdictSchema,
  reasons: z.array(z.object({ severity: SeveritySchema, label: z.string().max(FEED_TEXT_LIMITS.reason) })).max(FEED_REASONS),
  critical: z.number().int().min(0),
  warnings: z.number().int().min(0),
  impersonation: z.boolean(),
  newPool: z.boolean(),
  /**
   * When the token's oldest pool was created, only when every pool was seen (otherwise the oldest one we saw may
   * not be the token's first). Records stored before this field existed read as null.
   */
  poolCreatedAt: z.iso.datetime().nullable().default(null),
  /** On a curated list of known issuers and established projects (regulated.ts, established.ts). */
  verified: z.boolean().default(false),
  source: z.enum(["scout", "check"]),
  /** How many times this mint was recorded: a count only, never who. */
  checks: z.number().int().min(1),
  firstSeenAt: z.iso.datetime(),
  checkedAt: z.iso.datetime(),
});

export type FeedItem = z.infer<typeof FeedItemSchema>;
export type FeedSource = FeedItem["source"];

function cleanText(text: string, max: number): string | null {
  const cleaned = cleanTokenText(text, max);
  return cleaned === "" ? null : cleaned;
}

/**
 * The feed record for a finished check, or null when it does not belong in the feed:
 * - the address is not a mint (a pasted wallet address must never be listed);
 * - a visitor's check of a token CoinGecko does not list (anyone can mint a token for free, so unlisted tokens
 *   would let one person fill our home page with names of their choosing; the scout only reads listed pools).
 */
export function feedItemFromCheck(check: TokenCheck, source: FeedSource): FeedItem | null {
  if (check.data.mint?.status !== "ok") return null;
  const market = check.data.market;
  if (source === "check" && market?.status !== "listed") return null;

  const token = market?.status === "listed" ? market.token : null;
  const rawName = token?.name ?? "";
  const rawSymbol = token?.symbol ?? "";
  const nameHidden = LINK_LIKE.test(rawName) || LINK_LIKE.test(rawSymbol);

  // Impersonation leads, then by severity, so the borrowed name is never cut from the three stored reasons.
  const sorted = prioritizeReasons(check.signals);
  const serious = sorted.filter((s) => s.severity !== "info");
  const reasons = (serious.length > 0 ? serious : sorted).slice(0, FEED_REASONS).map((s) => ({
    severity: s.severity,
    label: cleanTokenText(s.label, FEED_TEXT_LIMITS.reason),
  }));

  return {
    mint: check.mint,
    name: nameHidden ? null : cleanText(rawName, FEED_TEXT_LIMITS.name),
    symbol: nameHidden ? null : cleanText(rawSymbol, FEED_TEXT_LIMITS.symbol),
    nameHidden,
    verdict: check.verdict,
    reasons,
    critical: check.signals.filter((s) => s.severity === "critical").length,
    warnings: check.signals.filter((s) => s.severity === "warn").length,
    impersonation: check.signals.some((s) => IMPERSONATION_SIGNAL_IDS.has(s.id)),
    newPool: check.signals.some((s) => s.id === "new_pool"),
    poolCreatedAt: market?.status === "listed" && market.allPoolsSeen ? (market.oldestPoolCreatedAt ?? null) : null,
    verified: establishedToken(check.mint) !== null || regulatedIssuer(check.mint) !== null,
    source,
    checks: 1,
    firstSeenAt: check.checkedAt,
    checkedAt: check.checkedAt,
  };
}

/**
 * Adds `incoming` to `existing`: one item per mint (the newest record wins, keeping when we first saw it and adding
 * up the count), newest first, at most `cap` items.
 */
export function mergeFeed(existing: readonly FeedItem[], incoming: readonly FeedItem[], cap = FEED_CAP): FeedItem[] {
  const byMint = new Map<string, FeedItem>();
  for (const item of existing) {
    const seen = byMint.get(item.mint);
    if (!seen || item.checkedAt > seen.checkedAt) byMint.set(item.mint, item);
  }
  for (const item of incoming) {
    const seen = byMint.get(item.mint);
    if (!seen) {
      byMint.set(item.mint, item);
      continue;
    }
    const newer = item.checkedAt >= seen.checkedAt ? item : seen;
    byMint.set(item.mint, {
      ...newer,
      firstSeenAt: item.firstSeenAt < seen.firstSeenAt ? item.firstSeenAt : seen.firstSeenAt,
      checks: seen.checks + item.checks,
    });
  }
  return [...byMint.values()].sort((a, b) => (a.checkedAt < b.checkedAt ? 1 : a.checkedAt > b.checkedAt ? -1 : 0)).slice(0, cap);
}

/**
 * Parses stored items one by one: a record that fails the schema is dropped, never shown. Reasons are put in
 * display order on the way out, so records stored before impersonation led the list read the same as new ones.
 */
export function parseStoredFeed(raw: unknown): FeedItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const parsed = FeedItemSchema.safeParse(entry);
    if (!parsed.success) return [];
    const item = parsed.data;
    return [item.impersonation ? { ...item, reasons: prioritizeReasons(item.reasons) } : item];
  });
}
