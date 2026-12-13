import { describe, expect, it } from "vitest";
import { parseMintAddress } from "@/lib/address";
import { borrowedTerm, detectImpersonation, foldText, mixesScripts } from "@/lib/score/impersonation";
import { CANONICAL_MINTS, IMPERSONATION_TERMS } from "@/lib/score/impersonation-terms";
import { KNOWN_ASSETS } from "@/lib/score/known-assets";
import { IMPERSONATION_LABEL, computeVerdict, evaluateRules } from "@/lib/score/rules";
import { cgHolders, cleanMint, healthyMarket, MINT } from "./factories";

// Security F1: the scout brief of 2026-12-12 listed these two under "No major red flags".
const REAL = [
  { name: "Trump Accounts", symbol: "TA", term: "trump" },
  { name: "Claudeligula", symbol: "CALYPSO", term: "claude" },
];

/** Full pipeline on an otherwise perfect token: revoked authorities, deep old pools, spread-out holders. */
const verdictFor = (token: { name: string; symbol: string }, mint = MINT) => {
  const signals = evaluateRules({
    address: mint,
    mint: cleanMint({ mint }),
    market: healthyMarket({ token }),
    holders: cgHolders(20),
  });
  return { verdict: computeVerdict(signals), signals };
};

describe("impersonation rule: the two real scout examples", () => {
  it.each(REAL)("$name ($symbol) borrows '$term' and is never green", ({ name, symbol, term }) => {
    expect(borrowedTerm(name)?.term).toBe(term);
    const { verdict, signals } = verdictFor({ name, symbol });
    expect(verdict).toBe("caution");
    expect(signals).toEqual([
      expect.objectContaining({ id: "impersonation", severity: "warn", label: IMPERSONATION_LABEL }),
    ]);
  });

  it("the reason matches the product wording", () => {
    expect(IMPERSONATION_LABEL).toBe("Name copies a well-known person/brand — common scam pattern");
  });

  it("a critical finding still wins over the caution floor", () => {
    const signals = evaluateRules({
      address: MINT,
      mint: cleanMint({ mintAuthority: MINT }),
      market: healthyMarket({ token: { name: "Trump Accounts", symbol: "TA" } }),
      holders: cgHolders(20),
    });
    expect(computeVerdict(signals)).toBe("high_risk");
  });
});

describe("homoglyph and Unicode variants", () => {
  it.each([
    ["Сlaude AI", "claude", "Cyrillic С"],
    ["Clаude", "claude", "Cyrillic а"],
    ["Trυmp Coin", "trump", "Greek upsilon"],
    ["ＴＲＵＭＰ", "trump", "fullwidth"],
    ["𝐓𝐫𝐮𝐦𝐩", "trump", "math bold"],
    ["Clau​de", "claude", "zero-width space"],
    ["Tru‮mp", "trump", "bidi override"],
    ["Claudé", "claude", "accent"],
    ["ElonMuskDoge", "elon", "camelCase"],
    ["Binance🚀Pump", "binance", "emoji between words"],
  ])("%s -> %s (%s)", (name, term) => {
    expect(borrowedTerm(name)?.term).toBe(term);
    expect(verdictFor({ name, symbol: "X" }).verdict).toBe("caution");
  });

  it("flags a word mixing Latin with look-alike letters even without a known term", () => {
    expect(mixesScripts("Mооn Cat")).toBe(true); // Cyrillic о in a Latin word
    expect(detectImpersonation(MINT, { name: "Mооn Cat", symbol: "MOON" })).toEqual({ kind: "mixed_script" });
    expect(verdictFor({ name: "Mооn Cat", symbol: "MOON" }).verdict).toBe("caution");
  });

  it("does not flag names written in a single non-Latin script", () => {
    expect(mixesScripts("Собака")).toBe(false);
    expect(mixesScripts("Δόγε")).toBe(false);
    expect(mixesScripts("狗狗 Doge")).toBe(false);
    expect(detectImpersonation(MINT, { name: "Собака", symbol: "SOBAKA" })).toBeNull();
  });

  it("folds text without losing word breaks", () => {
    expect(foldText("Сlаude  Token")).toBe("claude  token");
  });
});

describe("leetspeak variants", () => {
  it.each([
    ["Cl4ud3", "claude"],
    ["7RUMP", "trump"],
    ["3L0N", "elon"],
    ["B1nance", "binance"],
    ["C1aude", "claude"],
    ["Ph4nt0m", "phantom"],
  ])("%s -> %s", (name, term) => {
    expect(borrowedTerm(name)?.term).toBe(term);
  });

  it.each([
    ["$OL", "sol"],
    ["U5DC", "usdc"],
    ["B0NK", "bonk"],
    ["3TH", "eth"],
  ])("symbol %s -> %s", (symbol, term) => {
    expect(detectImpersonation(MINT, { name: "Something Else", symbol })).toMatchObject({ term: { term } });
  });
});

describe("short terms match only as a word or the whole name or symbol", () => {
  it.each([
    ["Sol", "sol"],
    ["ETH", "eth"],
    ["Elon Doge", "elon"],
    ["Grok Cat", "grok"],
    ["Bonk Kitty", "bonk"],
    ["GPT Agent", "gpt"],
  ])("%s -> %s", (name, term) => {
    expect(borrowedTerm(name)?.term).toBe(term);
  });

  it.each([
    "Solstice",
    "Soldier Cat",
    "Ethos",
    "Methane",
    "Jupyter Notebook",
    "Wifi Dog",
    "Elongated Muskrat",
    "Grokking",
    "Metaverse Land",
    "Bonkers",
    "Applesauce",
    "Pythagoras",
    "Okxygen",
  ])("does not flag %s", (name) => {
    expect(borrowedTerm(name)).toBeNull();
  });
});

describe("false positives that must stay clear", () => {
  it.each([
    ["Trumpet Cat", "TOOT"],
    ["Pineapple Express", "PINE"],
    ["Test Token", "TEST"],
    ["Moon Dog", "MDOG"],
    ["Popcat", "POPCAT"],
    ["Fartcoin", "FART"],
    ["Goatseus Maximus", "GOAT"],
  ])("%s (%s) reads clear", (name, symbol) => {
    expect(detectImpersonation(MINT, { name, symbol })).toBeNull();
    expect(verdictFor({ name, symbol }).verdict).toBe("looks_ok");
  });
});

describe("canonical mints", () => {
  const canonical = [
    ...KNOWN_ASSETS.flatMap((a) => a.official.map((o) => o.mint)),
    ...CANONICAL_MINTS.map((c) => c.mint),
  ];

  it.each([
    ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USD Coin", "USDC"],
    ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT", "USDT"],
    ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "Jupiter", "JUP"],
    ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "Bonk", "Bonk"],
    ["EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", "dogwifhat", "$WIF"],
    ["So11111111111111111111111111111111111111112", "Wrapped SOL", "SOL"],
  ])("the official %s mint (%s) is never flagged", (mint, name, symbol) => {
    expect(detectImpersonation(mint, { name, symbol })).toBeNull();
    expect(verdictFor({ name, symbol }, mint).signals.map((s) => s.id)).not.toContain("impersonation");
  });

  it("the same names on any other mint are flagged", () => {
    expect(detectImpersonation(MINT, { name: "dogwifhat", symbol: "WIF" })).toMatchObject({ kind: "term" });
    expect(detectImpersonation(MINT, { name: "Bonk", symbol: "BONK" })).toMatchObject({ kind: "term" });
  });

  it("lists only valid, distinct mint addresses with an https source", () => {
    expect(new Set(canonical).size).toBe(canonical.length);
    for (const mint of canonical) expect(parseMintAddress(mint), mint).toBe(mint);
    for (const c of CANONICAL_MINTS) expect(c.source).toMatch(/^https:\/\//);
  });
});

describe("config", () => {
  it("terms are lowercase letters and digits, distinct, and short ones never match as substrings", () => {
    const terms = IMPERSONATION_TERMS.map((t) => t.term);
    expect(new Set(terms).size).toBe(terms.length);
    for (const t of IMPERSONATION_TERMS) {
      expect(t.term).toMatch(/^[a-z0-9]+$/);
      // Three letters hide inside too many words ("sol" in "solstice"). Four-letter substring terms are
      // kept only when distinctive (usdc, usdt).
      if (t.term.length <= 3) expect(t.match, t.term).not.toBe("substring");
    }
  });

  it("an exact copy of a known asset is reported once, as the more precise copycat signal", () => {
    const { signals, verdict } = verdictFor({ name: "USD Coin", symbol: "USDC" });
    expect(signals.map((s) => s.id)).toEqual(["copycat_name"]);
    expect(verdict).toBe("caution");
  });
});
