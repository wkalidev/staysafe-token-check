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

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export type MintSecurity = {
  status: "ok";
  mint: string;
  tokenProgram: "spl-token" | "spl-token-2022";
  /** Token-2022 mints can carry extensions (transfer hooks, fees, permanent delegate...) worth a closer look. */
  isToken2022: boolean;
  /** null = revoked: nobody can mint more supply. */
  mintAuthority: string | null;
  /** null = revoked: nobody can freeze holder accounts. */
  freezeAuthority: string | null;
  decimals: number;
  /** Raw supply in base units, as a decimal string (safe to serialise). */
  supply: string;
  /** Token-2022 extension names, e.g. "transferFeeConfig", "permanentDelegate". Empty for SPL Token. */
  extensions: string[];
};

export type MintSecurityResult =
  | MintSecurity
  | { status: "not_found" }
  | { status: "not_a_mint"; owner: string };

const AccountSchema = z
  .object({
    owner: z.string(),
    data: z.unknown(),
  })
  .nullable();

// First pass: is this a parsed mint at all? (A token *account* also belongs to the token programs.)
const ParsedTypeSchema = z.object({ parsed: z.object({ type: z.string() }) });

const MintDataSchema = z.object({
  parsed: z.object({
    type: z.literal("mint"),
    info: z.object({
      // Present as null when revoked; a missing key is treated as a bad payload, not "revoked".
      mintAuthority: solanaAddress.nullable(),
      freezeAuthority: solanaAddress.nullable(),
      decimals: integerLike.pipe(z.number().max(255)),
      supply: rawAmount,
      isInitialized: z.boolean(),
      extensions: z.array(z.object({ extension: z.string() })).optional(),
    }),
  }),
});

/** Reads the mint account (jsonParsed) and reports authorities, decimals, supply and program. */
export async function getMintSecurity(
  mint: string,
  rpc: TokenCheckRpc = getSolanaRpc(),
): Promise<MintSecurityResult> {
  const mintAddress = parseMintAddress(mint);
  if (!mintAddress) throw new TypeError("getMintSecurity: invalid mint address");

  const response = await sendWithTimeout(
    "getAccountInfo",
    rpc.getAccountInfo(address(mintAddress), { encoding: "jsonParsed" }),
  );
  const account = parseRpc("getAccountInfo", AccountSchema, response.value);
  if (!account) return { status: "not_found" };

  const isToken2022 = account.owner === TOKEN_2022_PROGRAM_ID;
  if (!isToken2022 && account.owner !== TOKEN_PROGRAM_ID) {
    return { status: "not_a_mint", owner: account.owner };
  }

  const kind = ParsedTypeSchema.safeParse(account.data);
  if (!kind.success || kind.data.parsed.type !== "mint") {
    return { status: "not_a_mint", owner: account.owner };
  }

  const { info } = parseRpc("getAccountInfo", MintDataSchema, account.data).parsed;
  return {
    status: "ok",
    mint: mintAddress,
    tokenProgram: isToken2022 ? "spl-token-2022" : "spl-token",
    isToken2022,
    mintAuthority: info.mintAuthority,
    freezeAuthority: info.freezeAuthority,
    decimals: info.decimals,
    supply: info.supply,
    extensions: (info.extensions ?? []).map((e) => e.extension),
  };
}
