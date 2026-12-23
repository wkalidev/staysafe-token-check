import "server-only";
import {
  createSolanaRpc,
  isAddress,
  type GetAccountInfoApi,
  type GetMultipleAccountsApi,
  type GetTokenLargestAccountsApi,
  type GetTokenSupplyApi,
  type Rpc,
} from "@solana/kit";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { breakers } from "@/lib/net/breaker";
import { requestSpan } from "@/lib/observability/spans";

export const RPC_TIMEOUT_MS = 8_000;

/** The read-only methods this app uses. Narrow on purpose: nothing here can send transactions. */
export type TokenCheckRpc = Rpc<
  GetAccountInfoApi & GetMultipleAccountsApi & GetTokenLargestAccountsApi & GetTokenSupplyApi
>;

let cached: TokenCheckRpc | undefined;

export function getSolanaRpc(): TokenCheckRpc {
  cached ??= createSolanaRpc(getEnv().SOLANA_RPC_URL);
  return cached;
}

export type SolanaDataErrorKind = "rpc" | "timeout" | "invalid_response" | "unavailable";

// The RPC URL often embeds a provider API key, so the original error (which may
// quote the URL) is never attached or rethrown.
export class SolanaDataError extends Error {
  override readonly name = "SolanaDataError";

  constructor(
    readonly kind: SolanaDataErrorKind,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Runs one RPC call with a timeout and maps failures to SolanaDataError. Behind a circuit breaker: after
 * repeated failures, calls fail fast with kind "unavailable" until a trial call succeeds.
 */
export function sendWithTimeout<T>(method: string, request: RpcRequest<T>): Promise<T> {
  const attributes = {
    "rpc.method": method,
    "staysafe.provider": "solana_rpc",
    "staysafe.breaker.state": breakers.solanaRpc.state(),
  };
  const kindOf = (err: unknown) => (err instanceof SolanaDataError ? err.kind : "unexpected");
  return requestSpan(`solana ${method}`, attributes, kindOf, () => guardedSend(method, request));
}

type RpcRequest<T> = { send(options?: { abortSignal?: AbortSignal }): Promise<T> };

async function guardedSend<T>(method: string, request: RpcRequest<T>): Promise<T> {
  if (!breakers.solanaRpc.allow()) {
    throw new SolanaDataError("unavailable", `Solana RPC ${method}: temporarily unavailable`);
  }
  const abortSignal = AbortSignal.timeout(RPC_TIMEOUT_MS);
  try {
    const result = await request.send({ abortSignal });
    breakers.solanaRpc.success();
    return result;
  } catch {
    breakers.solanaRpc.failure();
    if (abortSignal.aborted) throw new SolanaDataError("timeout", `Solana RPC ${method}: timed out`);
    throw new SolanaDataError("rpc", `Solana RPC ${method}: request failed`);
  }
}

/** Throws SolanaDataError with issue paths only (never values). */
export function parseRpc<T>(method: string, schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => i.path.join(".") || "(root)"))];
    throw new SolanaDataError(
      "invalid_response",
      `Solana RPC ${method}: unexpected response shape at ${fields.slice(0, 5).join(", ")}`,
    );
  }
  return parsed.data;
}

/** Kit turns most JSON integers into bigint; accept either. */
export const integerLike = z
  .union([z.number().int(), z.bigint()])
  .transform((v) => Number(v))
  .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER));

/** Raw token amount in base units, as a decimal string ("1000000"). */
export const rawAmount = z.string().regex(/^\d+$/, "expected an unsigned integer string");

export const solanaAddress = z.string().refine(isAddress, "expected a base58 Solana address");
