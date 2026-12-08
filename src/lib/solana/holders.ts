import "server-only";
import { address } from "@solana/kit";
import { z } from "zod";
import { parseMintAddress } from "@/lib/address";
import {
  getSolanaRpc,
  integerLike,
  parseRpc,
  rawAmount,
  sendWithTimeout,
  solanaAddress,
  type TokenCheckRpc,
} from "./rpc";

const TOP_N = 10;

// IMPORTANT: getTokenLargestAccounts returns *token accounts*, not owner wallets.
// - One wallet can own several token accounts, so its real share may be higher than shown.
// - AMM pool vaults, exchange hot wallets, vesting and burn accounts show up as "holders",
//   so a high top10Share is not by itself proof of insider concentration.
// Resolving owners would need one extra getAccountInfo per account; CoinGecko's top_holders
// (see getTokenMarket includeTopHolders) is owner-level and labelled.
export type TokenAccountHolder = {
  /** Token account address (not the owner wallet). */
  tokenAccount: string;
  /** Raw amount in base units, decimal string. */
  amount: string;
  /** Share of total supply, 0..100, 4 decimals. */
  percentage: number;
};

export type TopHolders = {
  holders: TokenAccountHolder[];
  /** Combined share of the top 10 token accounts, 0..100. null when supply is 0. */
  top10Share: number | null;
  supply: string;
  decimals: number;
};

const LargestAccountsSchema = z.array(
  z.object({
    address: solanaAddress,
    amount: rawAmount,
  }),
);

const TokenSupplySchema = z.object({
  amount: rawAmount,
  decimals: integerLike,
});

export async function getTopHolders(
  mint: string,
  rpc: TokenCheckRpc = getSolanaRpc(),
): Promise<TopHolders> {
  const mintAddress = parseMintAddress(mint);
  if (!mintAddress) throw new TypeError("getTopHolders: invalid mint address");
  const key = address(mintAddress);

  const [largest, supplyResponse] = await Promise.all([
    sendWithTimeout("getTokenLargestAccounts", rpc.getTokenLargestAccounts(key)),
    sendWithTimeout("getTokenSupply", rpc.getTokenSupply(key)),
  ]);
  const accounts = parseRpc("getTokenLargestAccounts", LargestAccountsSchema, largest.value);
  const supplyInfo = parseRpc("getTokenSupply", TokenSupplySchema, supplyResponse.value);
  const supply = BigInt(supplyInfo.amount);

  const top = [...accounts]
    .sort((a, b) => compareBigDesc(BigInt(a.amount), BigInt(b.amount)))
    .slice(0, TOP_N);

  const holders = top.map((a) => ({
    tokenAccount: a.address,
    amount: a.amount,
    percentage: shareOf(BigInt(a.amount), supply) ?? 0,
  }));
  const topTotal = top.reduce((acc, a) => acc + BigInt(a.amount), 0n);

  return {
    holders,
    top10Share: shareOf(topTotal, supply),
    supply: supplyInfo.amount,
    decimals: supplyInfo.decimals,
  };
}

/** amount / supply as a percentage with 4 decimals, computed in bigint to avoid precision loss. */
function shareOf(amount: bigint, supply: bigint): number | null {
  if (supply === 0n) return null;
  const scaled = (amount * 1_000_000n) / supply; // percent * 10_000
  return Math.min(100, Number(scaled) / 10_000);
}

function compareBigDesc(a: bigint, b: bigint): number {
  return a === b ? 0 : a > b ? -1 : 1;
}
