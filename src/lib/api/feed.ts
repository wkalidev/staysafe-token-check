import "server-only";
import { z } from "zod";
import type { FeedItem } from "@/lib/feed/item";
import { FEED_FILTERS, FEED_SOURCES, feedPage, feedStats, hallOfShame } from "@/lib/feed/query";
import { createRateLimiter } from "@/lib/rate-limit";
import { ATTRIBUTION, NO_STORE, clientIp, globalRateLimiter } from "./check";

/** Feed reads are cheap (CDN-cached, no CoinGecko or RPC call), so their own per-IP budget is larger than checks'. */
export const FEED_RATE_LIMIT = { limit: 60, windowMs: 60_000 } as const;
export const feedRateLimiter = createRateLimiter(FEED_RATE_LIMIT);

/** The CDN keeps each feed page for a minute: the store is read at most once a minute per URL. */
export const FEED_CACHE_HEADERS = { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=60" } as const;

/** Last page offered: FEED_CAP items at FEED_PAGE_SIZE a page. */
export const FEED_MAX_PAGE = 19;

export function feedRateLimitResponse(headers: Headers): Response | null {
  const perIp = feedRateLimiter.check(clientIp(headers));
  const limited = perIp.ok ? globalRateLimiter.check("all") : perIp;
  if (limited.ok) return null;
  return Response.json(
    { error: "Too many requests. Try again shortly." },
    { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds), ...NO_STORE } },
  );
}

const one = <T extends z.ZodType<unknown, string | undefined>>(schema: T) =>
  z
    .array(z.string())
    .max(1)
    .transform((v) => v[0])
    .pipe(schema);

const FeedQuerySchema = z.object({
  filter: one(z.enum(FEED_FILTERS).default("latest")),
  source: one(z.enum(FEED_SOURCES).default("all")),
  page: one(
    z
      .string()
      .regex(/^\d{1,2}$/)
      .transform(Number)
      .pipe(z.number().int().min(0).max(FEED_MAX_PAGE))
      .default(0),
  ),
});

export type FeedQuery = z.infer<typeof FeedQuerySchema>;

/** Parsed query, or null for anything unexpected (unknown tab, page out of range, repeated parameter). */
export function parseFeedQuery(params: URLSearchParams): FeedQuery | null {
  const parsed = FeedQuerySchema.safeParse({
    filter: params.getAll("filter"),
    source: params.getAll("source"),
    page: params.getAll("page"),
  });
  return parsed.success ? parsed.data : null;
}

const publicItem = (i: FeedItem) => ({
  mint: i.mint,
  name: i.name,
  symbol: i.symbol,
  nameHidden: i.nameHidden,
  verdict: i.verdict,
  reasons: i.reasons.map((r) => ({ severity: r.severity, label: r.label })),
  impersonation: i.impersonation,
  newPool: i.newPool,
  poolCreatedAt: i.poolCreatedAt,
  verified: i.verified,
  source: i.source,
  checks: i.checks,
  firstSeenAt: i.firstSeenAt,
  checkedAt: i.checkedAt,
});

/** Allowlist of what /api/feed returns: our own verdicts about mints, nothing about the people who checked them. */
export function toFeedResponse(items: readonly FeedItem[], query: FeedQuery, now: number) {
  const page = feedPage(items, query);
  return {
    items: page.items.map(publicItem),
    page: page.page,
    nextPage: page.nextPage,
    total: page.total,
    stats: feedStats(items, now),
    hallOfShame: hallOfShame(items, now),
    updatedAt: new Date(now).toISOString(),
    attribution: ATTRIBUTION,
  };
}

export type FeedResponse = ReturnType<typeof toFeedResponse>;
