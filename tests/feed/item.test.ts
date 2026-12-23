import { describe, expect, it } from "vitest";
import { FEED_CAP, FeedItemSchema, feedItemFromCheck, mergeFeed, parseStoredFeed, type FeedItem } from "@/lib/feed/item";
import type { TokenCheck } from "@/lib/score/check";
import type { Signal } from "@/lib/score/types";
import { AUTHORITY, MINT, cleanMint, healthyMarket } from "../score/factories";

const OTHER = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function check(overrides: Partial<TokenCheck> = {}, token: { name: string; symbol: string } | null = { name: "Good Coin", symbol: "GOOD" }): TokenCheck {
  return {
    mint: MINT,
    verdict: "looks_ok",
    signals: [],
    data: { market: healthyMarket({ token }), mint: cleanMint(), holders: null, errors: {} },
    checkedAt: "2026-12-13T10:00:00.000Z",
    ...overrides,
  };
}

const sig = (id: Signal["id"], severity: Signal["severity"], label = id): Signal => ({ id, severity, label, detail: "d" });

function item(mint: string, checkedAt: string, overrides: Partial<FeedItem> = {}): FeedItem {
  return {
    mint,
    name: "N",
    symbol: "S",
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
    firstSeenAt: checkedAt,
    checkedAt,
    ...overrides,
  };
}

describe("feedItemFromCheck", () => {
  it("keeps only the mint, cleaned token text, verdict, top reasons and times", () => {
    const result = feedItemFromCheck(
      check({
        verdict: "high_risk",
        signals: [
          sig("holder_concentration", "info"),
          sig("low_liquidity", "warn"),
          sig("mint_authority_active", "critical"),
          sig("freeze_authority_active", "critical"),
          sig("new_pool", "warn"),
        ],
      }),
      "scout",
    );
    expect(result).not.toBeNull();
    expect(FeedItemSchema.parse(result)).toEqual(result);
    expect(Object.keys(result!).sort()).toEqual(
      ["checkedAt", "checks", "critical", "firstSeenAt", "impersonation", "mint", "name", "nameHidden", "newPool", "poolCreatedAt", "reasons", "source", "symbol", "verdict", "verified", "warnings"].sort(),
    );
    expect(result!.reasons.map((r) => r.severity)).toEqual(["critical", "critical", "warn"]);
    expect(result).toMatchObject({ critical: 2, warnings: 2, newPool: true, source: "scout", name: "Good Coin", symbol: "GOOD" });
  });

  it("never records an address that is not a mint, or a visitor's check of an unlisted token", () => {
    expect(feedItemFromCheck(check({ data: { ...check().data, mint: { status: "not_a_mint", owner: AUTHORITY } } }), "check")).toBeNull();
    expect(feedItemFromCheck(check({ data: { ...check().data, mint: { status: "not_found" } } }), "scout")).toBeNull();
    const unlisted = check({ data: { ...check().data, market: { status: "not_listed" } } });
    expect(feedItemFromCheck(unlisted, "check")).toBeNull();
    expect(feedItemFromCheck(unlisted, "scout")).toMatchObject({ name: null, symbol: null });
  });

  it("stores hostile names as plain, short text: no controls, no bidi tricks, nothing longer than a card line", () => {
    const evil = feedItemFromCheck(check({}, { name: "<img src=x onerror=alert(1)>‮​gnp.exe" + "A".repeat(80), symbol: "<b>X</b>\n" }), "check")!;
    expect(evil.name).not.toMatch(/[‮​\n]/);
    expect([...evil.name!].length).toBeLessThanOrEqual(40);
    // Markup stays inert text: it is escaped where it is rendered (React text nodes), never parsed as HTML.
    expect(evil.name!.startsWith("<img src=x onerror=alert(1)>")).toBe(true);
    expect(evil.symbol).toBe("<b>X</b>");
  });

  it.each(["Claim at https://scam.example", "visit www.free-sol.xyz", "JOIN t.me/scamgroup", "airdrop @scam_admin", "PEPE pepe-claim.com"])(
    "withholds a name carrying a link or handle: %s",
    (name) => {
      const result = feedItemFromCheck(check({}, { name, symbol: "X" }), "check")!;
      expect(result).toMatchObject({ name: null, symbol: null, nameHidden: true });
      expect(JSON.stringify(result)).not.toContain(name);
    },
  );

  it("flags impersonation and copycat names", () => {
    expect(feedItemFromCheck(check({ signals: [sig("impersonation", "warn")] }), "check")!.impersonation).toBe(true);
    expect(feedItemFromCheck(check({ signals: [sig("copycat_name", "warn")] }), "check")!.impersonation).toBe(true);
    expect(feedItemFromCheck(check(), "check")!.impersonation).toBe(false);
  });

  it("falls back to info reasons when nothing serious fired", () => {
    const result = feedItemFromCheck(check({ verdict: "unknown", signals: [sig("holders_unavailable", "info")] }), "check")!;
    expect(result.reasons).toEqual([{ severity: "info", label: "holders_unavailable" }]);
  });
});

describe("feedItemFromCheck pool age and verified list", () => {
  const created = "2026-12-13T02:00:00.000Z";

  it("keeps the first pool's creation time only when every pool was seen", () => {
    const all = check({ data: { market: healthyMarket({ oldestPoolCreatedAt: created, allPoolsSeen: true }), mint: cleanMint(), holders: null, errors: {} } });
    expect(feedItemFromCheck(all, "check")?.poolCreatedAt).toBe(created);
    const partial = check({ data: { market: healthyMarket({ oldestPoolCreatedAt: created, allPoolsSeen: false }), mint: cleanMint(), holders: null, errors: {} } });
    expect(feedItemFromCheck(partial, "check")?.poolCreatedAt).toBeNull();
  });

  it("marks tokens on the verified lists by mint address", () => {
    const ray = "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R";
    expect(feedItemFromCheck(check({ mint: ray, data: { market: healthyMarket(), mint: cleanMint({ mint: ray }), holders: null, errors: {} } }), "check")?.verified).toBe(true);
    expect(feedItemFromCheck(check(), "check")?.verified).toBe(false);
  });

  it("reads records stored before these fields existed", () => {
    const old: Record<string, unknown> = { ...item(MINT, "2026-12-13T10:00:00.000Z") };
    delete old.poolCreatedAt;
    delete old.verified;
    expect(parseStoredFeed([old])[0]).toMatchObject({ poolCreatedAt: null, verified: false });
  });
});

describe("mergeFeed", () => {
  it("keeps one item per mint: newest record wins, first sighting and count carried over", () => {
    const merged = mergeFeed(
      [item(MINT, "2026-12-13T09:00:00.000Z", { verdict: "caution", checks: 2 })],
      [item(MINT, "2026-12-13T10:00:00.000Z", { verdict: "high_risk", source: "scout" })],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      verdict: "high_risk",
      source: "scout",
      checks: 3,
      firstSeenAt: "2026-12-13T09:00:00.000Z",
      checkedAt: "2026-12-13T10:00:00.000Z",
    });
  });

  it("an older record never overwrites a newer one", () => {
    const merged = mergeFeed([item(MINT, "2026-12-13T10:00:00.000Z", { verdict: "high_risk" })], [item(MINT, "2026-12-13T08:00:00.000Z")]);
    expect(merged[0]).toMatchObject({ verdict: "high_risk", firstSeenAt: "2026-12-13T08:00:00.000Z", checks: 2 });
  });

  it("orders newest first and caps the list", () => {
    const many = Array.from({ length: FEED_CAP + 25 }, (_, i) =>
      item(`${String(i).padStart(4, "0")}${MINT.slice(4)}`, new Date(Date.UTC(2026, 11, 13, 0, 0, i)).toISOString()),
    );
    const merged = mergeFeed([], many);
    expect(merged).toHaveLength(FEED_CAP);
    expect(merged[0]!.checkedAt > merged[1]!.checkedAt).toBe(true);
    expect(merged.some((m) => m.mint.startsWith("0000"))).toBe(false); // the oldest fell off
    expect(mergeFeed([], [item(OTHER, "2026-12-13T10:00:00.000Z")], 0)).toEqual([]);
  });
});

describe("parseStoredFeed", () => {
  it("drops records that fail the schema instead of showing them", () => {
    const good = item(MINT, "2026-12-13T10:00:00.000Z");
    expect(parseStoredFeed([good, { ...good, mint: "x" }, { ...good, name: "y".repeat(500) }, { ...good, ip: "1.2.3.4" }, null])).toEqual([
      good,
      good, // unknown keys are stripped by the schema, never kept
    ]);
    expect(parseStoredFeed("not an array")).toEqual([]);
  });
});
