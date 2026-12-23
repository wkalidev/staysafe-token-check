import "server-only";
import { z } from "zod";

// Server-side config. Never import this from a client component.

function blankAsUnset<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema);
}
export const EnvSchema = z.object({
  COINGECKO_API_KEY: z.string().min(10),
  COINGECKO_API_BASE: z.string().url().default("https://pro-api.coingecko.com/api/v3"),
  SOLANA_RPC_URL: z.string().url().default("https://api.mainnet-beta.solana.com"),
  TELEGRAM_BOT_TOKEN: z.string().min(20).optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(16).optional(),
  // Optional AI explanations for the Telegram bot (Groq, OpenAI-compatible). Without a key the bot uses
  // its rule-based text only. A blank value counts as unset, so an empty variable cannot break the app.
  STAYSAFE_LLM_KEY: blankAsUnset(z.string().min(10).optional()),
  STAYSAFE_LLM_MODEL: blankAsUnset(z.string().min(1).default("openai/gpt-oss-20b")),
  // Daily new-pool scout (optional). CRON_SECRET: Vercel Cron sends it as "Authorization: Bearer <secret>";
  // manual runs must send the same header. Without it /api/scout answers 404.
  CRON_SECRET: blankAsUnset(z.string().min(16).optional()),
  // The channel the brief is posted to: "@channelname" or a numeric id like -1001234567890.
  SCOUT_CHANNEL_ID: blankAsUnset(
    z
      .string()
      .regex(/^(@[A-Za-z][A-Za-z0-9_]{4,31}|-100\d{5,16})$/, "expected @channelname or -100… id")
      .optional(),
  ),
  // Shared store for the live feed and cached AI explanations (Upstash Redis REST, e.g. from the Vercel
  // Marketplace). Without both, they are kept in each server instance's memory.
  KV_REST_API_URL: blankAsUnset(z.string().url().startsWith("https://").optional()),
  KV_REST_API_TOKEN: blankAsUnset(z.string().min(20).optional()),
});

export type Env = z.infer<typeof EnvSchema>;

// Observability (optional), read apart from EnvSchema: a missing or malformed value turns Sentry off and can
// never break the app. VERCEL_ENV is set by Vercel.
const SentryEnvSchema = z.object({
  SENTRY_DSN: blankAsUnset(z.string().url().startsWith("https://").optional()).catch(undefined),
  VERCEL_ENV: z.enum(["production", "preview", "development"]).optional().catch(undefined),
});

export type SentryEnv = { dsn: string; environment: string };

/** The Sentry DSN and environment name, or null when SENTRY_DSN is unset or invalid (Sentry stays off). */
export function getSentryEnv(source: Record<string, string | undefined> = process.env): SentryEnv | null {
  const { SENTRY_DSN, VERCEL_ENV } = SentryEnvSchema.parse(source);
  return SENTRY_DSN ? { dsn: SENTRY_DSN, environment: VERCEL_ENV ?? "development" } : null;
}

/** Server variables whose values are secret, or can embed one: removed from anything sent to Sentry. */
const SECRET_NAMES = [
  "COINGECKO_API_KEY",
  "SOLANA_RPC_URL",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
  "STAYSAFE_LLM_KEY",
  "CRON_SECRET",
  "KV_REST_API_TOKEN",
] as const;

export function secretValues(source: Record<string, string | undefined> = process.env): string[] {
  return SECRET_NAMES.flatMap((name) => {
    const value = source[name]?.trim();
    return value && value.length >= 8 ? [value] : [];
  });
}

export type EnvReport = { errors: string[]; warnings: string[] };

/**
 * Checks a server environment without throwing, for the startup log (src/instrumentation.ts). Names fields
 * only, never values. Errors break every check; warnings switch a feature off or weaken it.
 */
export function checkEnv(source: Record<string, string | undefined>): EnvReport {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => i.path.join(".")))];
    return { errors: fields.map((f) => `${f} is missing or invalid`), warnings: [] };
  }
  const env = parsed.data;
  const warnings: string[] = [];
  if (!env.SOLANA_RPC_URL.startsWith("https://")) warnings.push("SOLANA_RPC_URL is not https");
  if (source.SOLANA_RPC_URL === undefined) warnings.push("SOLANA_RPC_URL is unset: the public, rate-limited RPC is used");
  if (env.TELEGRAM_BOT_TOKEN && !env.TELEGRAM_WEBHOOK_SECRET) {
    warnings.push("TELEGRAM_WEBHOOK_SECRET is unset: the bot webhook answers 404");
  }
  if (env.CRON_SECRET && (!env.SCOUT_CHANNEL_ID || !env.TELEGRAM_BOT_TOKEN)) {
    warnings.push("the scout needs SCOUT_CHANNEL_ID and TELEGRAM_BOT_TOKEN as well as CRON_SECRET");
  }
  if (!env.KV_REST_API_URL || !env.KV_REST_API_TOKEN) {
    warnings.push("KV_REST_API_URL and KV_REST_API_TOKEN are unset: the live feed and AI explanations are kept in memory per instance");
  }
  if (source.SENTRY_DSN?.trim() && !getSentryEnv(source)) warnings.push("SENTRY_DSN is invalid: tracing is off");
  return { errors: [], warnings };
}

let cached: Env | undefined;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    // Only field names are logged, never values.
    throw new Error(`Invalid server environment: ${fields}`);
  }
  cached = parsed.data;
  return cached;
}
