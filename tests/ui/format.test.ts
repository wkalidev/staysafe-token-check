import { describe, expect, it } from "vitest";
import { VERDICT_TEXT, type Verdict } from "@/lib/score/types";
import {
  EMPTY,
  HONESTY_NOTE,
  formatAge,
  formatAuthority,
  formatPercent,
  formatUsd,
  rateLimitMessage,
  sortSignals,
  sourceDownMessages,
  truncateAddress,
  verdictCopy,
} from "@/lib/ui/format";

describe("formatUsd", () => {
  it.each([
    [0, "$0"],
    [0.42, "$0.42"],
    [4321.4, "$4,321"],
    [999_999, "$999,999"],
    [1_250_000, "$1.25M"],
    [3_400_000_000, "$3.4B"],
    [null, EMPTY],
    [undefined, EMPTY],
    [Number.NaN, EMPTY],
    [Number.POSITIVE_INFINITY, EMPTY],
  ])("%s -> %s", (value, expected) => {
    expect(formatUsd(value)).toBe(expected);
  });
});

describe("formatAge", () => {
  it.each([
    [0, "Less than a day"],
    [0.9, "Less than a day"],
    [1, "1 day"],
    [2, "2 days"],
    [89, "89 days"],
    [90, "3 months"],
    [729, "24 months"],
    [730, "2 years"],
    [null, EMPTY],
    [-1, EMPTY],
  ])("%s days -> %s", (value, expected) => {
    expect(formatAge(value)).toBe(expected);
  });
});

describe("formatPercent", () => {
  it.each([
    [0, "0%"],
    [0.004, "<0.01%"],
    [12.5, "12.5%"],
    [33.3333, "33.33%"],
    [100, "100%"],
    [null, EMPTY],
  ])("%s -> %s", (value, expected) => {
    expect(formatPercent(value)).toBe(expected);
  });
});

describe("truncateAddress / formatAuthority", () => {
  const addr = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";
  it("keeps both ends", () => {
    expect(truncateAddress(addr)).toBe("BzJg…5jMi");
    expect(truncateAddress(addr, 6, 6)).toBe("BzJgkL…m95jMi");
  });
  it("leaves short strings alone", () => {
    expect(truncateAddress("abcdefghi")).toBe("abcdefghi");
  });
  it("authority: revoked or shortened", () => {
    expect(formatAuthority(null)).toBe("Revoked");
    expect(formatAuthority(addr)).toBe("BzJg…5jMi");
  });
});

describe("verdict copy", () => {
  const verdicts: Verdict[] = ["high_risk", "caution", "looks_ok", "unknown"];

  it("maps each verdict to a tone and an icon, so color is never the only signal", () => {
    expect(verdicts.map((v) => [verdictCopy(v).tone, verdictCopy(v).icon])).toEqual([
      ["danger", "octagon"],
      ["warning", "triangle"],
      ["ok", "check"],
      ["neutral", "question"],
    ]);
    for (const v of verdicts) expect(verdictCopy(v).title).toBe(VERDICT_TEXT[v].title);
  });

  it("looks_ok never says safe", () => {
    const { title, note } = verdictCopy("looks_ok");
    expect(`${title} ${note}`).not.toMatch(/\bsafe(ty)?\b/i);
  });

  it("honesty note is exactly the agreed text", () => {
    expect(HONESTY_NOTE).toBe(
      "This is a quick automated check, not financial advice. A clean result does not mean a token is safe.",
    );
  });
});

describe("sortSignals", () => {
  it("orders critical > warn > info and keeps order within a severity", () => {
    const input = [
      { id: "a", severity: "info" as const, label: "a" },
      { id: "b", severity: "critical" as const, label: "b" },
      { id: "c", severity: "warn" as const, label: "c" },
      { id: "d", severity: "critical" as const, label: "d" },
      { id: "e", severity: "warn" as const, label: "e" },
    ];
    expect(sortSignals(input).map((s) => s.id)).toEqual(["b", "d", "c", "e", "a"]);
    expect(input.map((s) => s.id)).toEqual(["a", "b", "c", "d", "e"]); // not mutated
  });

  it("puts the impersonation signals first in the full list, then orders the rest by severity", () => {
    const input = [
      { id: "top10_concentration", severity: "critical" as const, label: "Top 10 hold most of the supply" },
      { id: "low_liquidity", severity: "warn" as const, label: "Thin liquidity" },
      { id: "impersonation", severity: "warn" as const, label: "Name copies a well-known person/brand" },
      { id: "freeze_authority", severity: "critical" as const, label: "Freeze authority is active" },
      { id: "copycat_name", severity: "info" as const, label: "Uses the name of a known asset" },
      { id: "young_pool", severity: "info" as const, label: "Pool is new" },
    ];
    const sorted = sortSignals(input);
    expect(sorted.map((s) => s.id)).toEqual([
      "impersonation",
      "copycat_name",
      "top10_concentration",
      "freeze_authority",
      "low_liquidity",
      "young_pool",
    ]);
    // Ordering only: every signal keeps its own severity.
    expect(sorted.map((s) => s.severity)).toEqual(["warn", "info", "critical", "critical", "warn", "info"]);
  });
});

describe("sourceDownMessages", () => {
  it("names each failed source in a fixed order", () => {
    expect(sourceDownMessages({ holders: "rpc", market: "timeout" })).toEqual([
      "Market data (CoinGecko) was unavailable.",
      "Holder data (Solana RPC) was unavailable.",
    ]);
  });
  it("mentions rate limiting", () => {
    expect(sourceDownMessages({ market: "rate_limited" })).toEqual([
      "Market data (CoinGecko) was unavailable (rate limited).",
    ]);
  });
  it("is empty when nothing failed", () => {
    expect(sourceDownMessages({})).toEqual([]);
  });
});

describe("rateLimitMessage", () => {
  it.each([
    [42, "Too many checks. Try again in 42 seconds."],
    [1, "Too many checks. Try again in 1 second."],
    [0.2, "Too many checks. Try again in 1 second."],
    [null, "Too many checks. Please wait a moment and try again."],
    [Number.NaN, "Too many checks. Please wait a moment and try again."],
  ])("%s -> %s", (value, expected) => {
    expect(rateLimitMessage(value)).toBe(expected);
  });
});
