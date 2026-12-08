import type { TokenMarket } from "@/lib/coingecko/market";
import type { MintSecurity } from "@/lib/solana/mint";

export const MINT = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";
export const AUTHORITY = "62GjCVmrEgsR3QPd634C6bRppZCx9oxwfg1jyAVqA97L";

/** A mint with both authorities revoked and no extensions: no rule should fire. */
export function cleanMint(overrides: Partial<MintSecurity> = {}): MintSecurity {
  return {
    status: "ok",
    mint: MINT,
    tokenProgram: "spl-token",
    isToken2022: false,
    mintAuthority: null,
    freezeAuthority: null,
    decimals: 6,
    supply: "1000000000000000",
    extensions: [],
    transferFee: null,
    ...overrides,
  };
}

/** A listed market with healthy numbers: no rule should fire. */
export function healthyMarket(overrides: Partial<TokenMarket> = {}): TokenMarket {
  return {
    status: "listed",
    token: { name: "Test Token", symbol: "TEST" },
    totalLiquidityUsd: 250_000,
    volume24hUsd: 100_000,
    liquidityScope: "all_pools",
    oldestPoolAgeDays: 120,
    allPoolsSeen: true,
    implausiblePools: 0,
    pools: [],
    skippedPools: 0,
    ...overrides,
  };
}
