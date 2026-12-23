import "server-only";
import { Api } from "grammy";
import { errorKind as dataErrorKind } from "@/lib/api/check";
import { getScoutCandidates } from "@/lib/coingecko/new-pools";
import { getEnv } from "@/lib/env";
import { llmClientFromEnv } from "@/lib/explain/ai";
import { summarizeScout } from "@/lib/explain/scout";
import { feedItemFromCheck } from "@/lib/feed/item";
import { getFeedRecorder } from "@/lib/feed/store";
import { checkToken } from "@/lib/score/check";
import { createScout } from "./run";
import { createTelegramChannel, telegramErrorKind } from "./telegram";

/** CoinGecko and RPC errors by kind, then Telegram's; never messages. */
export function scoutErrorKind(err: unknown): string {
  const kind = dataErrorKind(err);
  return kind === "unexpected" ? telegramErrorKind(err) : kind;
}

let scout: ReturnType<typeof createScout> | null = null;

/**
 * The scout, built once per server instance from env: the shared checkToken (and its cache), the
 * optional Groq client and the bot's token for posting. Null when the bot or the channel is not set.
 */
export function getScout(): ReturnType<typeof createScout> | null {
  const env = getEnv();
  if (!env.TELEGRAM_BOT_TOKEN || !env.SCOUT_CHANNEL_ID) return null;
  if (!scout) {
    const client = llmClientFromEnv();
    scout = createScout({
      candidates: () => getScoutCandidates(),
      check: checkToken,
      summarize: (facts) => summarizeScout(client, facts),
      channel: createTelegramChannel(new Api(env.TELEGRAM_BOT_TOKEN), env.SCOUT_CHANNEL_ID),
      errorKind: scoutErrorKind,
      record: (checks) =>
        getFeedRecorder().record(
          checks.flatMap((c) => feedItemFromCheck(c, "scout") ?? []),
          { force: true },
        ),
    });
  }
  return scout;
}
