import "server-only";
import { address } from "@solana/kit";
import { z } from "zod";
import { getSolanaRpc, parseRpc, sendWithTimeout, type TokenCheckRpc } from "./rpc";

export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";

/**
 * "program": the address is an account owned by a program other than the System Program (AMM vaults,
 * perps pools, aggregators, bridges...). "wallet": a plain System-owned wallet, or no account at all
 * (e.g. an unfunded PDA or a multisig vault): those always count as ordinary holders.
 */
export type OwnerKind = "wallet" | "program";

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
    kinds.set(a, owner && owner !== SYSTEM_PROGRAM_ID ? "program" : "wallet");
  });
  return kinds;
}
