import { describe, expect, it } from "vitest";
import {
  computeVerdict,
  evaluateRules,
  freezeAuthorityRule,
  implausiblePoolsRule,
  mintAuthorityRule,
  permanentDelegateRule,
  poolAgeRule,
  transferHookRule,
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
    // Each card describes its own permission: the two texts differ and name only their own power.
    const mintDetail = mintAuthorityRule(mint)?.detail ?? "";
    const freezeDetail = freezeAuthorityRule(mint)?.detail ?? "";
    expect(mintDetail).toBe("Circle (regulated issuer) can create new tokens, as it does when it issues them against new deposits.");
    expect(freezeDetail).toBe(
      "Circle (regulated issuer) can freeze any holder's balance, for example under sanctions or a court order.",
    );
    expect(mintDetail).not.toMatch(/freez/i);
    expect(freezeDetail).not.toMatch(/mint|create/i);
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

describe("regulated Token-2022 stablecoins (PYUSD)", () => {
  const PYUSD = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
  // Matches the live PYUSD mint: Token-2022 with both authorities, a permanent delegate and a transfer hook.
  const pyusd = cleanMint({
    mint: PYUSD,
    tokenProgram: "spl-token-2022",
    isToken2022: true,
    mintAuthority: AUTHORITY,
    freezeAuthority: AUTHORITY,
    extensions: ["mintCloseAuthority", "permanentDelegate", "transferFeeConfig", "transferHook", "metadataPointer"],
  });
  const text =
    "Paxos (regulated issuer) holds a permanent delegate and a transfer hook: they can move or block funds, e.g. for compliance.";

  it("lowers permanent delegate and transfer hook to info with the issuer named", () => {
    expect(permanentDelegateRule(pyusd)).toMatchObject({ severity: "info", detail: text });
    expect(transferHookRule(pyusd)).toMatchObject({ severity: "info", detail: text });
  });

  it("gives PYUSD no critical or warning signal from its own controls", () => {
    const signals = evaluateRules({ mint: pyusd, market: healthyMarket(), holders: null });
    expect(signals.every((s) => s.severity === "info")).toBe(true);
    expect(computeVerdict(signals)).toBe("looks_ok");
  });

  it("keeps them critical / warn for any other token", () => {
    const other = { ...pyusd, mint: "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi" };
    expect(permanentDelegateRule(other)?.severity).toBe("critical");
    expect(transferHookRule(other)?.severity).toBe("warn");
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
