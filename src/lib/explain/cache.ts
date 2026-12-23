import "server-only";
import { createHash } from "node:crypto";
import { KvError, kvFromEnv, type KvCommand } from "@/lib/kv";
import { reportError } from "@/lib/observability/spans";
import type { TokenCheck } from "@/lib/score/check";
import { findingMeaning } from "./content";

// AI explanations, kept for an hour so the same findings on the same token do not cost another model request
// (Groq's free tier allows 100 a day). Shared by every instance when the KV store is configured, else in memory.
// Only validated AI text is stored, under a hash: no mint, chat, user or question.

export const EXPLANATION_TTL_SECONDS = 60 * 60;
const KEY_PREFIX = "staysafe:explain:v1:";
/** A slow store must not delay the bot's answer: past this it counts as a miss. */
const KV_TIMEOUT_MS = 1_000;

/** Never throws: a store failure is a miss, or an answer that is not kept. */
export type ExplanationCache = {
  get(key: string): Promise<string | null>;
  set(key: string, text: string): Promise<void>;
};

/**
 * Same mint, same findings, same prompt and model: same key. The figures in a finding's label are left out: they
 * move with every trade ("$1,494,983,926 claimed..."), and an explanation may not contain any.
 */
export function explanationKey(check: TokenCheck, model: string, prompt: string): string {
  const findings = check.signals.map((s) => [
    s.id,
    s.severity,
    s.label.replace(/\d[\d.,]*/g, "#"),
    findingMeaning(s, check),
  ]);
  const content = JSON.stringify([check.mint, check.verdict, findings, model, prompt]);
  return createHash("sha256").update(content).digest("hex");
}

export function createMemoryExplanationCache(maxEntries = 500): ExplanationCache {
  const entries = new Map<string, { text: string; expiresAt: number }>();
  return {
    async get(key) {
      const entry = entries.get(key);
      return entry && entry.expiresAt > Date.now() ? entry.text : null;
    },
    async set(key, text) {
      entries.delete(key); // re-inserted at the end, so the oldest entry is always first
      while (entries.size >= maxEntries) entries.delete(entries.keys().next().value!);
      entries.set(key, { text, expiresAt: Date.now() + EXPLANATION_TTL_SECONDS * 1000 });
    },
  };
}

export function createKvExplanationCache(command: KvCommand): ExplanationCache {
  /** Kind only: never the URL or the token. */
  function failed(action: "read" | "write", err: unknown): void {
    const kind = err instanceof KvError ? err.kind : "unexpected";
    console.error(`[explain] cache ${action} failed`, { kind });
    reportError("explain.cache", kind, "warning");
  }
  return {
    async get(key) {
      try {
        const text = await command(["GET", KEY_PREFIX + key]);
        return typeof text === "string" ? text : null;
      } catch (err) {
        failed("read", err);
        return null;
      }
    },
    async set(key, text) {
      try {
        await command(["SET", KEY_PREFIX + key, text, "EX", EXPLANATION_TTL_SECONDS]);
      } catch (err) {
        failed("write", err);
      }
    },
  };
}

export function explanationCacheFromEnv(): ExplanationCache {
  const kv = kvFromEnv(KV_TIMEOUT_MS);
  return kv ? createKvExplanationCache(kv) : createMemoryExplanationCache();
}
