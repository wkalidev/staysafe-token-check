import { describe, expect, it } from "vitest";
import type { FeedItem } from "@/lib/feed/item";
import { REPORT_TONE, imageSafeText, reportCard, reportImageUrl } from "@/lib/ui/report-card";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function item(overrides: Partial<FeedItem> = {}): FeedItem {
  return {
    mint: MINT,
    name: "Bonk",
    symbol: "BONK",
    nameHidden: false,
    verdict: "caution",
    reasons: [
      { severity: "warn", label: "Top 10 token accounts hold 61% of supply" },
      { severity: "info", label: "Freeze authority disabled" },
    ],
    critical: 0,
    warnings: 1,
    impersonation: false,
    newPool: false,
    poolCreatedAt: null,
    verified: false,
    source: "check",
    checks: 1,
    firstSeenAt: "2026-12-13T10:00:00.000Z",
    checkedAt: "2026-12-13T14:02:00.000Z",
    ...overrides,
  };
}

describe("reportImageUrl", () => {
  it("points at the image route with the mint", () => {
    expect(reportImageUrl(MINT)).toBe(`/api/report-image?mint=${MINT}`);
  });
});

describe("imageSafeText", () => {
  it("keeps Latin text and caps the length", () => {
    expect(imageSafeText("Café  Token", 40)).toBe("Café Token");
    expect(imageSafeText("abcdefghij", 6)).toBe("abcde…");
  });
  it("drops scripts and emoji the image font lacks, so the renderer never fetches anything", () => {
    expect(imageSafeText("黄羊", 20)).toBe("");
    expect(imageSafeText("Moon 🚀 Dog", 20)).toBe("Moon Dog");
    expect(imageSafeText("a​b‮c", 20)).toBe("abc");
  });
  it("leaves markup as inert text (the card renders text nodes, never HTML)", () => {
    expect(imageSafeText("<img src=x onerror=alert(1)>", 40)).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("reportCard", () => {
  it("shows the name, symbol, short mint, stamp, UTC date and reasons", () => {
    expect(reportCard(item())).toEqual({
      name: "Bonk",
      symbol: "BONK",
      mint: "DezX…B263",
      verdict: "caution",
      stamp: "CAUTION",
      tone: REPORT_TONE.caution,
      date: "Dec 13, 2026 · 14:02 UTC",
      reasons: ["Top 10 token accounts hold 61% of supply", "Freeze authority disabled"],
    });
  });
  it("never shows a withheld name", () => {
    const card = reportCard(item({ name: "visit scam.xyz", symbol: "SCAM", nameHidden: true }));
    expect(card.name).toBe("A Solana token");
    expect(card.symbol).toBeNull();
  });
  it("falls back to the symbol, then to a plain label, when the name cannot be drawn", () => {
    expect(reportCard(item({ name: "黄羊", symbol: "HY" }))).toMatchObject({ name: "HY", symbol: null });
    expect(reportCard(item({ name: null, symbol: null }))).toMatchObject({ name: "A Solana token", symbol: null });
  });
  it("uses one tone per verdict", () => {
    expect(reportCard(item({ verdict: "high_risk" })).stamp).toBe("HIGH RISK");
    expect(new Set(Object.values(REPORT_TONE)).size).toBe(4);
  });
});
