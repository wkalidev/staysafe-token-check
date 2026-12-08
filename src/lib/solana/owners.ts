import "server-only";
import { address } from "@solana/kit";
import { z } from "zod";
import { getSolanaRpc, parseRpc, sendWithTimeout, type TokenCheckRpc } from "./rpc";

export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";

/**
 * Programs whose accounts are trading infrastructure (pool vaults, perps pools). Only these count as
 * infrastructure: any other program owner is treated as a normal holder, so a dev cannot hide supply
 * in an account owned by a program of their own. Each ID was read on the linked official page.
 */
export const INFRASTRUCTURE_PROGRAMS: Readonly<Record<string, string>> = {
  // https://docs.raydium.io/raydium/protocol/developers/addresses
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM v4",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium CLMM",
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: "Raydium CPMM",
  // https://github.com/orca-so/whirlpools (README: official deployment address)
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca Whirlpool",
  // https://docs.meteora.ag/core-products/dlmm/what-is-dlmm
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora DLMM",
  // https://docs.meteora.ag/legacy-products/damm-v1/what-is-damm-v1
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: "Meteora DAMM v1",
  // https://docs.meteora.ag/core-products/damm-v2/what-is-damm-v2
  cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: "Meteora DAMM v2",
  // https://developers.jup.ag/docs/perps/pool-account.md (program IDL link)
  PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu: "Jupiter Perps",
  // https://github.com/pump-fun/pump-public-docs/blob/main/docs/PUMP_PROGRAM_README.md
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "pump.fun",
  // https://github.com/pump-fun/pump-public-docs/blob/main/docs/PUMP_SWAP_README.md
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap",
  // Jupiter Aggregator v6 is left out: no official page we could read lists its ID, and it routes swaps
  // rather than holding balances.
};

/**
 * "infrastructure": owned by a program in INFRASTRUCTURE_PROGRAMS.
 * "wallet": anything else (System-owned wallets, unknown programs, no account): counts as a normal holder.
 */
export type OwnerKind = "wallet" | "infrastructure";

const AccountsSchema = z.array(z.object({ owner: z.string() }).nullable());

/**
 * Classifies up to 100 addresses with one getMultipleAccounts call (no account data is downloaded).
 * Throws SolanaDataError on timeout (RPC_TIMEOUT_MS), transport or shape failures.
 */
export async function getOwnerKinds(
  addresses: string[],
  rpc: TokenCheckRpc = getSolanaRpc(),
): Promise<Map<string, OwnerKind>> {
  const kinds = new Map<string, OwnerKind>();
  if (addresses.length === 0) return kinds;
  const response = await sendWithTimeout(
    "getMultipleAccounts",
    rpc.getMultipleAccounts(
      addresses.map((a) => address(a)),
      { encoding: "base64", dataSlice: { offset: 0, length: 0 } },
    ),
  );
  const accounts = parseRpc("getMultipleAccounts", AccountsSchema, response.value);
  if (accounts.length !== addresses.length) {
    parseRpc("getMultipleAccounts", z.never(), "length mismatch");
  }
  addresses.forEach((a, i) => {
    const owner = accounts[i]?.owner;
    kinds.set(a, owner && Object.hasOwn(INFRASTRUCTURE_PROGRAMS, owner) ? "infrastructure" : "wallet");
  });
  return kinds;
}
