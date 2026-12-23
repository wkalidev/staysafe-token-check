import "server-only";
import { Bot, BotError, type Context } from "grammy";
import type { BotFullInfo, Update } from "grammy/types";
import { parseMintAddress } from "@/lib/address";
import { errorKind } from "@/lib/api/check";
import { getEnv } from "@/lib/env";
import { explainerFromEnv, type Explainer, type FollowUpTrigger } from "@/lib/explain/ai";
import { glossaryAnswer } from "@/lib/explain/content";
import { annotateSpan, reportError } from "@/lib/observability/spans";
import { createRateLimiter, type RateLimiter } from "@/lib/rate-limit";
import { checkToken, type TokenCheck } from "@/lib/score/check";
import { createRecentReports, looksLikeQuestion } from "./follow-up";
import { officialTokenForSymbol, type OfficialToken } from "./symbols";
import {
  CHECK_USAGE_TEXT,
  ERROR_TEXT,
  FOLLOW_UP_NEEDS_MINT_TEXT,
  HELP_TEXT,
  INVALID_MINT_TEXT,
  NOT_A_MINT_HINT_TEXT,
  START_TEXT,
  formatCheckReply,
  formatExplanation,
  formatFollowUp,
  mintFromRepliedText,
  rateLimitedText,
} from "./reply";

// Read-only bot: it reads public token data and replies with text. It never asks for or handles a
// wallet, a signature, a private key or a transaction.

/** Checks per chat. In memory, per server instance (see createRateLimiter). */
export const CHAT_RATE_LIMIT = { limit: 10, windowMs: 60_000 } as const;

export type BotDeps = {
  check: (mint: string) => Promise<TokenCheck>;
  limiter: RateLimiter;
  explainer: Explainer;
};

const REPLY_OPTIONS = { parse_mode: "MarkdownV2", link_preview_options: { is_disabled: true } } as const;

async function reply(ctx: Context, text: string): Promise<void> {
  await ctx.reply(text, REPLY_OPTIONS);
}

/**
 * Builds the bot. Pass botInfo to skip the getMe call (tests, or a known bot).
 *
 * A follow-up question is a reply to one of our messages; Telegram sends the replied text along, and its
 * "Mint:" line says which token to check again (checkToken's cache makes that cheap). That works on any
 * instance. In a private chat, a question sent soon after a report is about that report too: the last mint
 * per chat is kept in this instance's memory only, so on another instance it falls back to the glossary.
 */
export function createBot(token: string, deps: BotDeps, botInfo?: BotFullInfo): Bot {
  const bot = new Bot(token, botInfo ? { botInfo } : undefined);
  const recentReports = createRecentReports();

  /** Rate limit, then the check. Null when a reply has already been sent instead. */
  async function loadCheck(ctx: Context, chatId: number, mint: string): Promise<TokenCheck | null> {
    const limited = deps.limiter.check(`chat:${chatId}`);
    if (!limited.ok) {
      await reply(ctx, rateLimitedText(limited.retryAfterSeconds));
      return null;
    }
    // "typing…" is a nicety: a failure here must not stop the check.
    await ctx.replyWithChatAction("typing").catch(() => {});
    try {
      return await deps.check(mint);
    } catch (err) {
      // Kind only: messages can quote the RPC URL, which may embed a provider key.
      console.error("[telegram] check failed", { kind: errorKind(err) });
      reportError("telegram.check", errorKind(err));
      await reply(ctx, ERROR_TEXT);
      return null;
    }
  }

  /** `from`: the well-known symbol the user sent instead of a mint, so the report names the mint it stands for. */
  async function runCheck(ctx: Context, mint: string, from?: OfficialToken): Promise<void> {
    const chatId = ctx.chat?.id;
    if (chatId === undefined) return;
    const check = await loadCheck(ctx, chatId, mint);
    if (!check) return;
    // The report first, so it never waits on the explanation.
    await reply(ctx, formatCheckReply(check, from));
    recentReports.remember(chatId, check.mint);
    const explanation = await deps.explainer.explain(check, chatId);
    await reply(ctx, formatExplanation(explanation, check.mint));
  }

  /** Answers a question about `mint`. `trigger` goes in the trace: how we knew which token it is about. */
  async function answerFollowUp(
    ctx: Context,
    chatId: number,
    question: string,
    mint: string,
    trigger: FollowUpTrigger,
  ): Promise<void> {
    annotateSpan({ "staysafe.followup.trigger": trigger });
    const check = await loadCheck(ctx, chatId, mint);
    if (!check) return;
    const answer = await deps.explainer.followUp(check, question, chatId, trigger);
    await reply(ctx, formatFollowUp(answer, { aboutCheck: true }));
  }

  /** A definition for the terms a message mentions, else `otherwise`. */
  async function answerFromGlossary(ctx: Context, text: string, otherwise: string): Promise<void> {
    const definition = glossaryAnswer(text);
    if (!definition) return reply(ctx, otherwise);
    annotateSpan({ "staysafe.followup.trigger": "glossary" });
    await reply(ctx, formatFollowUp({ text: definition, source: "rules" }, { aboutCheck: false }));
  }

  bot.command("start", (ctx) => reply(ctx, START_TEXT));
  bot.command("help", (ctx) => reply(ctx, HELP_TEXT));
  bot.command("check", async (ctx) => {
    const arg = ctx.match.trim();
    if (!arg) return reply(ctx, CHECK_USAGE_TEXT);
    const mint = parseMintAddress(arg);
    if (mint) return runCheck(ctx, mint);
    const known = officialTokenForSymbol(arg);
    return known ? runCheck(ctx, known.mint, known) : reply(ctx, INVALID_MINT_TEXT);
  });

  // A mint address pasted on its own is a check, and in a private chat so is one of four well-known symbols (in a
  // group, "SOL" is just talk: /check SOL works there). A reply to one of our messages is a follow-up question.
  // In private chats, so is a question sent soon after a report; else a message naming a glossary term gets
  // its definition, and anything else a hint. In groups only replies count: people talk to each other there.
  bot.on("message:text", async (ctx) => {
    const { text, reply_to_message: repliedTo } = ctx.message;
    const mint = parseMintAddress(text);
    if (mint) return runCheck(ctx, mint);
    const known = ctx.chat.type === "private" ? officialTokenForSymbol(text) : null;
    if (known) return runCheck(ctx, known.mint, known);
    if (repliedTo && repliedTo.from?.id === ctx.me.id) {
      // Only a mint address is taken from the replied message: none of its other text reaches the model.
      const repliedMint = mintFromRepliedText(repliedTo.text ?? "");
      if (repliedMint) return answerFollowUp(ctx, ctx.chat.id, text, repliedMint, "reply");
      return answerFromGlossary(ctx, text, FOLLOW_UP_NEEDS_MINT_TEXT);
    }
    if (ctx.chat.type !== "private") return;
    const recentMint = looksLikeQuestion(text) ? recentReports.get(ctx.chat.id) : null;
    if (recentMint) return answerFollowUp(ctx, ctx.chat.id, text, recentMint, "recent_report");
    await answerFromGlossary(ctx, text, NOT_A_MINT_HINT_TEXT);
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
    const kind = errorKind(err instanceof BotError ? err.error : err);
    console.error("[telegram] update failed", { kind });
    reportError("telegram.update", kind);
  }
}

let ready: Promise<Bot> | null = null;

/**
 * The webhook's bot, built once per server instance from env and initialized (one getMe call).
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
