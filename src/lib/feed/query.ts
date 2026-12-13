// Read side of the feed: tabs, pages, the day's counters and the hall of shame. Pure functions over stored items.
import type { FeedItem, FeedSource } from "./item";

export const FEED_FILTERS = ["latest", "flagged", "ok", "impersonation"] as const;
export type FeedFilter = (typeof FEED_FILTERS)[number];
export const FEED_SOURCES = ["all", "scout", "check"] as const;
export type FeedSourceFilter = (typeof FEED_SOURCES)[number];

export const FEED_PAGE_SIZE = 10;
/** The window behind "Today": the last 24 hours, so the counters never reset to zero at midnight UTC. */
export const TODAY_MS = 24 * 60 * 60 * 1000;
export const HALL_OF_SHAME_SIZE = 5;
/** A token recorded at least this many times is marked HOT. */
export const HOT_CHECKS = 3;
/** A token first seen less than this long ago is marked NEW. */
export const NEW_MS = 6 * 60 * 60 * 1000;

export function matchesFilter(item: FeedItem, filter: FeedFilter): boolean {
  switch (filter) {
    case "latest":
      return true;
    case "flagged":
      return item.verdict === "high_risk" || item.verdict === "caution";
    case "ok":
      return item.verdict === "looks_ok";
    case "impersonation":
      return item.impersonation;
  }
}

function matchesSource(item: FeedItem, source: FeedSourceFilter): boolean {
  return source === "all" || item.source === (source satisfies FeedSource);
}

export type FeedPage = { items: FeedItem[]; page: number; nextPage: number | null; total: number };

export function feedPage(
  items: readonly FeedItem[],
  { filter, source, page }: { filter: FeedFilter; source: FeedSourceFilter; page: number },
  pageSize = FEED_PAGE_SIZE,
): FeedPage {
  const matching = items.filter((i) => matchesFilter(i, filter) && matchesSource(i, source));
  const start = page * pageSize;
  return {
    items: matching.slice(start, start + pageSize),
    page,
    nextPage: start + pageSize < matching.length ? page + 1 : null,
    total: matching.length,
  };
}

const recent = (items: readonly FeedItem[], now: number) =>
  items.filter((i) => now - Date.parse(i.checkedAt) <= TODAY_MS && Date.parse(i.checkedAt) <= now + 60_000);

export type FeedStats = { scanned: number; flagged: number; impersonation: number; ok: number };

export function feedStats(items: readonly FeedItem[], now: number): FeedStats {
  const today = recent(items, now);
  return {
    scanned: today.length,
    flagged: today.filter((i) => matchesFilter(i, "flagged")).length,
    impersonation: today.filter((i) => i.impersonation).length,
    ok: today.filter((i) => i.verdict === "looks_ok").length,
  };
}

export type ShameEntry = Pick<FeedItem, "mint" | "name" | "symbol" | "nameHidden" | "impersonation"> & {
  mainFlag: string;
  critical: number;
};

/** Today's high-risk tokens, most critical signals first, then the most recent: the top five. */
export function hallOfShame(items: readonly FeedItem[], now: number): ShameEntry[] {
  return recent(items, now)
    .filter((i) => i.verdict === "high_risk")
    .sort((a, b) => b.critical - a.critical || b.warnings - a.warnings || (a.checkedAt < b.checkedAt ? 1 : -1))
    .slice(0, HALL_OF_SHAME_SIZE)
    .map((i) => ({
      mint: i.mint,
      name: i.name,
      symbol: i.symbol,
      nameHidden: i.nameHidden,
      impersonation: i.impersonation,
      mainFlag: i.reasons[0]?.label ?? "High risk",
      critical: i.critical,
    }));
}

export type FeedBadge = "new" | "hot" | "impersonation";

/** Small labels on a card. Derived from stored counts and times only. */
export function feedBadges(item: Pick<FeedItem, "firstSeenAt" | "checks" | "impersonation" | "newPool">, now: number): FeedBadge[] {
  const badges: FeedBadge[] = [];
  if (item.newPool || now - Date.parse(item.firstSeenAt) < NEW_MS) badges.push("new");
  if (item.checks >= HOT_CHECKS) badges.push("hot");
  if (item.impersonation) badges.push("impersonation");
  return badges;
}
