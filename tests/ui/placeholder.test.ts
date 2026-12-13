import { describe, expect, it } from "vitest";
import { PLACEHOLDER_PHRASES, PLACEHOLDER_PHRASES_SHORT } from "@/lib/ui/content";
import { LONG_PLACEHOLDER_CHARS, SHORT_PLACEHOLDER_CHARS, pickPlaceholderSet } from "@/lib/ui/placeholder";

// text-sm monospace: about 8.4px per character.
const CH = 8.4;

describe("pickPlaceholderSet", () => {
  it("shows the long set only when its longest phrase fits whole", () => {
    expect(LONG_PLACEHOLDER_CHARS).toBe(Math.max(...PLACEHOLDER_PHRASES.map((p) => [...p].length)));
    expect(pickPlaceholderSet(LONG_PLACEHOLDER_CHARS * CH, CH)).toBe("long");
    expect(pickPlaceholderSet(LONG_PLACEHOLDER_CHARS * CH - 1, CH)).toBe("short");
  });

  it("falls back to the short set, then to nothing, never a cut word", () => {
    expect(SHORT_PLACEHOLDER_CHARS).toBe(Math.max(...PLACEHOLDER_PHRASES_SHORT.map((p) => [...p].length)));
    expect(pickPlaceholderSet(SHORT_PLACEHOLDER_CHARS * CH, CH)).toBe("short");
    expect(pickPlaceholderSet(SHORT_PLACEHOLDER_CHARS * CH - 1, CH)).toBe("none");
  });

  it("tolerates sub-pixel rounding and ignores unmeasured layouts", () => {
    expect(pickPlaceholderSet(LONG_PLACEHOLDER_CHARS * CH - 0.05, CH)).toBe("long");
    expect(pickPlaceholderSet(0, CH)).toBe("none");
    expect(pickPlaceholderSet(300, 0)).toBe("none");
    expect(pickPlaceholderSet(Number.NaN, CH)).toBe("none");
  });

  // The field's free width measured in Chromium on the home page (2026-12-14): the hub's columns change it at
  // 1024px and 1280px, so the viewport alone does not say which set fits.
  it.each([
    [320, 228],
    [639, 547],
    [640, 165],
    [768, 293],
    [1024, 233],
    [1100, 309],
    [1180, 389],
    [1280, 137],
    [1440, 217],
    [2560, 217],
  ])("at %ipx (slot %ipx) the chosen phrases fit whole", (_viewport, slot) => {
    const set = pickPlaceholderSet(slot, CH);
    const phrases = set === "long" ? PLACEHOLDER_PHRASES : set === "short" ? PLACEHOLDER_PHRASES_SHORT : [];
    for (const p of phrases) expect([...p].length * CH).toBeLessThanOrEqual(slot + 0.5);
  });
});
