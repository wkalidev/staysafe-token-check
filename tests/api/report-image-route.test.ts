import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/report-image/route";
import { globalRateLimiter } from "@/lib/api/check";
import { FEED_RATE_LIMIT, feedRateLimiter } from "@/lib/api/feed";
import type { FeedItem } from "@/lib/feed/item";
import { FALLBACK_IMAGE_CACHE, REPORT_IMAGE_CACHE, reportCard } from "@/lib/ui/report-card";

const store = vi.hoisted(() => ({ items: [] as FeedItem[], fail: false }));
vi.mock("@/lib/feed/store", () => ({
  getFeedRecorder: () => ({
    read: async () => {
      if (store.fail) throw new Error("store down");
      return store.items;
    },
    record: async () => {},
  }),
}));

// The renderers are next/og; here they only report what they were asked to draw.
const drawn = vi.hoisted(() => ({ report: vi.fn(), social: vi.fn() }));
vi.mock("@/app/_components/report-image", () => ({
  reportImage: (card: unknown, headers: Record<string, string>) => {
    drawn.report(card);
    return new Response("report", { headers: { "Content-Type": "image/png", ...headers } });
  },
}));
vi.mock("@/app/_components/social-card", () => ({
  socialCard: (headers: Record<string, string>) => {
    drawn.social();
    return new Response("generic", { headers: { "Content-Type": "image/png", ...headers } });
  },
}));

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function request(query = `?mint=${MINT}`, ip = "203.0.113.9"): NextRequest {
  return new NextRequest(`https://staysafe.test/api/report-image${query}`, { headers: { "x-forwarded-for": ip } });
}

function item(overrides: Partial<FeedItem> = {}): FeedItem {
  const now = new Date().toISOString();
  return {
    mint: MINT,
    name: "<script>alert(1)</script>",
    symbol: "BONK",
    nameHidden: false,
    verdict: "high_risk",
    reasons: [{ severity: "critical", label: "Mint authority is active" }],
    critical: 1,
    warnings: 0,
    impersonation: false,
    newPool: false,
    poolCreatedAt: null,
    verified: false,
    source: "check",
    checks: 1,
    firstSeenAt: now,
    checkedAt: now,
    ...overrides,
  };
}

let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  feedRateLimiter.reset();
  globalRateLimiter.reset();
  store.items = [];
  store.fail = false;
  drawn.report.mockClear();
  drawn.social.mockClear();
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(() => {
  // Never a check, never CoinGecko or the RPC: one store read, which the mock above serves.
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

describe("GET /api/report-image", () => {
  it("draws the watch report for a token in the feed, cached by the CDN", async () => {
    store.items = [item()];
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(REPORT_IMAGE_CACHE);
    expect(drawn.report).toHaveBeenCalledWith(reportCard(item({ checkedAt: store.items[0]!.checkedAt })));
    // The name reaches the renderer as plain text, to be drawn as a text node.
    expect(drawn.report.mock.calls[0]![0]).toMatchObject({ name: "<script>alert(1)</script>" });
  });

  it("falls back to the generic card for a token not in the feed, briefly cached", async () => {
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(FALLBACK_IMAGE_CACHE);
    expect(drawn.social).toHaveBeenCalledOnce();
    expect(drawn.report).not.toHaveBeenCalled();
  });

  it("falls back to the generic card when the store is down", async () => {
    store.fail = true;
    const res = await GET(request());
    expect(res.headers.get("Cache-Control")).toBe(FALLBACK_IMAGE_CACHE);
    expect(drawn.social).toHaveBeenCalledOnce();
  });

  it("rejects a missing, malformed or repeated mint without reading anything", async () => {
    for (const query of ["", "?mint=not-a-mint", `?mint=${MINT}&mint=${MINT}`, "?mint=0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl"]) {
      const res = await GET(request(query));
      expect(res.status).toBe(400);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
    expect(drawn.report).not.toHaveBeenCalled();
    expect(drawn.social).not.toHaveBeenCalled();
  });

  it("is rate limited per IP like the feed", async () => {
    for (let i = 0; i < FEED_RATE_LIMIT.limit; i++) expect((await GET(request())).status).toBe(200);
    const res = await GET(request());
    expect(res.status).toBe(429);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("allows GET only", async () => {
    const res = await POST();
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("GET");
  });
});
