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

describe("extended list: each category is caught", () => {
  it.each([
    // Tech founders, billionaires and crypto figures
    ["Bill Gates", "GATES", "billgates", "person"],
    ["Jeff Bezos Coin", "BEZOS", "bezos", "person"],
    ["Zuck Inu", "ZUCK", "zuck", "person"],
    ["Mark Zuckerberg", "MARK", "zuckerberg", "person"],
    ["Sam Altman", "SAM", "samaltman", "person"],
    ["Altman AI", "ALT", "altman", "person"],
    ["Vitalik Buterin", "VB", "vitalik", "person"],
    ["Founder Coin", "CZ", "cz", "person"],
    ["Changpeng Zhao", "CPZ", "changpeng", "person"],
    ["Anatoly Fan Club", "TOLYFAN", "anatoly", "person"],
    ["Michael Saylor", "MSTR", "saylor", "person"],
    ["Cathie Wood Ark", "ARKY", "cathiewood", "person"],
    // Heads of state and politicians
    ["Xi Jinping", "XI", "xijinping", "person"],
    ["Modi Coin", "MODI", "modi", "person"],
    ["Macron Moon", "MACR", "macron", "person"],
    ["Bukele Bitcoin City", "BUKE", "bukele", "person"],
    ["Kim Jong Un", "KJU", "kimjongun", "person"],
    ["RFK Jr", "BOBBY", "rfk", "person"],
    // Brands
    ["Google Token", "GOOG", "google", "ai_tech"],
    ["Microsoft", "MSFT", "microsoft", "ai_tech"],
    ["Amazon Prime Coin", "PRIME", "amazon", "ai_tech"],
    ["Meta Coin", "MCOIN", "meta", "ai_tech"],
    ["Nike Shoes", "SHOE", "nike", "brand"],
    ["Disney Plus", "DPLUS", "disney", "brand"],
    ["Netflix Token", "NFLX", "netflix", "brand"],
    ["TikTok Coin", "TIK", "tiktok", "brand"],
    // Crypto projects
    ["Dogecoin", "DOGE2", "dogecoin", "token"],
    ["Moon", "DOGE", "doge", "token"],
    ["Chainlink", "LNK", "chainlink", "token"],
    ["Ripple Labs", "RPL", "ripple", "token"],
    ["Cardano", "CRD", "cardano", "token"],
    ["Hyperliquid", "HYPE", "hyperliquid", "token"],
    ["Frog", "PEPE", "pepe", "token"],
    ["Pi Network", "PI", "pinetwork", "token"],
    ["PayPal USD", "PYUSD", "paypal", "brand"],
  ])("%s (%s) borrows '%s' (%s)", (name, symbol, term, category) => {
    const found = detectImpersonation(MINT, { name, symbol });
    expect(found).toMatchObject({ kind: "term", term: { term, category } });
  });

  it("Bill Gates, as stored by the scout, is no longer green and leads with the borrowed name", () => {
    const { verdict, signals } = verdictFor({ name: "Bill Gates", symbol: "GATES" });
    expect(verdict).toBe("caution");
    expect(signals[0]).toMatchObject({ id: "impersonation", label: IMPERSONATION_LABEL });
    expect(signals[0]!.detail).toContain("Bill Gates (a well-known person)");
  });

  it("brands read as brands in the explanation", () => {
    const { signals } = verdictFor({ name: "Nike Shoes", symbol: "SHOE" });
    expect(signals[0]!.detail).toContain("Nike (a well-known brand)");
  });
});

describe("extended list: false positives that must stay clear", () => {
  it.each([
    ["Gates of Heaven", "GATE"], // "gates" alone is a common word: only "Bill Gates" matches
    ["Salt Man", "SALT"], // "altman" only as a whole word
    ["Modified Dog", "MDOG"], // "modi" only as a whole word
    ["Nikel Cat", "NIKL"], // "nike" only as a whole word
    ["Metaverse Cat", "MVC"], // "meta" only as a whole word
    ["Adam the Cat", "ADAM"], // "ada" only as the whole name or symbol
    ["Unicorn", "HORN"], // "uni" likewise
    ["Linky", "LNKY"], // "link" likewise
    ["Pepe Frog Classic", "PFC"], // "pepe" only as the whole name or symbol
    ["Doge Moon Dog", "DMD"], // "doge" likewise
    ["Electron", "ELEC"], // "tron" likewise
    ["Suit Up", "SUIT"], // "sui" likewise
    ["Macaroni", "MAC"], // not "macron"
    ["Triple Shot", "TRIP"], // not "ripple"
    ["Buffet Dinner", "FOOD"], // "buffett" has two t's
    ["Czech Cat", "CZK"], // "cz" only as the whole name or symbol
    ["Vancey", "VNC"], // "vance" only as a whole word
  ])("%s (%s) reads clear", (name, symbol) => {
    expect(detectImpersonation(MINT, { name, symbol })).toBeNull();
    expect(verdictFor({ name, symbol }).verdict).toBe("looks_ok");
  });
});

describe("extended list: genuine mints stay exempt by address", () => {
  it.each([
    ["6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", "OFFICIAL TRUMP", "TRUMP"],
    ["LinkhB3afbBKb2EQQu7s7umdZceV3wcvAUJhQAfQ23L", "Chainlink", "LINK"],
    ["2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", "PayPal USD", "PYUSD"],
    ["DEkqHyPN7GMRJ5cArtQFAWefqbZb33Hyf6s5iCwjEonT", "Ethena USDe", "USDe"],
    ["9zNQRsGLjNKwCUU5Gq5LR8beUCPzQMVMqKAi3SSZh54u", "First Digital USD", "FDUSD"],
    ["2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", "Pudgy Penguins", "PENGU"],
  ])("the official %s mint (%s) is never flagged", (mint, name, symbol) => {
    expect(detectImpersonation(mint, { name, symbol })).toBeNull();
  });

  it("the same names on any other mint are flagged", () => {
    for (const [name, symbol] of [["Chainlink", "LINK"], ["PayPal USD", "PYUSD"], ["Official Trump", "TRUMP"]]) {
      expect(detectImpersonation(MINT, { name: name!, symbol: symbol! }), name).toMatchObject({ kind: "term" });
    }
  });

  it("short terms (four letters or fewer) match only as a word or the whole name or symbol", () => {
    for (const t of IMPERSONATION_TERMS) {
      if (t.term.length <= 4 && !["usdc", "usdt"].includes(t.term)) expect(t.match, t.term).not.toBe("substring");
    }
  });
});
