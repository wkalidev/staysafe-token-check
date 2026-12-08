import "server-only";
import { Bot, BotError, type Context } from "grammy";
import type { BotFullInfo, Update } from "grammy/types";
import { parseMintAddress } from "@/lib/address";
import { errorKind } from "@/lib/api/check";
import { getEnv } from "@/lib/env";
import { explainerFromEnv, type Explainer } from "@/lib/explain/ai";
import { createRateLimiter, type RateLimiter } from "@/lib/rate-limit";
import { checkToken, type TokenCheck } from "@/lib/score/check";
import {
  CHECK_USAGE_TEXT,
  ERROR_TEXT,
  EXPIRED_FOLLOW_UP_TEXT,
  HELP_TEXT,
  INVALID_MINT_TEXT,
  NOT_A_MINT_HINT_TEXT,
  START_TEXT,
  formatCheckReply,
  formatExplanation,
  formatFollowUp,
  rateLimitedText,
} from "./reply";

// Read-only bot: it reads public token data and replies with text. It never asks for or handles a
// wallet, a signature, a private key or a transaction.

/** Checks per chat. In memory, per server instance (see createRateLimiter). */
export const CHAT_RATE_LIMIT = { limit: 10, windowMs: 60_000 } as const;

/** Follow-up questions use the chat's last check only, for this long. */
export const FOLLOW_UP_TTL_MS = 10 * 60_000;
const MAX_REMEMBERED_CHATS = 10_000;

export type BotDeps = {
  check: (mint: string) => Promise<TokenCheck>;
  limiter: RateLimiter;
  explainer: Explainer;
  now?: () => number;
};

/** The last check per chat and the bot messages that belong to it, so replies to them can be answered. */
type Remembered = { check: TokenCheck; messageIds: number[]; expiresAt: number };

const REPLY_OPTIONS = { parse_mode: "MarkdownV2", link_preview_options: { is_disabled: true } } as const;

async function reply(ctx: Context, text: string): Promise<number | undefined> {
  const sent = await ctx.reply(text, REPLY_OPTIONS);
  return (sent as { message_id?: number } | undefined)?.message_id;
}

/** Builds the bot. Pass botInfo to skip the getMe call (tests, or a known bot). */
export function createBot(token: string, deps: BotDeps, botInfo?: BotFullInfo): Bot {
  const bot = new Bot(token, botInfo ? { botInfo } : undefined);
  const now = deps.now ?? Date.now;
  const memory = new Map<number, Remembered>();

  function remember(chatId: number, entry: Remembered): void {
    memory.delete(chatId);
    if (memory.size >= MAX_REMEMBERED_CHATS) {
      for (const [id, e] of memory) if (e.expiresAt <= now()) memory.delete(id);
      const oldest = memory.keys().next().value;
      if (memory.size >= MAX_REMEMBERED_CHATS && oldest !== undefined) memory.delete(oldest);
    }
    memory.set(chatId, entry);
  }

  async function runCheck(ctx: Context, mint: string): Promise<void> {
    const chatId = ctx.chat?.id;
    if (chatId === undefined) return;
    const limited = deps.limiter.check(`chat:${chatId}`);
    if (!limited.ok) {
      await reply(ctx, rateLimitedText(limited.retryAfterSeconds));
      return;
    }

    // "typing…" is a nicety: a failure here must not stop the check.
    await ctx.replyWithChatAction("typing").catch(() => {});
    let check: TokenCheck;
    try {
      check = await deps.check(mint);
    } catch (err) {
      // Kind only: messages can quote the RPC URL, which may embed a provider key.
      console.error("[telegram] check failed", { kind: errorKind(err) });
      await reply(ctx, ERROR_TEXT);
      return;
    }
    // The report first, so it never waits on the explanation.
    const reportId = await reply(ctx, formatCheckReply(check));
    const explanation = await deps.explainer.explain(check, chatId);
    const explanationId = await reply(ctx, formatExplanation(explanation, check.mint));
    const messageIds = [reportId, explanationId].filter((id): id is number => id !== undefined);
    remember(chatId, { check, messageIds, expiresAt: now() + FOLLOW_UP_TTL_MS });
  }

  async function answerFollowUp(ctx: Context, question: string, repliedTo: number): Promise<void> {
    const chatId = ctx.chat?.id;
    if (chatId === undefined) return;
    const entry = memory.get(chatId);
    if (!entry || entry.expiresAt <= now() || !entry.messageIds.includes(repliedTo)) {
      await reply(ctx, EXPIRED_FOLLOW_UP_TEXT);
      return;
    }
    await ctx.replyWithChatAction("typing").catch(() => {});
    const answer = await deps.explainer.followUp(entry.check, question, chatId);
    await reply(ctx, formatFollowUp(answer));
  }

  bot.command("start", (ctx) => reply(ctx, START_TEXT));
  bot.command("help", (ctx) => reply(ctx, HELP_TEXT));
  bot.command("check", async (ctx) => {
    const arg = ctx.match.trim();
    if (!arg) return void (await reply(ctx, CHECK_USAGE_TEXT));
    const mint = parseMintAddress(arg);
    if (!mint) return void (await reply(ctx, INVALID_MINT_TEXT));
    return runCheck(ctx, mint);
  });

  // A mint address pasted on its own is a check. A reply to one of our check messages is a follow-up
  // question about that check. Anything else gets a hint, in private chats only.
  bot.on("message:text", async (ctx) => {
    const mint = parseMintAddress(ctx.message.text);
    if (mint) return runCheck(ctx, mint);
    const repliedTo = ctx.message.reply_to_message;
    if (repliedTo && repliedTo.from?.id === ctx.me.id) {
      return answerFollowUp(ctx, ctx.message.text, repliedTo.message_id);
    }
    if (ctx.chat.type === "private") await reply(ctx, NOT_A_MINT_HINT_TEXT);
  });

  return bot;
}

/**
 * Runs one webhook update. Never throws: a failure (e.g. Telegram refusing a reply) is logged by kind
 * only, since error messages can contain the bot token in the API URL.
 */
export async function handleUpdateSafely(bot: Bot, update: Update): Promise<void> {
  try {
    await bot.handleUpdate(update);
  } catch (err) {
    console.error("[telegram] update failed", { kind: errorKind(err instanceof BotError ? err.error : err) });
  }
}

let ready: Promise<Bot> | null = null;

/**
 * The webhook's bot, built once per server instance from env and initialised (one getMe call).
 * Null when the bot is not configured: the web app runs without the Telegram variables.
 */
export function getBot(): Promise<Bot> | null {
  const env = getEnv();
  if (!env.TELEGRAM_BOT_TOKEN) return null;
  if (!ready) {
    const bot = createBot(env.TELEGRAM_BOT_TOKEN, {
      check: checkToken,
      limiter: createRateLimiter(CHAT_RATE_LIMIT),
      explainer: explainerFromEnv(),
    });
    ready = bot.init().then(
      () => bot,
      (err: unknown) => {
        ready = null; // retry on the next update
        throw err;
      },
    );
  }
  return ready;
}
