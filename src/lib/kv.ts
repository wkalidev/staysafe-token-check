import "server-only";
import { z } from "zod";
import { getEnv } from "@/lib/env";

// The optional shared store: an Upstash Redis database, e.g. from the Vercel Marketplace.

const ResultSchema = z.object({ result: z.unknown() });

export class KvError extends Error {
  constructor(readonly kind: "timeout" | "http" | "invalid_response" | "network") {
    super(`kv: ${kind}`);
  }
}

/** Runs one Redis command and returns its result. Throws KvError. */
export type KvCommand = (args: (string | number)[]) => Promise<unknown>;

/** Upstash's REST API: one command per POST, the token in the Authorization header (never in a URL). */
export function createKv(url: string, token: string, timeoutMs: number, fetchImpl: typeof fetch = fetch): KvCommand {
  return async (args) => {
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch (err) {
      throw new KvError(err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network");
    }
    if (!res.ok) throw new KvError("http");
    const parsed = ResultSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new KvError("invalid_response");
    return parsed.data.result;
  };
}

/** The store when KV_REST_API_URL and KV_REST_API_TOKEN are both set, else null. */
export function kvFromEnv(timeoutMs: number): KvCommand | null {
  const env = getEnv();
  if (!env.KV_REST_API_URL || !env.KV_REST_API_TOKEN) return null;
  return createKv(env.KV_REST_API_URL, env.KV_REST_API_TOKEN, timeoutMs);
}
