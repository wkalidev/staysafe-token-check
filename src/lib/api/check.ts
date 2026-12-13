import "server-only";
import { z } from "zod";
import { parseMintAddress } from "@/lib/address";
import { CoinGeckoError } from "@/lib/coingecko/client";
import type { TokenMarketResult } from "@/lib/coingecko/market";
import { createRateLimiter } from "@/lib/rate-limit";
import type { TokenCheck } from "@/lib/score/check";
import { THRESHOLDS } from "@/lib/score/rules";
import { SolanaDataError } from "@/lib/solana/rpc";
import type { MintSecurityResult } from "@/lib/solana/mint";

export const ATTRIBUTION = "Data by Coingecko API";

export const CHECK_RATE_LIMIT = { limit: 20, windowMs: 60_000 } as const;

// Per IP, in memory: resets on cold start and counts per server instance (see createRateLimiter).
export const checkRateLimiter = createRateLimiter(CHECK_RATE_LIMIT);

/**
 * All clients together, per server instance: caps what many IPs can burn of the CoinGecko and RPC quotas
 * between them. Counted only for requests that passed their own per-IP limit.
 */
export const GLOBAL_RATE_LIMIT = { limit: 300, windowMs: 60_000 } as const;
export const globalRateLimiter = createRateLimiter({ ...GLOBAL_RATE_LIMIT, maxKeys: 1 });

/** Responses that must never be stored by a browser or the CDN: errors, rate limits, random picks. */
export const NO_STORE = { "Cache-Control": "no-store" } as const;

/** Per-IP limit, then the global one. Returns the 429 to send, or null when the request may go on. */
export function rateLimitResponse(headers: Headers): Response | null {
  const perIp = checkRateLimiter.check(clientIp(headers));
  const limited = perIp.ok ? globalRateLimiter.check("all") : perIp;
  if (limited.ok) return null;
  return Response.json(
    { error: "Too many requests. Try again shortly." },
    { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds), ...NO_STORE } },
  );
}

/**
 * Cache headers for a finished check: the CDN keeps it per URL (so per mint) as long as checkToken's own cache
 * would, which absorbs repeated requests for the same mint before they reach the server or its quotas.
 * Browsers always revalidate (max-age=0). A result with a failed source is kept for the shorter time.
 */
export function checkCacheHeaders(check: TokenCheck): Record<string, string> {
  const partial = Object.keys(check.data.errors).length > 0;
  const seconds = (partial ? THRESHOLDS.cacheTtlMs.partial : THRESHOLDS.cacheTtlMs.full) / 1000;
  return { "Cache-Control": `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${seconds}` };
}

const QuerySchema = z.object({
  mint: z
    .array(z.string())
    .length(1)
    .transform((values, ctx) => {
      const address = parseMintAddress(values[0]);
      if (!address) {
        ctx.addIssue({ code: "custom", message: "invalid mint" });
        return z.NEVER;
      }
      return address;
    }),
});

/** Parsed mint address, or null. Never echoes the raw input. */
export function parseCheckQuery(params: URLSearchParams): string | null {
  const parsed = QuerySchema.safeParse({ mint: params.getAll("mint") });
  return parsed.success ? parsed.data.mint : null;
}

/**
 * Client IP for rate limiting. The first x-forwarded-for entry is set by the hosting proxy
 * (Vercel overwrites it); behind an untrusted proxy it is spoofable, which only weakens this
 * best-effort limit. All callers without an IP share one bucket.
 */
/**
 * The caller's IP for rate limiting. Vercel sets x-vercel-forwarded-for and x-real-ip itself and overwrites a
 * client-sent X-Forwarded-For, so on Vercel none can be spoofed. They are read in that order; the first
 * X-Forwarded-For entry is the fallback for other hosts.
 */
export function clientIp(headers: Headers): string {
  const first = (name: string) => headers.get(name)?.split(",")[0]?.trim();
  return first("x-vercel-forwarded-for") || first("x-real-ip") || first("x-forwarded-for") || "unknown";
}

const ERROR_KINDS = new Set([
  "timeout",
  "network",
  "rate_limited",
  "not_found",
  "unauthorized",
  "http",
  "invalid_response",
  "rpc",
  "unavailable",
  "unexpected",
]);

/** Error kind safe to log or return. Never the message (it may quote a URL or key). */
export function errorKind(err: unknown): string {
  if (err instanceof CoinGeckoError || err instanceof SolanaDataError) return err.kind;
  return "unexpected";
}

const safeKind = (kind: string | undefined) => (kind === undefined ? undefined : ERROR_KINDS.has(kind) ? kind : "unexpected");

function publicMarket(market: TokenMarketResult | null) {
  if (!market) return null;
  if (market.status !== "listed") return { status: market.status };
  return {
    status: market.status,
    token: market.token ? { name: market.token.name, symbol: market.token.symbol } : null,
    totalLiquidityUsd: market.totalLiquidityUsd,
    volume24hUsd: market.volume24hUsd,
    liquidityScope: market.liquidityScope,
    oldestPoolAgeDays: market.oldestPoolAgeDays,
    allPoolsSeen: market.allPoolsSeen,
    implausiblePools: market.implausiblePools,
    pools: market.pools.map((p) => ({
      address: p.address,
      name: p.name,
      dexId: p.dexId,
      baseTokenAddress: p.baseTokenAddress,
      quoteTokenAddress: p.quoteTokenAddress,
      liquidityUsd: p.liquidityUsd,
      volume24hUsd: p.volume24hUsd,
      createdAt: p.createdAt,
      implausibleReserve: p.implausibleReserve,
    })),
    skippedPools: market.skippedPools,
  };
}

function publicMint(mint: MintSecurityResult | null) {
  if (!mint) return null;
  switch (mint.status) {
    case "ok":
      return {
        status: mint.status,
        mint: mint.mint,
        tokenProgram: mint.tokenProgram,
        isToken2022: mint.isToken2022,
        mintAuthority: mint.mintAuthority,
        freezeAuthority: mint.freezeAuthority,
        decimals: mint.decimals,
        supply: mint.supply,
        extensions: [...mint.extensions],
        transferFee: mint.transferFee ? { ...mint.transferFee } : null,
      };
    case "not_a_mint":
      return { status: mint.status, owner: mint.owner };
    default:
      return { status: mint.status };
  }
}

/** Allowlist of what the API returns. Anything not named here never reaches the client. */
export function toCheckResponse(check: TokenCheck) {
  const { holders, errors } = check.data;
  return {
    mint: check.mint,
    verdict: check.verdict,
    signals: check.signals.map((s) => ({ id: s.id, severity: s.severity, label: s.label, detail: s.detail })),
    data: {
      market: publicMarket(check.data.market),
      mint: publicMint(check.data.mint),
      holders: holders
        ? {
            source: holders.source,
            top10Share: holders.top10Share,
            otherShare: holders.otherShare,
            ownersChecked: holders.ownersChecked,
            holders: holders.holders.map((h) => ({
              address: h.address,
              label: h.label,
              percentage: h.percentage,
              infrastructure: h.infrastructure,
            })),
          }
        : null,
      errors: {
        market: safeKind(errors.market),
        mint: safeKind(errors.mint),
        holders: safeKind(errors.holders),
      },
    },
    checkedAt: check.checkedAt,
    attribution: ATTRIBUTION,
  };
}

export type CheckResponse = ReturnType<typeof toCheckResponse>;
