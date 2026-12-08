import { describe, expect, it } from "vitest";
import { numericString, percentage, usdAmount } from "@/lib/coingecko/schemas";

describe("numericString", () => {
  it.each([
    ["545933958.0815", 545933958.0815],
    ["0", 0],
    [" 12.5 ", 12.5],
    ["-3", -3],
    ["1e3", 1000],
    [42, 42],
  ])("parses %j", (input, expected) => {
    expect(numericString.parse(input)).toBe(expected);
  });

  it.each(["", "   ", "abc", "NaN", "Infinity", "0x10", "1,000", "12abc", null, true, Number.NaN])(
    "rejects %j",
    (input) => {
      expect(numericString.safeParse(input).success).toBe(false);
    },
  );
});

describe("usdAmount / percentage", () => {
  it("rejects negative USD amounts", () => {
    expect(usdAmount.safeParse("-1").success).toBe(false);
    expect(usdAmount.parse("0.01")).toBe(0.01);
  });

  it("bounds percentages to 0..100", () => {
    expect(percentage.parse("31.0041")).toBe(31.0041);
    expect(percentage.safeParse("100.5").success).toBe(false);
  });
});
