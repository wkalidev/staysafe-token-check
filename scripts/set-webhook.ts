// Registers the Telegram webhook (with its secret token) and the bot's command list.
//
// Usage (values come from the environment, e.g. .env.local; nothing secret is printed):
//   node --env-file=.env.local --experimental-strip-types scripts/set-webhook.ts
// Optional: WEBHOOK_URL (default: the production /api/telegram route).
//
// The bot token and the webhook secret are never printed. Telegram's own error descriptions are.

// The Vercel domain on purpose, not the custom one (src/lib/site.ts): it is never redirected, so the
// webhook keeps working whatever happens to the custom domain's DNS.
const DEFAULT_WEBHOOK_URL = "https://staysafe-token-check.vercel.app/api/telegram";

// Telegram's rule for secret_token: 1-256 characters, A-Z, a-z, 0-9, _ and -. We also require 16+.
const SECRET_PATTERN = /^[A-Za-z0-9_-]{16,256}$/;

type TelegramResponse = { ok: boolean; result?: unknown; description?: string };

function fail(message: string): never {
  console.error(`set-webhook: ${message}`);
  process.exit(1);
}

async function call(token: string, method: string, body?: Record<string, unknown>): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    // The request URL contains the token: report the error type only.
    return fail(`${method}: request failed (${err instanceof Error ? err.name : "error"})`);
  }
  const json = (await res.json().catch(() => null)) as TelegramResponse | null;
  if (!json?.ok) fail(`${method}: ${json?.description ?? `HTTP ${res.status}`}`);
  return json.result;
}

async function main(): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const url = (process.env.WEBHOOK_URL?.trim() || DEFAULT_WEBHOOK_URL).replace(/\/+$/, "");

  if (!token) fail("TELEGRAM_BOT_TOKEN is not set.");
  if (!secret) fail("TELEGRAM_WEBHOOK_SECRET is not set.");
  if (!SECRET_PATTERN.test(secret)) {
    fail("TELEGRAM_WEBHOOK_SECRET must be 16-256 characters of A-Z, a-z, 0-9, _ or -.");
  }
  if (!url.startsWith("https://")) fail("WEBHOOK_URL must start with https://.");

  await call(token, "setWebhook", {
    url,
    secret_token: secret,
    allowed_updates: ["message"],
    drop_pending_updates: true,
  });
  await call(token, "setMyCommands", {
    commands: [
      { command: "check", description: "Check a token by its mint address" },
      { command: "help", description: "How to use this bot" },
      { command: "start", description: "What this bot does" },
    ],
  });

  const info = (await call(token, "getWebhookInfo")) as {
    url?: string;
    pending_update_count?: number;
    last_error_message?: string;
  };
  console.log(`Webhook set: ${info.url ?? url}`);
  console.log(`Pending updates: ${info.pending_update_count ?? 0}`);
  if (info.last_error_message) console.log(`Last delivery error: ${info.last_error_message}`);
  console.log("Secret token registered (not shown). Commands: /check, /help, /start.");
}

void main();
