// Browser-side client for our own /api/check and /api/fresh-pool. Never talks to CoinGecko or the RPC directly.
import { z } from "zod";
import { parseMintAddress } from "@/lib/address";

// The page runs under a strict CSP without 'unsafe-eval': zod's JIT probe (new Function) would be reported as a
// violation on every load. Its interpreter is plenty fast for one response.
z.config({ jitless: true });

const SeveritySchema = z.enum(["critical", "warn", "info"]);
const VerdictSchema = z.enum(["high_risk", "caution", "looks_ok", "unknown"]);

const MarketSchema = z.union([
  z.object({
    status: z.literal("listed"),
    token: z.object({ name: z.string(), symbol: z.string() }).nullable(),
    totalLiquidityUsd: z.number(),
    volume24hUsd: z.number(),
    liquidityScope: z.enum(["all_pools", "top_pools"]),
    oldestPoolAgeDays: z.number().nullable(),
    allPoolsSeen: z.boolean(),
    implausiblePools: z.number(),
    pools: z.array(z.object({ address: z.string(), name: z.string() })),
    skippedPools: z.number(),
  }),
  z.object({ status: z.literal("not_listed") }),
]);

const MintSchema = z.union([
  z.object({
    status: z.literal("ok"),
    mint: z.string(),
    tokenProgram: z.enum(["spl-token", "spl-token-2022"]),
    isToken2022: z.boolean(),
    mintAuthority: z.string().nullable(),
    freezeAuthority: z.string().nullable(),
    decimals: z.number(),
    supply: z.string(),
    extensions: z.array(z.string()),
    transferFee: z
      .object({
        olderBps: z.number(),
        newerBps: z.number(),
        newerEpoch: z.number(),
        olderMaximumFee: z.string(),
        newerMaximumFee: z.string(),
        configAuthority: z.string().nullable(),
      })
      .nullable(),
  }),
  z.object({ status: z.literal("not_found") }),
  z.object({ status: z.literal("not_a_mint"), owner: z.string() }),
]);

export const CheckResponseSchema = z.object({
  mint: z.string(),
  verdict: VerdictSchema,
  signals: z.array(z.object({ id: z.string(), severity: SeveritySchema, label: z.string(), detail: z.string() })),
  data: z.object({
    market: MarketSchema.nullable(),
    mint: MintSchema.nullable(),
    holders: z
      .object({
        source: z.enum(["coingecko", "rpc"]),
        top10Share: z.number(),
        otherShare: z.number().nullable(),
        ownersChecked: z.boolean(),
        holders: z.array(
          z.object({
            address: z.string(),
            label: z.string().nullable(),
            percentage: z.number(),
            infrastructure: z.boolean(),
          }),
        ),
      })
      .nullable(),
    errors: z.object({ market: z.string().optional(), mint: z.string().optional(), holders: z.string().optional() }),
  }),
  checkedAt: z.string(),
  attribution: z.string(),
});

export type CheckResult = z.infer<typeof CheckResponseSchema>;

export type CheckOutcome =
  | { kind: "ok"; result: CheckResult }
  | { kind: "invalid" }
  | { kind: "rate_limited"; retryAfterSeconds: number | null }
  | { kind: "error" };

export async function fetchCheck(mint: string, signal?: AbortSignal): Promise<CheckOutcome> {
  let res: Response;
  try {
    res = await fetch(`/api/check?mint=${encodeURIComponent(mint)}`, { signal, headers: { accept: "application/json" } });
  } catch (err) {
    if (signal?.aborted) throw err;
    return { kind: "error" };
  }

  if (res.status === 400) return { kind: "invalid" };
  if (res.status === 429) {
    const retry = Number(res.headers.get("Retry-After"));
    return { kind: "rate_limited", retryAfterSeconds: Number.isFinite(retry) && retry > 0 ? retry : null };
  }
  if (!res.ok) return { kind: "error" };

  try {
    const parsed = CheckResponseSchema.safeParse(await res.json());
    return parsed.success ? { kind: "ok", result: parsed.data } : { kind: "error" };
  } catch (err) {
    if (signal?.aborted) throw err;
    return { kind: "error" };
  }
}

const FreshPoolSchema = z.object({ mint: z.string().refine((m) => parseMintAddress(m) === m, "invalid mint") });

export type FreshPoolOutcome =
  | { kind: "ok"; mint: string }
  | { kind: "none" }
  | { kind: "rate_limited"; retryAfterSeconds: number | null }
  | { kind: "error" };

/** Asks our server for the token of a recent pool with some liquidity and volume. */
export async function fetchFreshPool(signal?: AbortSignal): Promise<FreshPoolOutcome> {
  let res: Response;
  try {
    res = await fetch("/api/fresh-pool", { signal, headers: { accept: "application/json" } });
  } catch (err) {
    if (signal?.aborted) throw err;
    return { kind: "error" };
  }

  if (res.status === 404) return { kind: "none" };
  if (res.status === 429) {
    const retry = Number(res.headers.get("Retry-After"));
    return { kind: "rate_limited", retryAfterSeconds: Number.isFinite(retry) && retry > 0 ? retry : null };
  }
  if (!res.ok) return { kind: "error" };

  try {
    const parsed = FreshPoolSchema.safeParse(await res.json());
    return parsed.success ? { kind: "ok", mint: parsed.data.mint } : { kind: "error" };
  } catch (err) {
    if (signal?.aborted) throw err;
    return { kind: "error" };
  }
}
