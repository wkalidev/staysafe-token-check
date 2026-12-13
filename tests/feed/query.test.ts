import { describe, expect, it } from "vitest";
import type { FeedItem } from "@/lib/feed/item";
import { FEED_PAGE_SIZE, HOT_CHECKS, feedBadges, feedPage, feedStats, hallOfShame } from "@/lib/feed/query";

const NOW = Date.parse("2026-12-13T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

let n = 0;
function item(overrides: Partial<FeedItem> = {}): FeedItem {
  n++;
  return {
    mint: `${String(n).padStart(4, "1")}${"So11111111111111111111111111111111111111112".slice(4)}`,
    name: `Token ${n}`,
    symbol: `T${n}`,
    nameHidden: false,
    verdict: "looks_ok",
    reasons: [],
    critical: 0,
    warnings: 0,
    impersonation: false,
    newPool: false,
    poolCreatedAt: null,
    verified: false,
    source: "check",
    checks: 1,
    firstSeenAt: hoursAgo(30),
    checkedAt: hoursAgo(1),
    ...overrides,
  };
}

describe("feedPage", () => {
  const items = [
    item({ verdict: "high_risk", source: "scout" }),
    item({ verdict: "caution", impersonation: true }),
    item({ verdict: "looks_ok" }),
    item({ verdict: "unknown", source: "scout" }),
  ];

  it("filters by tab and by source", () => {
    const verdicts = (filter: Parameters<typeof feedPage>[1]["filter"], source: "all" | "scout" | "check" = "all") =>
      feedPage(items, { filter, source, page: 0 }).items.map((i) => i.verdict);
    expect(verdicts("latest")).toEqual(["high_risk", "caution", "looks_ok", "unknown"]);
    expect(verdicts("flagged")).toEqual(["high_risk", "caution"]);
    expect(verdicts("ok")).toEqual(["looks_ok"]);
    expect(verdicts("impersonation")).toEqual(["caution"]);
    expect(verdicts("latest", "scout")).toEqual(["high_risk", "unknown"]);
  });

  it("pages through the list and says when there is no more", () => {
    const many = Array.from({ length: FEED_PAGE_SIZE + 3 }, () => item());
    const first = feedPage(many, { filter: "latest", source: "all", page: 0 });
    expect(first).toMatchObject({ page: 0, nextPage: 1, total: FEED_PAGE_SIZE + 3 });
    expect(first.items).toHaveLength(FEED_PAGE_SIZE);
    const second = feedPage(many, { filter: "latest", source: "all", page: 1 });
    expect(second.items).toHaveLength(3);
    expect(second.nextPage).toBeNull();
    expect(feedPage([], { filter: "flagged", source: "all", page: 0 })).toEqual({ items: [], page: 0, nextPage: null, total: 0 });
  });
});

describe("feedStats and hallOfShame", () => {
  it("counts the last 24 hours only", () => {
    const stats = feedStats(
      [
        item({ verdict: "high_risk" }),
        item({ verdict: "caution", impersonation: true }),
        item({ verdict: "looks_ok" }),
        item({ verdict: "high_risk", checkedAt: hoursAgo(30) }), // yesterday: not counted
      ],
      NOW,
    );
    expect(stats).toEqual({ scanned: 3, flagged: 2, impersonation: 1, ok: 1 });
    expect(feedStats([], NOW)).toEqual({ scanned: 0, flagged: 0, impersonation: 0, ok: 0 });
  });

  it("lists only the riskiest new tokens: flagged, first pool under a week old, never verified, top five", () => {
    const fresh = hoursAgo(30);
    const worst = item({
      verdict: "high_risk",
      critical: 3,
      poolCreatedAt: fresh,
      reasons: [{ severity: "critical", label: "Mint authority is active" }],
    });
    const caution = item({ verdict: "caution", warnings: 3, poolCreatedAt: fresh });
    const list = [
      item({ verdict: "high_risk", critical: 1, poolCreatedAt: fresh }),
      worst,
      caution,
      item({ verdict: "high_risk", critical: 5, poolCreatedAt: fresh, checkedAt: hoursAgo(40) }), // not today
      item({ verdict: "high_risk", critical: 9, poolCreatedAt: hoursAgo(8 * 24) }), // pool over a week old
      item({ verdict: "high_risk", critical: 9, poolCreatedAt: null }), // pool age unknown
      item({ verdict: "high_risk", critical: 9, poolCreatedAt: fresh, verified: true }), // on the verified list
      item({ verdict: "looks_ok", poolCreatedAt: fresh }),
      ...Array.from({ length: 2 }, () => item({ verdict: "high_risk", critical: 1, poolCreatedAt: fresh })),
    ];
    const shame = hallOfShame(list, NOW);
    expect(shame).toHaveLength(5);
    expect(shame[0]).toMatchObject({ mint: worst.mint, mainFlag: "Mint authority is active", critical: 3 });
    expect(shame.at(-1)?.mint).toBe(caution.mint); // high risk ranks before caution
    expect(shame.every((s) => s.critical < 9)).toBe(true);
  });

  it("never lists a well-known token, however risky its signals", () => {
    expect(hallOfShame([item({ verdict: "high_risk", critical: 2, poolCreatedAt: null, firstSeenAt: hoursAgo(1) })], NOW)).toEqual([]);
  });
});

describe("feedBadges", () => {
  it("marks new, hot and impersonation from stored facts only", () => {
    expect(feedBadges(item({ poolCreatedAt: hoursAgo(23) }), NOW)).toEqual(["new"]);
    // NEW is about the pool, never about when we first saw the token: a well-known token checked for the first
    // time (Bonk) is not new, and neither is a pool older than a day or one of unknown age.
    expect(feedBadges(item({ firstSeenAt: hoursAgo(1), poolCreatedAt: null }), NOW)).toEqual([]);
    expect(feedBadges(item({ newPool: true, poolCreatedAt: hoursAgo(25) }), NOW)).toEqual([]);
    expect(feedBadges({ checks: 1, impersonation: false }, NOW)).toEqual([]);
    expect(feedBadges(item({ checks: HOT_CHECKS, impersonation: true }), NOW)).toEqual(["hot", "impersonation"]);
    expect(feedBadges(item(), NOW)).toEqual([]);
  });
});
