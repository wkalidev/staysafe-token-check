// Browser-side client for our own /api/feed. Validates the response before anything is rendered.
import { z } from "zod/mini";
import { parseMintAddress } from "@/lib/address";
import type { FeedFilter, FeedSourceFilter } from "@/lib/feed/query";

z.config({ jitless: true });

const VerdictSchema = z.enum(["high_risk", "caution", "looks_ok", "unknown"]);
const short = (max: number) => z.string().check(z.maxLength(max));
const mint = z.string().check(z.refine((m) => parseMintAddress(m) === m, "invalid mint"));
const count = z.number().check(z.int(), z.nonnegative());

const FeedItemSchema = z.object({
  mint,
  name: z.nullable(short(40)),
  symbol: z.nullable(short(12)),
  nameHidden: z.boolean(),
  verdict: VerdictSchema,
  reasons: z.array(z.object({ severity: z.enum(["critical", "warn", "info"]), label: short(90) })).check(z.maxLength(3)),
  impersonation: z.boolean(),
  newPool: z.boolean(),
  // Optional for one deploy: a response cached before these fields existed still renders.
  poolCreatedAt: z.optional(z.nullable(z.string().check(z.maxLength(40)))),
  verified: z.optional(z.boolean()),
  source: z.enum(["scout", "check"]),
  checks: count,
  firstSeenAt: z.string(),
  checkedAt: z.string(),
});

const FeedResponseSchema = z.object({
  items: z.array(FeedItemSchema).check(z.maxLength(50)),
  page: count,
  nextPage: z.nullable(count),
  total: count,
  stats: z.object({ scanned: count, flagged: count, impersonation: count, ok: count }),
  hallOfShame: z
    .array(
      z.object({
        mint,
        name: z.nullable(short(40)),
        symbol: z.nullable(short(12)),
        nameHidden: z.boolean(),
        impersonation: z.boolean(),
        mainFlag: short(90),
        critical: count,
      }),
    )
    .check(z.maxLength(5)),
  updatedAt: z.string(),
  attribution: z.string(),
});

export type FeedResult = z.infer<typeof FeedResponseSchema>;
export type FeedCard = FeedResult["items"][number];
export type ShameCard = FeedResult["hallOfShame"][number];

export type FeedOutcome =
  | { kind: "ok"; result: FeedResult }
  | { kind: "rate_limited"; retryAfterSeconds: number | null }
  | { kind: "error" };

export type FeedRequest = { filter: FeedFilter; source: FeedSourceFilter; page: number };

export function feedUrl({ filter, source, page }: FeedRequest): string {
  const params = new URLSearchParams();
  if (filter !== "latest") params.set("filter", filter);
  if (source !== "all") params.set("source", source);
  if (page > 0) params.set("page", String(page));
  const query = params.toString();
  return query ? `/api/feed?${query}` : "/api/feed";
}

// The feed and the side panel ask for the same first page on load: one request serves both.
const RECENT_MS = 10_000;
const recent = new Map<string, { at: number; outcome: Promise<FeedOutcome> }>();

async function load(url: string, fetchImpl: typeof fetch): Promise<FeedOutcome> {
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { Accept: "application/json" } });
  } catch {
    return { kind: "error" };
  }
  if (res.status === 429) {
    const retry = Number(res.headers.get("Retry-After"));
    return { kind: "rate_limited", retryAfterSeconds: Number.isFinite(retry) && retry > 0 ? retry : null };
  }
  if (!res.ok) return { kind: "error" };
  const parsed = FeedResponseSchema.safeParse(await res.json().catch(() => null));
  return parsed.success ? { kind: "ok", result: parsed.data } : { kind: "error" };
}

/** Never throws. `fresh` skips the short shared cache (auto-refresh, retry). */
export function fetchFeed(request: FeedRequest, { fresh = false, fetchImpl = fetch }: { fresh?: boolean; fetchImpl?: typeof fetch } = {}) {
  const url = feedUrl(request);
  const now = Date.now();
  const hit = recent.get(url);
  if (!fresh && hit && now - hit.at < RECENT_MS) return hit.outcome;
  const outcome = load(url, fetchImpl);
  recent.set(url, { at: now, outcome });
  return outcome;
}

/** Tests only. */
export function clearFeedCache(): void {
  recent.clear();
}
