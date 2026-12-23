import { describe, expect, it } from "vitest";
import {
  EMPTY_FEED,
  FEED_TABS,
  SAFETY_TIPS,
  TIP_STORAGE_KEY,
  feedTokenName,
  identicon,
  readTipsDismissed,
  relativeTime,
  writeTipsDismissed,
} from "@/lib/ui/hub";

const A = "So11111111111111111111111111111111111111112";
const B = "So11111111111111111111111111111111111111113";

describe("identicon", () => {
  it("is the same for the same mint, mirrored and never blank", () => {
    const icon = identicon(A);
    expect(identicon(A)).toEqual(icon);
    expect(icon.cells).toHaveLength(25);
    expect(icon.cells.some(Boolean)).toBe(true);
    expect(icon.hue).toBeGreaterThanOrEqual(0);
    expect(icon.hue).toBeLessThan(360);
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) expect(icon.cells[row * 5 + col]).toBe(icon.cells[row * 5 + (4 - col)]);
    }
  });

  it("differs for look-alike mints", () => {
    expect(identicon(A)).not.toEqual(identicon(B));
  });
});

describe("relativeTime", () => {
  const now = Date.parse("2026-12-13T12:00:00.000Z");
  it.each([
    ["2026-12-13T11:59:30.000Z", "just now"],
    ["2026-12-13T12:05:00.000Z", "just now"],
    ["2026-12-13T11:48:00.000Z", "12 min ago"],
    ["2026-12-13T09:00:00.000Z", "3 h ago"],
    ["2026-12-12T11:00:00.000Z", "1 day ago"],
    ["2026-12-10T12:00:00.000Z", "3 days ago"],
    ["not a date", "just now"],
  ])("%s reads as %s", (iso, text) => {
    expect(relativeTime(iso, now)).toBe(text);
  });
});

describe("tips banner memory", () => {
  it("remembers a dismissal", () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(readTipsDismissed(storage)).toBe(false);
    writeTipsDismissed(storage);
    expect(data.get(TIP_STORAGE_KEY)).toBe("1");
    expect(readTipsDismissed(storage)).toBe(true);
  });

  it("never throws when storage is blocked or missing", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(readTipsDismissed(blocked)).toBe(false);
    expect(() => writeTipsDismissed(blocked)).not.toThrow();
    expect(readTipsDismissed(undefined)).toBe(false);
  });
});

describe("hub copy", () => {
  it("never promises safety", () => {
    const texts = [...SAFETY_TIPS, ...Object.values(EMPTY_FEED), ...FEED_TABS.map((t) => t.label)];
    for (const t of texts) expect(t).not.toMatch(/\b(safe to buy|guaranteed|risk-free|legit token)\b/i);
  });

  it("shows a hidden or missing name plainly", () => {
    expect(feedTokenName({ name: "Bonk", symbol: "BONK", nameHidden: false })).toBe("Bonk");
    expect(feedTokenName({ name: null, symbol: "BONK", nameHidden: false })).toBe("BONK");
    expect(feedTokenName({ name: null, symbol: null, nameHidden: false })).toBe("Unnamed token");
    expect(feedTokenName({ name: null, symbol: null, nameHidden: true })).toBe("Name hidden (it contained a link)");
  });
});
