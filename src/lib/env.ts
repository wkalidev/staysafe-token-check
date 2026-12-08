import "server-only";
import { z } from "zod";

// Server-side config. Never import this from a client component.

function blankAsUnset<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema);
}
const EnvSchema = z.object({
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
});

export type Env = z.infer<typeof EnvSchema>;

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
