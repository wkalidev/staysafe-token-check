import { z } from "zod";

// CoinGecko onchain endpoints return most numbers as decimal strings ("545933958.0815").
// Unknown keys are stripped (zod default); only the fields we use are declared.

const DECIMAL_RE = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

/** Decimal string (or plain number) -> finite number. Rejects "", "NaN", "0x10", "1,000". */
export const numericString = z.union([z.string(), z.number()]).transform((value, ctx) => {
  const n = typeof value === "number" ? value : DECIMAL_RE.test(value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(n)) {
    ctx.addIssue({ code: "custom", message: "expected a finite decimal number" });
    return z.NEVER;
  }
  return n;
});

/** USD amounts can't be negative. */
export const usdAmount = numericString.refine((n) => n >= 0, "expected a non-negative amount");

/** Percentages are 0..100. */
export const percentage = numericString.refine((n) => n >= 0 && n <= 100, "expected a percentage");

const relationship = z.object({ data: z.object({ id: z.string().min(1) }) });

// GET /onchain/networks/solana/tokens/{mint}
// total_reserve_in_usd and volume_usd.h24 are CoinGecko's own totals across all of the token's pools
// (the figures GeckoTerminal shows). Optional: a missing total falls back to our per-pool sum.
export const TokenResponseSchema = z.object({
  data: z.object({
    attributes: z.object({
      address: z.string().min(1),
      name: z.string(),
      symbol: z.string(),
      total_reserve_in_usd: usdAmount.nullable().optional(),
      volume_usd: z.object({ h24: usdAmount.nullable().optional() }).nullable().optional(),
    }),
  }),
});
export type TokenResponse = z.infer<typeof TokenResponseSchema>;

// One element of GET /onchain/networks/solana/tokens/{mint}/pools -> data[].
// Validated one by one so a single malformed pool doesn't hide the others.
export const PoolSchema = z.object({
  id: z.string().min(1),
  attributes: z.object({
    address: z.string().min(1),
    name: z.string(),
    reserve_in_usd: usdAmount.nullable().optional(),
    volume_usd: z.object({ h24: usdAmount.nullable().optional() }).nullable().optional(),
    pool_created_at: z.iso.datetime({ offset: true }).nullable().optional(),
  }),
  relationships: z.object({
    base_token: relationship,
    quote_token: relationship,
    dex: relationship.optional(),
  }),
});
export type Pool = z.infer<typeof PoolSchema>;

export const PoolsResponseSchema = z.object({ data: z.array(z.unknown()) });

// GET /onchain/networks/solana/tokens/{mint}/top_holders (Analyst plan and above, beta).
// These are owner wallets as labelled by CoinGecko, not raw token accounts.
export const TopHoldersResponseSchema = z.object({
  data: z.object({
    attributes: z.object({
      last_updated_at: z.iso.datetime({ offset: true }).nullable().optional(),
      holders: z.array(
        z.object({
          rank: z.number().int().positive(),
          address: z.string().min(1),
          label: z.string().nullable().optional(),
          amount: numericString,
          percentage,
          value: usdAmount.nullable().optional(),
        }),
      ),
    }),
  }),
});
export type TopHoldersResponse = z.infer<typeof TopHoldersResponseSchema>;
