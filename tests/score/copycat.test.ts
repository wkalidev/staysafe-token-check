import { describe, expect, it } from "vitest";
import { KNOWN_ASSETS, copiedAsset } from "@/lib/score/known-assets";
import { computeVerdict, copycatNameRule, evaluateRules } from "@/lib/score/rules";
import { explainSignal } from "@/lib/explain/content";
import { cleanMint, healthyMarket, MINT } from "./factories";

// The two fake Monero tokens from the scout brief of 2026-12-08: name and symbol swapped.
const FAKE_XMR = ["5rMsN4ndKBjfpid5cd3K5UMZWPNFq8wYras5bKua51Yk", "4kHFyxj9zXRVz3wNVVBnFvYLpfJEpZEAUwrSAm214RW2"];
const WORMHOLE_WBTC = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
const LABEL = "Uses the name of a known asset, but this is not its official mint";
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

describe("copiedAsset", () => {
  it.each(FAKE_XMR)("flags the fake XMR token %s (name XMR, symbol MONERO)", (mint) => {
    expect(copiedAsset(mint, { name: "XMR", symbol: "MONERO" })?.asset).toBe("Monero (XMR)");
  });

  it("does not flag the Wormhole-bridged WBTC, a legitimate second Bitcoin mint", () => {
    expect(copiedAsset(WORMHOLE_WBTC, { name: "Wrapped BTC (Wormhole)", symbol: "WBTC" })).toBeNull();
    // Even under the plain names a copy would use.
    expect(copiedAsset(WORMHOLE_WBTC, { name: "Wrapped BTC", symbol: "WBTC" })).toBeNull();
  });

  it("never flags any listed official mint, under any known name", () => {
    for (const asset of KNOWN_ASSETS) {
      for (const { mint } of asset.official) {
        for (const known of KNOWN_ASSETS) {
          for (const symbol of known.symbols) expect(copiedAsset(mint, { name: "x", symbol }), `${mint} ${symbol}`).toBeNull();
        }
      }
    }
  });

  it("flags the same name or symbol on any other mint", () => {
    expect(copiedAsset(MINT, { name: "Wrapped BTC", symbol: "WBTC" })?.asset).toBe("Bitcoin (BTC)");
    expect(copiedAsset(MINT, { name: "Jupiter", symbol: "JUPITER" })?.asset).toBe("Jupiter (JUP)");
    expect(copiedAsset(MINT, { name: "Tether USD", symbol: "TUSD2" })?.asset).toBe("Tether (USDT)");
  });

  it("matches symbols case-insensitively and names without case, spaces or punctuation", () => {
    expect(copiedAsset(MINT, { name: "x", symbol: "usdc" })?.asset).toBe("USDC");
    expect(copiedAsset(MINT, { name: "x", symbol: "cbBTC" })?.asset).toBe("Bitcoin (BTC)");
    expect(copiedAsset(MINT, { name: "usd-coin", symbol: "x" })?.asset).toBe("USDC");
    expect(copiedAsset(MINT, { name: "  MONERO ", symbol: "x" })?.asset).toBe("Monero (XMR)");
  });

  it("does not flag names that only contain a known one", () => {
    for (const [name, symbol] of [
      ["Bonk Kitty", "BONKK"],
      ["Solana Dog", "SDOG"],
      ["Ethereum Max", "EMAX"],
      ["Test Token", "TEST"],
    ]) {
      expect(copiedAsset(MINT, { name: name!, symbol: symbol! }), name).toBeNull();
    }
  });

  it("lists only valid, distinct mints, each with an https source", () => {
    const all = KNOWN_ASSETS.flatMap((a) => a.official);
    expect(new Set(all.map((o) => o.mint)).size).toBe(all.length);
    for (const o of all) {
      expect(o.mint).toMatch(BASE58);
      expect(o.source).toMatch(/^https:\/\//);
    }
    expect(KNOWN_ASSETS.find((a) => a.asset === "Monero (XMR)")?.official).toEqual([]);
    expect(KNOWN_ASSETS.find((a) => a.asset === "Bitcoin (BTC)")?.official.length).toBeGreaterThan(1);
  });
});

describe("copycat name rule", () => {
  it("warns on a copy, saying when the asset has no official Solana token", () => {
    const signal = copycatNameRule(healthyMarket({ token: { name: "XMR", symbol: "MONERO" } }), FAKE_XMR[0]!);
    expect(signal).toMatchObject({ id: "copycat_name", severity: "warn", label: LABEL });
    expect(signal?.detail).toContain("Monero (XMR) has no official token on Solana");
  });

  it("names the asset when the address is not one of its official mints", () => {
    const signal = copycatNameRule(healthyMarket({ token: { name: "Bitcoin", symbol: "BTC" } }), MINT);
    expect(signal?.detail).toContain("not one of the official Solana mints of Bitcoin (BTC)");
  });

  it("stays quiet without a name, and on an official mint", () => {
    expect(copycatNameRule(healthyMarket({ token: null }), MINT)).toBeNull();
    expect(copycatNameRule(healthyMarket({ token: { name: "Wrapped BTC (Wormhole)", symbol: "WBTC" } }), WORMHOLE_WBTC)).toBeNull();
  });

  it("runs from the checked address even when the mint data could not be loaded", () => {
    const market = healthyMarket({ token: { name: "XMR", symbol: "MONERO" } });
    const signals = evaluateRules({ address: FAKE_XMR[1], mint: null, market, holders: null });
    expect(signals.map((s) => s.id)).toEqual(["copycat_name"]);
  });

  it("counts as one warning towards the verdict", () => {
    const market = healthyMarket({ token: { name: "XMR", symbol: "MONERO" }, totalLiquidityUsd: 5_000, volume24hUsd: 2_000 });
    const signals = evaluateRules({ address: FAKE_XMR[0], mint: cleanMint({ mint: FAKE_XMR[0]! }), market, holders: null });
    expect(signals.map((s) => s.id).sort()).toEqual(["copycat_name", "low_liquidity"]);
    expect(computeVerdict(signals)).toBe("caution");
  });

  it("has a plain explanation without figures or the word safe", () => {
    const text = explainSignal({ id: "copycat_name", severity: "warn", label: LABEL, detail: "" }, MINT);
    expect(text).toContain("well-known asset");
    expect(text).not.toMatch(/\d|safe/i);
  });
});
