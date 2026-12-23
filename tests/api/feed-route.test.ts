import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, POST } from "@/app/api/feed/route";
import { globalRateLimiter } from "@/lib/api/check";
import { FEED_RATE_LIMIT, feedRateLimiter } from "@/lib/api/feed";
import type { FeedItem } from "@/lib/feed/item";

const store = vi.hoisted(() => ({ items: [] as FeedItem[] }));
vi.mock("@/lib/feed/store", () => ({ getFeedRecorder: () => ({ read: async () => store.items, record: async () => {} }) }));

const MINT = "So11111111111111111111111111111111111111112";

function request(query = "", ip = "203.0.113.7", method = "GET"): NextRequest {
  return new NextRequest(`https://staysafe.test/api/feed${query}`, { method, headers: { "x-forwarded-for": ip } });
}

function item(overrides: Partial<FeedItem> = {}): FeedItem {
  const now = new Date().toISOString();
  return {
    mint: MINT,
    name: "Scam <b>Coin</b>",
    symbol: "SCAM",
    nameHidden: false,
    verdict: "high_risk",
    reasons: [{ severity: "critical", label: "Mint authority is active" }],
    critical: 1,
    warnings: 0,
    impersonation: true,
    newPool: true,
    poolCreatedAt: now,
    verified: false,
    source: "scout",
    checks: 4,
    firstSeenAt: now,
    checkedAt: now,
    ...overrides,
  };
}

beforeEach(() => {
  feedRateLimiter.reset();
  globalRateLimiter.reset();
  store.items = [];
});

describe("GET /api/feed", () => {
  it("handles an empty store: empty page, zero counters, cached by the CDN", async () => {
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=60");
    expect(await res.json()).toMatchObject({
      items: [],
      nextPage: null,
      total: 0,
      stats: { scanned: 0, flagged: 0, impersonation: 0, ok: 0 },
      hallOfShame: [],
      attribution: "Data by CoinGecko API",
    });
  });

  it("returns stored verdicts as JSON data, with no personal data and no internal counters", async () => {
    store.items = [item()];
    const body = await (await GET(request("?filter=flagged"))).json();
    expect(body.items).toHaveLength(1);
    expect(Object.keys(body.items[0]).sort()).toEqual(
      ["checkedAt", "checks", "firstSeenAt", "impersonation", "mint", "name", "nameHidden", "newPool", "poolCreatedAt", "reasons", "source", "symbol", "verdict", "verified"].sort(),
    );
    // Token text is data for the client to render as text; the API never turns it into markup.
    expect(body.items[0].name).toBe("Scam <b>Coin</b>");
    expect(JSON.stringify(body)).not.toMatch(/203\.0\.113\.7|"ip"|userAgent|wallet/i);
    expect(body.hallOfShame[0]).toMatchObject({ mint: MINT, mainFlag: "Mint authority is active" });
  });

  it.each(["?filter=evil", "?page=-1", "?page=99", "?page=abc", "?source=bot", "?filter=latest&filter=flagged"])(
    "rejects an unexpected query (%s) with 400, never cached",
    async (query) => {
      const res = await GET(request(query));
      expect(res.status).toBe(400);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    },
  );

  it("is rate limited per IP, with Retry-After and no caching", async () => {
    for (let i = 0; i < FEED_RATE_LIMIT.limit; i++) expect((await GET(request())).status).toBe(200);
    const limited = await GET(request());
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(limited.headers.get("Cache-Control")).toBe("no-store");
    expect((await GET(request("", "198.51.100.1"))).status).toBe(200);
  });

  it("is read only", async () => {
    expect((await POST()).status).toBe(405);
    expect((await DELETE()).status).toBe(405);
  });
});
