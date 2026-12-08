import { describe, expect, it } from "vitest";
import {
  computeVerdict,
  evaluateRules,
  freezeAuthorityRule,
  implausiblePoolsRule,
  mintAuthorityRule,
  poolAgeRule,
} from "@/lib/score/rules";
import type { MarketPool } from "@/lib/coingecko/market";
import { AUTHORITY, cleanMint, healthyMarket } from "./factories";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

describe("regulated stablecoins", () => {
  it("keeps both authority signals for USDC, lowered to info and naming Circle", () => {
    const mint = cleanMint({
      mint: USDC,
      mintAuthority: AUTHORITY,
      freezeAuthority: AUTHORITY,
    });
    expect(mintAuthorityRule(mint)).toMatchObject({
      severity: "info",
      label: "Mint authority held by Circle (regulated issuer)",
    });
    expect(freezeAuthorityRule(mint)?.detail).toBe(
      "Mint and freeze authority held by Circle (regulated issuer). They can mint, and freeze funds, e.g. for sanctions.",
    );
    expect(
      computeVerdict(
        evaluateRules({ mint, market: healthyMarket(), holders: null }),
      ),
    ).toBe("looks_ok");
  });

  it("keeps active authorities critical for any other token", () => {
    const mint = cleanMint({
      mintAuthority: AUTHORITY,
      freezeAuthority: AUTHORITY,
    });
    expect(mintAuthorityRule(mint)?.severity).toBe("critical");
    expect(freezeAuthorityRule(mint)?.severity).toBe("critical");
  });
});

describe("pool age honesty", () => {
  it("warns only when every pool was seen", () => {
    expect(
      poolAgeRule(healthyMarket({ oldestPoolAgeDays: 0, allPoolsSeen: true }))
        ?.severity,
    ).toBe("warn");
    expect(
      poolAgeRule(healthyMarket({ oldestPoolAgeDays: 0, allPoolsSeen: false }))
        ?.severity,
    ).toBe("info");
  });
});

describe("implausiblePoolsRule", () => {
  const pool = (
    liquidityUsd: number,
    implausibleReserve: boolean,
  ): MarketPool => ({
    address: "a",
    name: "X / Y",
    dexId: null,
    baseTokenAddress: "b",
    quoteTokenAddress: "q",
    liquidityUsd,
    volume24hUsd: 1,
    createdAt: null,
    implausibleReserve,
  });
  it("is info when the token has more pools than we can see (spam it does not control)", () => {
    const m = healthyMarket({
      allPoolsSeen: false,
      pools: [pool(9e8, true), pool(5e7, false)],
    });
    expect(implausiblePoolsRule(m)?.severity).toBe("info");
  });
  it("is null when nothing was ignored", () => {
    expect(
      implausiblePoolsRule(healthyMarket({ pools: [pool(5e5, false)] })),
    ).toBeNull();
  });
});
