import { describe, expect, it } from "vitest";
import {
  THRESHOLDS,
  computeVerdict,
  evaluateRules,
  freezeAuthorityRule,
  holderConcentrationRule,
  liquidityRule,
  mintAuthorityRule,
  notListedRule,
  permanentDelegateRule,
  poolAgeRule,
  transferHookRule,
  volumeToLiquidityRule,
} from "@/lib/score/rules";
import { VERDICT_TEXT, type Signal } from "@/lib/score/types";
import { AUTHORITY, cgHolders, cleanMint, healthyMarket, rpcSnapshot } from "./factories";

const severityOf = (s: Signal | null) => s?.severity ?? null;

describe("mintAuthorityRule", () => {
  it("is silent when revoked", () => {
    expect(mintAuthorityRule(cleanMint())).toBeNull();
  });
  it("is critical when active", () => {
    const s = mintAuthorityRule(cleanMint({ mintAuthority: AUTHORITY }));
    expect(s).toMatchObject({ id: "mint_authority_active", severity: "critical", label: "Mint authority is active" });
  });
});

describe("freezeAuthorityRule", () => {
  it("is silent when revoked", () => {
    expect(freezeAuthorityRule(cleanMint())).toBeNull();
  });
  it("is critical when active", () => {
    const s = freezeAuthorityRule(cleanMint({ freezeAuthority: AUTHORITY }));
    expect(s).toMatchObject({ id: "freeze_authority_active", severity: "critical", label: "Freeze authority is active" });
  });
});

describe("Token-2022 extension rules", () => {
  const t22 = (extensions: string[]) =>
    cleanMint({ isToken2022: true, tokenProgram: "spl-token-2022", extensions });

  it("permanent delegate is critical", () => {
    expect(severityOf(permanentDelegateRule(t22(["permanentDelegate"])))).toBe("critical");
  });
  it("transfer hook is a warning", () => {
    expect(severityOf(transferHookRule(t22(["transferHook"])))).toBe("warn");
  });
  it("other extensions are ignored", () => {
    const mint = t22(["tokenMetadata", "metadataPointer", "transferFeeConfig"]);
    expect(permanentDelegateRule(mint)).toBeNull();
    expect(transferHookRule(mint)).toBeNull();
  });
  it("only applies to Token-2022 mints", () => {
    const classic = cleanMint({ extensions: ["permanentDelegate", "transferHook"] });
    expect(permanentDelegateRule(classic)).toBeNull();
    expect(transferHookRule(classic)).toBeNull();
  });
});

describe("liquidityRule", () => {
  const { warn, critical } = THRESHOLDS.liquidityUsd;
  it.each([
    [warn + 1, null],
    [warn, null],
    [warn - 0.01, "warn"],
    [critical, "warn"],
    [critical - 0.01, "critical"],
    [0, "critical"],
  ])("liquidity %d -> %s", (value, expected) => {
    expect(severityOf(liquidityRule(healthyMarket({ totalLiquidityUsd: value })))).toBe(expected);
  });
  it("states the amount as a fact", () => {
    expect(liquidityRule(healthyMarket({ totalLiquidityUsd: 4321.4 }))?.label).toBe("Total liquidity is $4,321");
  });
});

describe("poolAgeRule", () => {
  it.each([
    [null, null],
    [THRESHOLDS.minPoolAgeDays + 1, null],
    [THRESHOLDS.minPoolAgeDays, null],
    [THRESHOLDS.minPoolAgeDays - 1, "warn"],
    [0, "warn"],
  ])("age %s days -> %s", (age, expected) => {
    expect(severityOf(poolAgeRule(healthyMarket({ oldestPoolAgeDays: age })))).toBe(expected);
  });
  it("words a same-day pool clearly", () => {
    expect(poolAgeRule(healthyMarket({ oldestPoolAgeDays: 0 }))?.label).toBe(
      "Oldest pool was created less than a day ago",
    );
    expect(poolAgeRule(healthyMarket({ oldestPoolAgeDays: 1 }))?.label).toBe("Oldest pool is 1 day old");
  });
});

describe("volumeToLiquidityRule", () => {
  const max = THRESHOLDS.maxVolumeToLiquidity;
  it.each([
    [max * 10_000 - 1, null],
    [max * 10_000, null],
    [max * 10_000 + 1, "warn"],
  ])("volume %d on $10k liquidity -> %s", (volume, expected) => {
    const market = healthyMarket({ totalLiquidityUsd: 10_000, volume24hUsd: volume });
    expect(severityOf(volumeToLiquidityRule(market))).toBe(expected);
  });
  it("does not divide by zero liquidity", () => {
    expect(volumeToLiquidityRule(healthyMarket({ totalLiquidityUsd: 0, volume24hUsd: 5_000 }))).toBeNull();
  });
});

describe("holderConcentrationRule", () => {
  const { warn, critical } = THRESHOLDS.top10SharePct;

  it.each([
    [warn - 0.01, null],
    [warn, null],
    [warn + 0.01, "warn"],
    [critical, "warn"],
    [critical + 0.01, "critical"],
    [100, "critical"],
  ])("CoinGecko owners %d%% -> %s", (share, expected) => {
    expect(severityOf(holderConcentrationRule(cgHolders(share)))).toBe(expected);
  });

  it.each([
    [warn, null],
    [warn + 0.01, "info"],
    [critical, "info"],
    [critical + 0.01, "warn"],
  ])("RPC token accounts %d%% -> %s (one step lower)", (share, expected) => {
    expect(severityOf(holderConcentrationRule(rpcSnapshot(share)))).toBe(expected);
  });

  it("says when the figure is per token account and may include LP accounts", () => {
    const s = holderConcentrationRule(rpcSnapshot(90));
    expect(s?.label).toBe("Top 10 token accounts hold 90% of supply");
    expect(s?.detail).toMatch(/Liquidity pool/);
  });
});

describe("notListedRule", () => {
  it("is info when not listed", () => {
    expect(severityOf(notListedRule({ status: "not_listed" }))).toBe("info");
  });
  it("is silent when listed", () => {
    expect(notListedRule(healthyMarket())).toBeNull();
  });
});

describe("evaluateRules", () => {
  it("returns nothing for a clean, liquid, old token", () => {
    expect(
      evaluateRules({ mint: cleanMint(), market: healthyMarket(), holders: cgHolders(20) }),
    ).toEqual([]);
  });

  it("skips market rules when the token is not listed", () => {
    const ids = evaluateRules({ mint: cleanMint(), market: { status: "not_listed" }, holders: null }).map((s) => s.id);
    expect(ids).toEqual(["not_listed"]);
  });

  it("runs mint rules when market data is missing", () => {
    const ids = evaluateRules({ mint: cleanMint({ mintAuthority: AUTHORITY }), market: null, holders: null }).map(
      (s) => s.id,
    );
    expect(ids).toEqual(["mint_authority_active"]);
  });
});

describe("computeVerdict", () => {
  const sig = (severity: Signal["severity"]): Signal => ({ id: "new_pool", severity, label: "x", detail: "x" });

  it.each([
    [[], "looks_ok"],
    [[sig("info"), sig("info"), sig("info")], "looks_ok"],
    [[sig("warn")], "looks_ok"],
    [[sig("warn"), sig("warn")], "caution"],
    [[sig("warn"), sig("info")], "looks_ok"],
    [[sig("critical")], "high_risk"],
    [[sig("critical"), sig("warn"), sig("warn")], "high_risk"],
  ] as const)("%j -> %s", (signals, expected) => {
    expect(computeVerdict([...signals])).toBe(expected);
  });

  it("missing core data gives unknown instead of looks_ok", () => {
    expect(computeVerdict([], { coreDataMissing: true })).toBe("unknown");
    expect(computeVerdict([sig("warn")], { coreDataMissing: true })).toBe("unknown");
  });

  it("evidence still wins over missing data", () => {
    expect(computeVerdict([sig("critical")], { coreDataMissing: true })).toBe("high_risk");
    expect(computeVerdict([sig("warn"), sig("warn")], { coreDataMissing: true })).toBe("caution");
  });
});

describe("wording", () => {
  const BANNED = /\b(safe|safety|secure|guarantee[sd]?|trust(ed|worthy)?|legit|scam[- ]?free|risk[- ]?free)\b/i;

  it("no signal label or detail promises safety", () => {
    const t22 = cleanMint({
      isToken2022: true,
      mintAuthority: AUTHORITY,
      freezeAuthority: AUTHORITY,
      extensions: ["permanentDelegate", "transferHook"],
    });
    const signals = [
      ...evaluateRules({
        mint: t22,
        market: healthyMarket({ totalLiquidityUsd: 500, volume24hUsd: 50_000, oldestPoolAgeDays: 0 }),
        holders: cgHolders(95),
      }),
      ...evaluateRules({ mint: null, market: { status: "not_listed" }, holders: rpcSnapshot(95) }),
    ];
    expect(signals.length).toBeGreaterThanOrEqual(9);
    for (const s of signals) {
      expect(s.label).not.toMatch(BANNED);
      expect(s.detail).not.toMatch(BANNED);
    }
  });

  it("verdict texts never read as a guarantee", () => {
    // "not a guarantee" is the one allowed use of the word: it says the opposite of a promise.
    const NEGATED = /\(not a guarantee\)/g;
    expect(VERDICT_TEXT.looks_ok.title).toBe("No major red flags found (not a guarantee)");
    for (const { title, note } of Object.values(VERDICT_TEXT)) {
      expect(title.replace(NEGATED, "")).not.toMatch(BANNED);
      expect(note).not.toMatch(BANNED);
    }
    expect(VERDICT_TEXT.looks_ok.note).toMatch(/not an audit/);
  });
});
