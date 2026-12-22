import "server-only";
import type { z } from "zod";
import { getEnv } from "@/lib/env";
import { breakers } from "@/lib/net/breaker";
import { annotateSpan, requestSpan } from "@/lib/observability/spans";

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_RETRY_DELAY_MS = 750;
const MAX_RETRY_DELAY_MS = 5_000;
const MAX_ATTEMPTS = 2; // first try + 1 retry

export type CoinGeckoErrorKind =
  | "timeout"
  | "network"
  | "rate_limited"
  | "not_found"
  | "unauthorized"
  | "http"
  | "invalid_response"
  /** The circuit breaker is open after repeated outages: failed fast, nothing was sent. */
  | "unavailable";

// Messages hold the request path and status only. Never the key, never response bodies.
export class CoinGeckoError extends Error {
  override readonly name = "CoinGeckoError";

  constructor(
    readonly kind: CoinGeckoErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export type CoinGeckoRequestOptions = {
  query?: Record<string, string | number | boolean>;
  timeoutMs?: number;
  retryDelayMs?: number;
};

type Attempt =
  | { ok: true; status: number; body: unknown }
  | { ok: false; status: number; retryAfterMs: number | null };

/** Failures that say CoinGecko itself is down or overloaded (not "this token has no data"). */
function isOutage(err: unknown): boolean {
  if (!(err instanceof CoinGeckoError)) return true;
  return (
    err.kind === "timeout" ||
    err.kind === "network" ||
    err.kind === "rate_limited" ||
    (err.status !== undefined && err.status >= 500)
  );
}

/**
 * GET a CoinGecko Pro endpoint and validate the JSON body with `schema`.
 * Retries once on 429 and 5xx with backoff and jitter, honoring Retry-After (capped). Behind a circuit
 * breaker: after repeated outages, calls fail fast with kind "unavailable" until a trial call succeeds.
 */
export function coingeckoGet<T>(
  path: string,
  schema: z.ZodType<T>,
  options: CoinGeckoRequestOptions = {},
): Promise<T> {
  const attributes = {
    "http.request.method": "GET",
    "staysafe.provider": "coingecko",
    "staysafe.breaker.state": breakers.coingecko.state(),
  };
  return requestSpan(`GET coingecko ${pathTemplate(path)}`, attributes, coingeckoErrorKind, () =>
    guardedGet(path, schema, options),
  );
}

/** The path without token addresses: a mint may have been typed by a Telegram user. */
function pathTemplate(path: string): string {
  return path.replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, "{address}");
}

function coingeckoErrorKind(err: unknown): string {
  return err instanceof CoinGeckoError ? err.kind : "unexpected";
}

async function guardedGet<T>(path: string, schema: z.ZodType<T>, options: CoinGeckoRequestOptions): Promise<T> {
  if (!breakers.coingecko.allow()) {
    throw new CoinGeckoError("unavailable", `CoinGecko ${path}: temporarily unavailable`);
  }
  try {
    const result = await getValidated(path, schema, options);
    breakers.coingecko.success();
    return result;
  } catch (err) {
    if (isOutage(err)) breakers.coingecko.failure();
    else breakers.coingecko.success(); // CoinGecko answered: a 404 or a bad payload is not an outage
    throw err;
  }
}

async function getValidated<T>(path: string, schema: z.ZodType<T>, options: CoinGeckoRequestOptions): Promise<T> {
  const env = getEnv();
  const url = new URL(env.COINGECKO_API_BASE.replace(/\/+$/, "") + path);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    url.searchParams.set(key, String(value));
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  for (let attempt = 1; ; attempt++) {
    const result = await requestOnce(url, env.COINGECKO_API_KEY, timeoutMs, path);
    annotateSpan({ "http.response.status_code": result.status, "staysafe.request.attempts": attempt });

    if (result.ok) {
      const parsed = schema.safeParse(result.body);
      if (!parsed.success) {
        // Issue paths only: values could be large or attacker-controlled.
        const fields = [...new Set(parsed.error.issues.map((i) => i.path.join(".") || "(root)"))];
        throw new CoinGeckoError(
          "invalid_response",
          `CoinGecko ${path}: unexpected response shape at ${fields.slice(0, 5).join(", ")}`,
          result.status,
        );
      }
      return parsed.data;
    }

    if (isRetryable(result.status) && attempt < MAX_ATTEMPTS) {
      const backoff = result.retryAfterMs ?? retryDelayMs * attempt + Math.random() * 250;
      await sleep(Math.min(backoff, MAX_RETRY_DELAY_MS));
      continue;
    }
    throw errorForStatus(result.status, path);
  }
}

async function requestOnce(url: URL, apiKey: string, timeoutMs: number, path: string): Promise<Attempt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { accept: "application/json", "x-cg-pro-api-key": apiKey },
      signal: controller.signal,
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, status: res.status, retryAfterMs: parseRetryAfter(res.headers.get("retry-after")) };
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      if (controller.signal.aborted) throw new CoinGeckoError("timeout", `CoinGecko ${path}: timed out`);
      throw new CoinGeckoError("invalid_response", `CoinGecko ${path}: body is not JSON`, res.status);
    }
    return { ok: true, status: res.status, body };
  } catch (err) {
    if (err instanceof CoinGeckoError) throw err;
    if (controller.signal.aborted) {
      throw new CoinGeckoError("timeout", `CoinGecko ${path}: timed out after ${timeoutMs}ms`);
    }
    throw new CoinGeckoError("network", `CoinGecko ${path}: network error`);
  } finally {
    clearTimeout(timer);
  }
}

function isRetryable(status: number): boolean {
  return status === 429 || status >= 500;
}

function errorForStatus(status: number, path: string): CoinGeckoError {
  if (status === 404) return new CoinGeckoError("not_found", `CoinGecko ${path}: not found`, status);
  if (status === 429) return new CoinGeckoError("rate_limited", `CoinGecko ${path}: rate limited`, status);
  if (status === 401 || status === 403) {
    return new CoinGeckoError("unauthorized", `CoinGecko ${path}: key rejected or plan too low`, status);
  }
  return new CoinGeckoError("http", `CoinGecko ${path}: HTTP ${status}`, status);
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
