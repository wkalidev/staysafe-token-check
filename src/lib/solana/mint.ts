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
  /** Raw supply in base units, as a decimal string (safe to serialize). */
  supply: string;
  /** Token-2022 extension names, e.g. "transferFeeConfig", "permanentDelegate". Empty for SPL Token. */
  extensions: string[];
  /** Token-2022 transfer fee config, or null when the mint has no such extension. */
  transferFee: TransferFee | null;
  /**
   * Token-2022 default account state: "frozen" means every new holder account starts frozen.
   * null when the extension is absent, "unreadable" when it is present but its state could not be read.
   */
  defaultAccountState: "frozen" | "initialized" | "unreadable" | null;
  /** Token-2022 pausable extension: true when transfers are paused now; null when absent or unreadable. */
  paused: boolean | null;
};

/**
 * Token-2022 keeps two fees: `older` applies until epoch `newerEpoch`, `newer` from then on.
 * Fees are in basis points (100 = 1%); maximum fees are per transfer, in base units (decimal strings).
 */
export type TransferFee = {
  olderBps: number;
  newerBps: number;
  newerEpoch: number;
  olderMaximumFee: string;
  newerMaximumFee: string;
  /** null = revoked: nobody can change the fee any more. */
  configAuthority: string | null;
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

// u64 amounts arrive as number, bigint or string depending on the RPC client; kept as decimal strings.
const u64String = z
  .union([z.number().int().nonnegative(), z.bigint().nonnegative(), rawAmount])
  .transform((v) => BigInt(v).toString());

const FeeSchema = z.object({
  epoch: integerLike,
  maximumFee: u64String,
  transferFeeBasisPoints: integerLike.pipe(z.number().max(10_000)),
});

const TransferFeeStateSchema = z.object({
  newerTransferFee: FeeSchema,
  olderTransferFee: FeeSchema,
  transferFeeConfigAuthority: solanaAddress.nullable().optional(),
});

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
      extensions: z.array(z.object({ extension: z.string(), state: z.unknown().optional() })).optional(),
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
    transferFee: isToken2022 ? readTransferFee(info.extensions ?? []) : null,
    defaultAccountState: isToken2022 ? readDefaultAccountState(info.extensions ?? []) : null,
    paused: isToken2022 ? readPaused(info.extensions ?? []) : null,
  };
}

type RawExtension = { extension: string; state?: unknown };

const DefaultStateSchema = z.object({ accountState: z.string() });

/** Fail closed: a present but unreadable state is reported as such, and the rules treat it like frozen. */
function readDefaultAccountState(extensions: RawExtension[]): MintSecurity["defaultAccountState"] {
  const ext = extensions.find((e) => e.extension === "defaultAccountState");
  if (!ext) return null;
  const parsed = DefaultStateSchema.safeParse(ext.state);
  if (!parsed.success) return "unreadable";
  const state = parsed.data.accountState.toLowerCase();
  return state === "initialized" ? "initialized" : state === "frozen" ? "frozen" : "unreadable";
}

const PausableSchema = z.object({ paused: z.boolean() });

function readPaused(extensions: RawExtension[]): boolean | null {
  const ext = extensions.find((e) => e.extension === "pausableConfig");
  if (!ext) return null;
  const parsed = PausableSchema.safeParse(ext.state);
  return parsed.success ? parsed.data.paused : null;
}

function readTransferFee(extensions: RawExtension[]): TransferFee | null {
  const ext = extensions.find((e) => e.extension === "transferFeeConfig");
  if (!ext) return null;
  // The extension is there but unreadable: report it as a bad payload rather than "no fee".
  const state = parseRpc("getAccountInfo", TransferFeeStateSchema, ext.state);
  return {
    olderBps: state.olderTransferFee.transferFeeBasisPoints,
    newerBps: state.newerTransferFee.transferFeeBasisPoints,
    newerEpoch: state.newerTransferFee.epoch,
    olderMaximumFee: state.olderTransferFee.maximumFee,
    newerMaximumFee: state.newerTransferFee.maximumFee,
    configAuthority: state.transferFeeConfigAuthority ?? null,
  };
}
