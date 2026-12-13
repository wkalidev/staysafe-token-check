import type { TokenMarket, TokenMarketResult } from "@/lib/coingecko/market";
import type { MintSecurity, TransferFee } from "@/lib/solana/mint";
import { extensionRules } from "./extensions";
import { CATEGORY_TEXT, detectImpersonation } from "./impersonation";
import { bridgeOf, copiedAsset, type Bridge } from "./known-assets";
import { establishedToken, type EstablishedToken } from "./established";
import { regulatedIssuer } from "./regulated";
import type { Severity, Signal, SignalId, Verdict } from "./types";

// Pure rules: no I/O, no clock. Tune risk levels here only.
export const THRESHOLDS = {
  /** Total USD liquidity across the top pools. Below `warn` -> warn, below `critical` -> critical. */
  liquidityUsd: { warn: 10_000, critical: 1_000 },
  /**
   * A pool claiming at least `minReserveUsd` is ignored when its reserve is more than `maxReserveToVolume`
   * times its 24h volume. Spam pools pair a token with a fake-priced coin to claim billions on little trading
   * (seen on USDC: 198x to 63,000x); real pools measured 0.1x to ~180x, the high end being idle pools.
   */
  poolPlausibility: { minReserveUsd: 10_000, maxReserveToVolume: 100 },
  /**
   * Token-2022 transfer fee. Any fee -> warn; at or above `criticalBps`, or a scheduled increase -> critical.
   * A fee config authority that is still set -> warn; critical when one transfer can also be charged at
   * least `uncappedMaxFeePctOfSupply` percent of supply (the max fee is a token amount, so it is compared to supply).
   */
  transferFee: { criticalBps: 500, uncappedMaxFeePctOfSupply: 10 },
  /** Oldest pool younger than this many days -> warn. */
  minPoolAgeDays: 2,
  /** 24h volume / liquidity above this -> warn (possible wash trading). */
  maxVolumeToLiquidity: 10,
  /** Top 10 share of supply in percent. Above `warn` -> warn, above `critical` -> critical. */
  top10SharePct: { warn: 50, critical: 80 },
  /** Warnings needed (without any critical) for a "caution" verdict. */
  warningsForCaution: 2,
  /** How long checkToken caches a result per mint, in ms. `partial` applies when any source failed. */
  cacheTtlMs: { full: 60_000, partial: 15_000 },
} as const;

export type HolderSnapshot = {
  /** "coingecko" = owner wallets; "rpc" = raw token accounts (LP vaults and exchanges included). */
  source: "coingecko" | "rpc";
  top10Share: number;
  /**
   * CoinGecko only: top 10 share without infrastructure (holders labelled "LP" and, when `ownersChecked`,
   * addresses owned by a known DEX/perps program). Unlabelled wallets and unknown programs always count.
   * null for the RPC source.
   */
  otherShare: number | null;
  /** True when on-chain ownership was checked; false = only CoinGecko's "LP" labels were used. */
  ownersChecked: boolean;
};

/** A snapshot with, when known, the rows behind it: used only to recognise documented project wallets. */
export type HolderInput = HolderSnapshot & {
  holders?: readonly { address: string; percentage: number; infrastructure: boolean }[];
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const pct = (n: number) => `${Number(n.toFixed(2))}%`;

/** Each authority signal of a regulated stablecoin describes its own power. */
export function regulatedDetail(issuer: string, power: "mint" | "freeze"): string {
  return power === "mint"
    ? `${issuer} (regulated issuer) can create new tokens, as it does when it issues them against new deposits.`
    : `${issuer} (regulated issuer) can freeze any holder's balance, for example under sanctions or a court order.`;
}

export function bridgeDetail(bridge: Bridge, power: "Mint" | "Freeze"): string {
  return `${power} authority held by the ${bridge.name} bridge, which mints this token against deposits on another chain. You rely on the bridge's security.`;
}

/**
 * The bridge of a listed bridged mint, only when the authority is exactly the bridge's own account.
 * Anything else (a changed or unknown authority, or one the bridge does not keep) stays critical.
 */
function holdingBridge(mint: MintSecurity, power: "mint" | "freeze"): Bridge | null {
  const bridge = bridgeOf(mint.mint);
  if (!bridge) return null;
  const expected = power === "mint" ? bridge.mintAuthority : bridge.freezeAuthority;
  const actual = power === "mint" ? mint.mintAuthority : mint.freezeAuthority;
  return expected !== null && actual === expected ? bridge : null;
}

/** The established project, only when the mint authority is exactly the account it documents. */
function holdingProject(mint: MintSecurity): EstablishedToken | null {
  const project = establishedToken(mint.mint);
  return project?.mintAuthority && project.mintAuthority.address === mint.mintAuthority ? project : null;
}

export function mintAuthorityRule(mint: MintSecurity): Signal | null {
  if (mint.mintAuthority === null) return null;
  const project = holdingProject(mint);
  if (project?.mintAuthority) {
    return {
      id: "mint_authority_active",
      severity: "info",
      label: `Mint authority held by the ${project.project} treasury`,
      detail: `${project.mintAuthority.holder} can still create new ${project.symbol}. That is a governance decision, not a single developer's switch, but it is a power you rely on ${project.project} not to misuse.`,
    };
  }
  const regulated = regulatedIssuer(mint.mint);
  if (regulated) {
    return {
      id: "mint_authority_active",
      severity: "info",
      label: `Mint authority held by ${regulated.issuer} (regulated issuer)`,
      detail: regulatedDetail(regulated.issuer, "mint"),
    };
  }
  const bridge = holdingBridge(mint, "mint");
  if (bridge) {
    return {
      id: "mint_authority_active",
      severity: "info",
      label: `Mint authority held by the ${bridge.name} bridge`,
      detail: bridgeDetail(bridge, "Mint"),
    };
  }
  return {
    id: "mint_authority_active",
    severity: "critical",
    label: "Mint authority is active",
    detail: "An account can still create new tokens, which can dilute every holder.",
  };
}

export function freezeAuthorityRule(mint: MintSecurity): Signal | null {
  if (mint.freezeAuthority === null) return null;
  const regulated = regulatedIssuer(mint.mint);
  if (regulated) {
    return {
      id: "freeze_authority_active",
      severity: "info",
      label: `Freeze authority held by ${regulated.issuer} (regulated issuer)`,
      detail: regulatedDetail(regulated.issuer, "freeze"),
    };
  }
  const bridge = holdingBridge(mint, "freeze");
  if (bridge) {
    return {
      id: "freeze_authority_active",
      severity: "info",
      label: `Freeze authority held by the ${bridge.name} bridge`,
      detail: bridgeDetail(bridge, "Freeze"),
    };
  }
  return {
    id: "freeze_authority_active",
    severity: "critical",
    label: "Freeze authority is active",
    detail:
      "An account can freeze holder balances so they cannot be sold or moved. Some regulated stablecoins keep this on purpose.",
  };
}

/**
 * Text for the Token-2022 control extensions of a regulated stablecoin, naming only those it actually has.
 * PYUSD has both: "Paxos (regulated issuer) holds a permanent delegate and a transfer hook: ...".
 */
function regulatedExtensionsDetail(issuer: string, mint: MintSecurity): string {
  const held = [
    mint.extensions.includes("permanentDelegate") ? "a permanent delegate" : null,
    mint.extensions.includes("transferHook") ? "a transfer hook" : null,
  ].filter((x): x is string => x !== null);
  return `${issuer} (regulated issuer) holds ${held.join(" and ")}: they can move or block funds, e.g. for compliance.`;
}

export function permanentDelegateRule(mint: MintSecurity): Signal | null {
  if (!mint.isToken2022 || !mint.extensions.includes("permanentDelegate")) return null;
  const regulated = regulatedIssuer(mint.mint);
  if (regulated) {
    return {
      id: "permanent_delegate",
      severity: "info",
      label: `Permanent delegate held by ${regulated.issuer} (regulated issuer)`,
      detail: regulatedExtensionsDetail(regulated.issuer, mint),
    };
  }
  return {
    id: "permanent_delegate",
    severity: "critical",
    label: "Token-2022 permanent delegate is set",
    detail: "A delegate can transfer or burn tokens from any holder's account at any time.",
  };
}

export function transferHookRule(mint: MintSecurity): Signal | null {
  if (!mint.isToken2022 || !mint.extensions.includes("transferHook")) return null;
  const regulated = regulatedIssuer(mint.mint);
  if (regulated) {
    return {
      id: "transfer_hook",
      severity: "info",
      label: `Transfer hook held by ${regulated.issuer} (regulated issuer)`,
      detail: regulatedExtensionsDetail(regulated.issuer, mint),
    };
  }
  return {
    id: "transfer_hook",
    severity: "warn",
    label: "Token-2022 transfer hook is set",
    detail: "Every transfer runs a custom program, which can be changed to block or tax sells.",
  };
}

const bpsPct = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;

/** Largest per-transfer max fee as a percent of supply; Infinity when supply is 0. */
export function maxFeePctOfSupply(fee: TransferFee, supply: string): number {
  const maxFee = BigInt(fee.olderMaximumFee) > BigInt(fee.newerMaximumFee) ? fee.olderMaximumFee : fee.newerMaximumFee;
  const total = BigInt(supply);
  if (total === 0n) return BigInt(maxFee) > 0n ? Number.POSITIVE_INFINITY : 0;
  return Number((BigInt(maxFee) * 1_000_000n) / total) / 10_000;
}

/**
 * The fee charged on every transfer. Without the current epoch we cannot tell whether a higher "newer" fee
 * is already live, so a rise counts as scheduled and severity uses the higher of the two.
 */
export function transferFeeRule(mint: MintSecurity): Signal | null {
  const fee = mint.transferFee;
  if (!fee) return null;
  const highest = Math.max(fee.olderBps, fee.newerBps);
  const rising = fee.newerBps > fee.olderBps;
  if (highest === 0) return null;
  const regulated = regulatedIssuer(mint.mint);
  const label = rising
    ? `Transfer fee: rising from ${bpsPct(fee.olderBps)} to ${bpsPct(fee.newerBps)} (from epoch ${fee.newerEpoch})`
    : `Transfer fee: ${bpsPct(highest)} on every transfer`;
  if (regulated) {
    return {
      id: "transfer_fee",
      severity: "info",
      label,
      detail: `Set by ${regulated.issuer} (regulated issuer). Part of every transfer is withheld as a fee.`,
    };
  }
  const critical = rising || highest >= THRESHOLDS.transferFee.criticalBps;
  return {
    id: "transfer_fee",
    severity: critical ? "critical" : "warn",
    label,
    detail: rising
      ? "A higher fee is scheduled: every sell and transfer will lose more to the fee."
      : "Part of every transfer, sells included, is withheld as a fee.",
  };
}

export function transferFeeAuthorityRule(mint: MintSecurity): Signal | null {
  const fee = mint.transferFee;
  if (!fee || fee.configAuthority === null) return null;
  const regulated = regulatedIssuer(mint.mint);
  if (regulated) {
    return {
      id: "transfer_fee_authority",
      severity: "info",
      label: `The fee can still be changed by ${regulated.issuer} (regulated issuer)`,
      detail: `${regulated.issuer} holds the transfer fee authority and can set a fee on every transfer.`,
    };
  }
  const uncapped = maxFeePctOfSupply(fee, mint.supply) >= THRESHOLDS.transferFee.uncappedMaxFeePctOfSupply;
  return {
    id: "transfer_fee_authority",
    severity: uncapped ? "critical" : "warn",
    label: `The fee can still be changed by ${fee.configAuthority}`,
    detail: uncapped
      ? `The maximum fee per transfer is at least ${THRESHOLDS.transferFee.uncappedMaxFeePctOfSupply}% of supply, so in practice it is uncapped: the fee could be raised to block sells.`
      : "This account can raise the transfer fee at any time.",
  };
}

export function liquidityRule(market: TokenMarket): Signal | null {
  const { liquidityUsd } = THRESHOLDS;
  const value = market.totalLiquidityUsd;
  if (value >= liquidityUsd.warn) return null;
  const severity: Severity = value < liquidityUsd.critical ? "critical" : "warn";
  return {
    id: "low_liquidity",
    severity,
    label: `Total liquidity is ${usd.format(value)}`,
    detail: `Below ${usd.format(severity === "critical" ? liquidityUsd.critical : liquidityUsd.warn)}. Small pools are easy to drain and prices move sharply on small trades.`,
  };
}

/**
 * Only warns when every pool was seen: then the oldest pool we saw is the token's oldest pool.
 * With more pools than one page we only know the most traded ones; if those are all new, that is
 * reported as info, because an older pool may exist further down the list.
 */
export function poolAgeRule(market: TokenMarket): Signal | null {
  const age = market.oldestPoolAgeDays;
  const min = THRESHOLDS.minPoolAgeDays;
  if (age === null || age >= min) return null;
  if (!market.allPoolsSeen) {
    return {
      id: "new_pool",
      severity: "info",
      label: `The most traded pools are all under ${min} days old`,
      detail: "This token has more pools than we can list, so its oldest pool could not be checked.",
    };
  }
  return {
    id: "new_pool",
    severity: "warn",
    label: age === 0 ? "Oldest pool was created less than a day ago" : `Oldest pool is ${age} day${age === 1 ? "" : "s"} old`,
    detail: `Pools younger than ${min} days have little trading history.`,
  };
}

/**
 * Pools left out of the liquidity figure because they claim far more reserves than their trading supports.
 * Warn when every pool was seen and the ignored pools claim more than the real ones hold: most of the
 * token's own liquidity looks fake. Otherwise info (large tokens attract spam pools they don't control).
 */
export function implausiblePoolsRule(market: TokenMarket): Signal | null {
  const ignored = market.pools.filter((p) => p.implausibleReserve);
  if (ignored.length === 0) return null;
  const claimed = ignored.reduce((acc, p) => acc + (p.liquidityUsd ?? 0), 0);
  const real = market.pools.filter((p) => !p.implausibleReserve).reduce((acc, p) => acc + (p.liquidityUsd ?? 0), 0);
  const mostlyFake = market.allPoolsSeen && claimed > real;
  return {
    id: "implausible_pools",
    severity: mostlyFake ? "warn" : "info",
    label: `${ignored.length} pool${ignored.length === 1 ? "" : "s"} ignored: ${usd.format(claimed)} claimed on little trading`,
    detail: mostlyFake
      ? "Most of the liquidity shown for this token sits in pools with almost no trading, a common way to fake liquidity. Those pools are left out of the figure above."
      : `Reserves above ${THRESHOLDS.poolPlausibility.maxReserveToVolume}x the 24h volume usually come from a fake-priced token in the pair. They are left out of the liquidity figure.`,
  };
}

export function volumeToLiquidityRule(market: TokenMarket): Signal | null {
  if (market.totalLiquidityUsd <= 0) return null; // covered by liquidityRule
  const ratio = market.volume24hUsd / market.totalLiquidityUsd;
  if (ratio <= THRESHOLDS.maxVolumeToLiquidity) return null;
  return {
    id: "high_volume_to_liquidity",
    severity: "warn",
    label: `24h volume is ${Number(ratio.toFixed(1))}x the liquidity`,
    detail: `Above ${THRESHOLDS.maxVolumeToLiquidity}x. Volume this high relative to liquidity can be a sign of wash trading.`,
  };
}

/**
 * CoinGecko source: measured on the top 10 minus infrastructure (pools and known DEX/perps program accounts),
 * so an unlabelled dev wallet always counts. For allowlisted regulated issuers the signal is capped at
 * warn: their top wallets are often the issuer's treasury, which we cannot verify, so we never say so.
 */
export function holderConcentrationRule(holders: HolderInput, mintAddress?: string): Signal | null {
  const { warn, critical } = THRESHOLDS.top10SharePct;

  const project = mintAddress ? establishedToken(mintAddress) : null;
  if (project && holders.holders) {
    const share = holders.source === "coingecko" ? (holders.otherShare ?? holders.top10Share) : holders.top10Share;
    const documented = new Set(project.wallets.map((w) => w.address));
    const inProjectWallets = holders.holders
      .filter((h) => !h.infrastructure && documented.has(h.address))
      .reduce((sum, h) => sum + h.percentage, 0);
    const rest = share - inProjectWallets;
    // Only the documented wallets are left out; if anyone else still holds too much, the usual rule applies.
    if (share > warn && inProjectWallets > 0 && rest <= warn) {
      return {
        id: "holder_concentration",
        severity: "info",
        label: `${pct(inProjectWallets)} of supply sits in documented ${project.project} wallets`,
        detail: `The top 10 hold ${pct(share)}. ${project.holdersSummary} The other top holders own ${pct(Math.max(0, rest))}.`,
      };
    }
  }

  if (holders.source === "coingecko") {
    const share = holders.otherShare ?? holders.top10Share;
    if (share <= warn) return null;
    const excluded = holders.ownersChecked ? "pools and programs" : "labelled pools";
    const regulated = mintAddress ? regulatedIssuer(mintAddress) : null;
    if (regulated) {
      return {
        id: "holder_concentration",
        severity: "warn",
        label: `Top wallets hold ${pct(share)} of supply`,
        detail: `Top wallets hold ${pct(share)}. For a regulated stablecoin this is often the issuer's treasury, but we can't verify who holds these wallets.`,
      };
    }
    const base: Severity = share > critical ? "critical" : "warn";
    return {
      id: "holder_concentration",
      severity: base,
      label: `Top 10 holders own ${pct(share)} of supply, excluding ${excluded}`,
      detail:
        `Above ${base === "critical" ? critical : warn}%. A few wallets can move the price a lot by selling.` +
        (holders.ownersChecked
          ? ""
          : " On-chain ownership could not be checked, so only pools labelled by CoinGecko were left out."),
    };
  }

  const share = holders.top10Share;
  if (share <= warn) return null;
  const base: Severity = share > critical ? "critical" : "warn";
  // Token accounts, not owners: LP vaults, exchanges and burn accounts inflate the number,
  // so the evidence is weaker and severity drops one step.
  return {
    id: "holder_concentration",
    severity: base === "critical" ? "warn" : "info",
    label: `Top 10 token accounts hold ${pct(share)} of supply`,
    detail:
      "Measured per token account, not per wallet. Liquidity pool and exchange accounts are included and can inflate this figure.",
  };
}

/** The name or symbol of a well-known asset on a mint that is not one of its official ones (see known-assets.ts). */
export function copycatNameRule(market: TokenMarket, mintAddress: string): Signal | null {
  if (!market.token) return null;
  const asset = copiedAsset(mintAddress, market.token);
  if (!asset) return null;
  const official =
    asset.official.length === 0
      ? `${asset.asset} has no official token on Solana, so any token using its name there is a copy.`
      : `This address is not one of the official Solana mints of ${asset.asset}.`;
  return {
    id: "copycat_name",
    severity: "warn",
    label: "Uses the name of a known asset, but this is not its official mint",
    detail: `${official} Copies borrow a famous name to look legitimate.`,
  };
}

export const IMPERSONATION_LABEL = "Name copies a well-known person/brand — common scam pattern";

/**
 * A name or symbol borrowing a famous person, brand, major token or exchange (see impersonation-terms.ts), or
 * mixing look-alike letters from other alphabets. Skipped when copycatNameRule already fired, which says it
 * more precisely. computeVerdict never lets this read as clear.
 */
export function impersonationRule(market: TokenMarket, mintAddress: string): Signal | null {
  if (!market.token || copiedAsset(mintAddress, market.token)) return null;
  const found = detectImpersonation(mintAddress, market.token);
  if (!found) return null;
  if (found.kind === "mixed_script") {
    return {
      id: "impersonation",
      severity: "warn",
      label: "Name mixes look-alike letters from different alphabets",
      detail:
        "A word in the name or symbol mixes Latin letters with Cyrillic or Greek ones that look the same, a common trick to pass a token off as a famous one.",
    };
  }
  const { term, lookalike } = found;
  return {
    id: "impersonation",
    severity: "warn",
    label: IMPERSONATION_LABEL,
    detail:
      `The name or symbol uses ${term.display} (${CATEGORY_TEXT[term.category]}), but this is not an official token of theirs. ` +
      "Scam tokens borrow famous names to look official or connected." +
      (lookalike ? " It also uses look-alike letters from another alphabet." : ""),
  };
}

export function notListedRule(market: TokenMarketResult): Signal | null {
  if (market.status !== "not_listed") return null;
  return {
    id: "not_listed",
    severity: "info",
    label: "No pools found on CoinGecko",
    detail: "Liquidity, volume and pool age could not be checked.",
  };
}

export type RuleInput = {
  /** The mint address checked; needed by rules that compare it to known mints even when mint data is missing. */
  address?: string;
  mint: MintSecurity | null;
  market: TokenMarketResult | null;
  holders: HolderInput | null;
};

/** Runs every rule on the data that is available. Missing inputs simply skip their rules. */
export function evaluateRules({ address, mint, market, holders }: RuleInput): Signal[] {
  const mintAddress = address ?? mint?.mint;
  const results: (Signal | null)[] = [];
  if (mint) {
    results.push(
      mintAuthorityRule(mint),
      freezeAuthorityRule(mint),
      permanentDelegateRule(mint),
      transferHookRule(mint),
      transferFeeRule(mint),
      transferFeeAuthorityRule(mint),
      ...extensionRules(mint),
    );
  }
  if (market) {
    results.push(notListedRule(market));
    if (market.status === "listed") {
      results.push(liquidityRule(market), implausiblePoolsRule(market), poolAgeRule(market), volumeToLiquidityRule(market));
      if (mintAddress) results.push(copycatNameRule(market, mintAddress), impersonationRule(market, mintAddress));
    }
  }
  if (holders) results.push(holderConcentrationRule(holders, mint?.mint));
  return results.filter((s): s is Signal => s !== null);
}

/**
 * Holders could not be checked (CoinGecko has none yet and the on-chain lookup failed) on a token whose
 * oldest pool is less than a day old: that is exactly when a single wallet holding most of the supply is
 * likely, so the check must not read as clear. computeVerdict makes this at least "caution".
 */
export function holdersUncheckedRule(market: TokenMarketResult | null, holdersChecked: boolean): Signal | null {
  if (holdersChecked || market?.status !== "listed") return null;
  if (market.oldestPoolAgeDays === null || market.oldestPoolAgeDays >= 1) return null;
  return {
    id: "holders_unchecked",
    severity: "warn",
    label: "Holders could not be checked on a pool less than a day old",
    detail:
      "We could not see who holds this token, and its pool is brand new. New tokens are often held mostly by their creator. Check the holders on an explorer before buying.",
  };
}

/**
 * Warnings that are enough on their own for "caution": each one means the token can never read as clear.
 * holders_unchecked: too new to judge without its holders. unknown_extension: a Token-2022 extension we
 * cannot evaluate. copycat_name and impersonation: a borrowed famous name is a scam pattern on its own.
 */
export const CAUTION_ON_ITS_OWN: ReadonlySet<SignalId> = new Set([
  "holders_unchecked",
  "unknown_extension",
  "copycat_name",
  "impersonation",
]);

/**
 * Evidence escalates, missing data never clears:
 * any critical -> high_risk; enough warnings, or one that forces it -> caution; missing core data -> unknown;
 * else looks_ok.
 */
export function computeVerdict(signals: Signal[], options: { coreDataMissing?: boolean } = {}): Verdict {
  if (signals.some((s) => s.severity === "critical")) return "high_risk";
  const warnings = signals.filter((s) => s.severity === "warn").length;
  if (warnings >= THRESHOLDS.warningsForCaution) return "caution";
  if (signals.some((s) => s.severity === "warn" && CAUTION_ON_ITS_OWN.has(s.id))) return "caution";
  if (options.coreDataMissing) return "unknown";
  return "looks_ok";
}
