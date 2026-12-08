import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAND, WK_MARK } from "@/lib/ui/brand-mark";

const iconSvg = readFileSync(new URL("../../src/app/icon.svg", import.meta.url), "utf8");

describe("icon.svg", () => {
  it("draws exactly the WK_MARK paths, so the favicon and the social card match", () => {
    const paths = [...iconSvg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
    expect(paths).toEqual([...WK_MARK.paths]);
    expect(iconSvg).toContain(`stroke-width="${WK_MARK.strokeWidth}"`);
  });

  it("uses the brand colours and nothing that can run or load", () => {
    expect(iconSvg).toContain(`fill="${BRAND.ink}"`);
    expect(iconSvg).toContain(`stroke="${BRAND.lime}"`);
    expect(iconSvg).not.toMatch(/<script|<image|<foreignObject|href=|on[a-z]+=/i);
  });
});
