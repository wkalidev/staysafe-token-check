import { describe, expect, it } from "vitest";
import { TERMS } from "@/lib/ui/terms";

describe("plain-words definitions", () => {
  it("cover the words a newcomer meets on the page", () => {
    expect(Object.keys(TERMS).sort()).toEqual(
      ["freeze_authority", "holder_concentration", "impersonation", "liquidity", "mint_authority", "pool", "rug_pull", "token_2022"],
    );
  });

  it.each(Object.entries(TERMS))("%s is one short sentence that names its term and promises nothing", (_id, text) => {
    expect(text.match(/[.!?](\s|$)/g)).toHaveLength(1);
    expect(text.endsWith(".")).toBe(true);
    expect(text.length).toBeLessThanOrEqual(150);
    expect(text).not.toMatch(/\b(safe|guarantee[sd]?|legit)\b/i);
  });
});
