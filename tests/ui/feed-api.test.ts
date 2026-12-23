import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearFeedCache, fetchFeed, feedUrl } from "@/lib/ui/feed-api";
import { jsonResponse } from "../helpers";

const MINT = "So11111111111111111111111111111111111111112";

function body(overrides: Record<string, unknown> = {}) {
  return {
    items: [
      {
        mint: MINT,
        name: "Wrapped SOL",
        symbol: "SOL",
        nameHidden: false,
        verdict: "looks_ok",
        reasons: [],
        impersonation: false,
        newPool: false,
        source: "check",
        checks: 2,
        firstSeenAt: "2026-12-13T10:00:00.000Z",
        checkedAt: "2026-12-13T11:00:00.000Z",
      },
    ],
    page: 0,
    nextPage: null,
    total: 1,
    stats: { scanned: 1, flagged: 0, impersonation: 0, ok: 1 },
    hallOfShame: [],
    updatedAt: "2026-12-13T12:00:00.000Z",
    attribution: "Data by CoinGecko API",
    ...overrides,
  };
}

beforeEach(() => clearFeedCache());

describe("feedUrl", () => {
  it("only sends what differs from the defaults, so the first page has one cacheable URL", () => {
    expect(feedUrl({ filter: "latest", source: "all", page: 0 })).toBe("/api/feed");
    expect(feedUrl({ filter: "flagged", source: "scout", page: 2 })).toBe("/api/feed?filter=flagged&source=scout&page=2");
  });
});

describe("fetchFeed", () => {
  const req = { filter: "latest", source: "all", page: 0 } as const;

  it("parses a valid response", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(body()));
    const outcome = await fetchFeed(req, { fetchImpl: fetchImpl as typeof fetch });
    expect(outcome).toMatchObject({ kind: "ok", result: { total: 1 } });
  });

  it("shares one request between the feed and the side panel", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(body()));
    await Promise.all([fetchFeed(req, { fetchImpl: fetchImpl as typeof fetch }), fetchFeed(req, { fetchImpl: fetchImpl as typeof fetch })]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await fetchFeed(req, { fetchImpl: fetchImpl as typeof fetch, fresh: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["an invalid mint", { items: [{ ...body().items[0], mint: "<script>" }] }],
    ["an overlong name", { items: [{ ...body().items[0], name: "x".repeat(41) }] }],
    ["an unknown verdict", { items: [{ ...body().items[0], verdict: "safe" }] }],
    ["a missing field", { stats: undefined }],
  ])("rejects a response with %s instead of rendering it", async (_case, overrides) => {
    const outcome = await fetchFeed(req, { fetchImpl: (async () => jsonResponse(body(overrides))) as typeof fetch });
    expect(outcome).toEqual({ kind: "error" });
  });

  it("reports rate limits and network errors without throwing", async () => {
    const limited = await fetchFeed(req, {
      fetchImpl: (async () => jsonResponse({ error: "x" }, 429, { "Retry-After": "12" })) as typeof fetch,
      fresh: true,
    });
    expect(limited).toEqual({ kind: "rate_limited", retryAfterSeconds: 12 });
    const failed = await fetchFeed(req, {
      fetchImpl: (async () => {
        throw new TypeError("offline");
      }) as typeof fetch,
      fresh: true,
    });
    expect(failed).toEqual({ kind: "error" });
  });
});
