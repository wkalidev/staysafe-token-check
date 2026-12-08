import type { Bot } from "grammy";
import type { BotFullInfo, Update } from "grammy/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "@/lib/rate-limit";
import type { TokenCheck } from "@/lib/score/check";
import { SolanaDataError } from "@/lib/solana/rpc";
import { CHAT_RATE_LIMIT, createBot, handleUpdateSafely } from "@/lib/telegram/bot";
import {
  CHECK_USAGE_TEXT,
  ERROR_TEXT,
  HELP_TEXT,
  INVALID_MINT_TEXT,
  NOT_A_MINT_HINT_TEXT,
  START_TEXT,
} from "@/lib/telegram/reply";
import { MINT, cleanMint, healthyMarket } from "../score/factories";

// grammY is used for real, but its API client is replaced by a transformer that records every call
// and answers locally: nothing reaches api.telegram.org.

const BOT_INFO: BotFullInfo = {
  id: 1,
  is_bot: true,
  first_name: "Stay Safe Token Check",
  username: "staysafe_test_bot",
  can_join_groups: true,
  can_read_all_group_messages: false,
  supports_guest_queries: false,
  supports_inline_queries: false,
  needs_inline_query_location: false,
  can_connect_to_business: false,
  has_main_web_app: false,
  has_topics_enabled: false,
  allows_users_to_create_topics: false,
  has_topic_sidebar: false,
  can_manage_bots: false,
  supports_join_request_queries: false,
};

type Call = { method: string; payload: Record<string, unknown> };

function tokenCheck(overrides: Partial<TokenCheck> = {}): TokenCheck {
  return {
    mint: MINT,
    verdict: "looks_ok",
    signals: [],
    data: { market: healthyMarket(), mint: cleanMint(), holders: null, errors: {} },
    checkedAt: "2026-12-08T12:00:00.000Z",
    ...overrides,
  };
}

let calls: Call[];
let check: ReturnType<typeof vi.fn<(mint: string) => Promise<TokenCheck>>>;
let bot: Bot;
let updateId = 0;

function message(text: string, chat: { id: number; type: "private" | "group" } = { id: 42, type: "private" }): Update {
  const entities = text.startsWith("/")
    ? [{ type: "bot_command" as const, offset: 0, length: text.split(" ")[0]?.length ?? 0 }]
    : undefined;
  return {
    update_id: ++updateId,
    message: {
      message_id: updateId,
      date: 1_765_000_000,
      chat: chat.type === "private" ? { id: chat.id, type: "private", first_name: "A" } : { id: chat.id, type: "group", title: "G" },
      from: { id: 7, is_bot: false, first_name: "A" },
      text,
      ...(entities ? { entities } : {}),
    },
  };
}

const sent = () => calls.filter((c) => c.method === "sendMessage");
const lastText = () => String(sent().at(-1)?.payload.text);

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  calls = [];
  check = vi.fn((mint: string) => Promise.resolve(tokenCheck({ mint })));
  bot = createBot("test-bot-token-not-real", { check, limiter: createRateLimiter(CHAT_RATE_LIMIT) }, BOT_INFO);
  bot.api.config.use((_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    return Promise.resolve({ ok: true, result: true as never });
  });
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => logged.mockRestore());

describe("commands", () => {
  it("/start and /help reply with the intro and the usage, as MarkdownV2", async () => {
    await bot.handleUpdate(message("/start"));
    expect(sent()[0]?.payload).toMatchObject({ chat_id: 42, text: START_TEXT, parse_mode: "MarkdownV2" });
    await bot.handleUpdate(message("/help"));
    expect(lastText()).toBe(HELP_TEXT);
    expect(check).not.toHaveBeenCalled();
  });

  it("/check <mint> runs the check and replies with the report", async () => {
    await bot.handleUpdate(message(`/check ${MINT}`));
    expect(check).toHaveBeenCalledWith(MINT);
    expect(calls.map((c) => c.method)).toEqual(["sendChatAction", "sendMessage"]);
    expect(lastText()).toContain("🟢 *No major red flags found*");
    expect(lastText()).toContain(`?mint\\=${MINT}`);
    expect(sent()[0]?.payload).toMatchObject({ parse_mode: "MarkdownV2", link_preview_options: { is_disabled: true } });
  });

  it("/check also works addressed to the bot in a group", async () => {
    await bot.handleUpdate(message(`/check@staysafe_test_bot ${MINT}`, { id: -100, type: "group" }));
    expect(check).toHaveBeenCalledWith(MINT);
  });

  it("/check with an invalid or missing address explains, without checking", async () => {
    await bot.handleUpdate(message("/check not-a-mint"));
    expect(lastText()).toBe(INVALID_MINT_TEXT);
    await bot.handleUpdate(message("/check"));
    expect(lastText()).toBe(CHECK_USAGE_TEXT);
    expect(check).not.toHaveBeenCalled();
  });
});

describe("plain messages", () => {
  it("a mint address pasted alone triggers a check, surrounding whitespace allowed", async () => {
    await bot.handleUpdate(message(`  ${MINT}\n`));
    expect(check).toHaveBeenCalledWith(MINT);
  });

  it("other text gets a hint in private chats and silence in groups", async () => {
    await bot.handleUpdate(message(`is ${MINT} legit?`));
    expect(lastText()).toBe(NOT_A_MINT_HINT_TEXT);
    calls = [];
    await bot.handleUpdate(message("hello", { id: -100, type: "group" }));
    expect(calls).toEqual([]);
    expect(check).not.toHaveBeenCalled();
  });
});

describe("rate limit", () => {
  it(`allows ${CHAT_RATE_LIMIT.limit} checks per chat per minute, then replies kindly`, async () => {
    for (let i = 0; i < CHAT_RATE_LIMIT.limit; i++) await bot.handleUpdate(message(MINT));
    expect(check).toHaveBeenCalledTimes(CHAT_RATE_LIMIT.limit);

    await bot.handleUpdate(message(`/check ${MINT}`));
    expect(check).toHaveBeenCalledTimes(CHAT_RATE_LIMIT.limit);
    expect(lastText()).toMatch(/^You are checking quickly\\\. Please wait \d+ seconds? and try again\\\.$/);

    // Another chat is not affected.
    await bot.handleUpdate(message(MINT, { id: 43, type: "private" }));
    expect(check).toHaveBeenCalledTimes(CHAT_RATE_LIMIT.limit + 1);
  });

  it("/start and /help do not count", async () => {
    for (let i = 0; i < CHAT_RATE_LIMIT.limit + 2; i++) await bot.handleUpdate(message("/help"));
    await bot.handleUpdate(message(MINT));
    expect(check).toHaveBeenCalledTimes(1);
  });
});

describe("errors", () => {
  it("a failed check gets a generic reply and logs only the error kind", async () => {
    check.mockRejectedValue(new SolanaDataError("rpc", "request to https://rpc.solana.test/?api-key=SECRET failed"));
    await bot.handleUpdate(message(MINT));
    expect(lastText()).toBe(ERROR_TEXT);
    expect(logged).toHaveBeenCalledWith("[telegram] check failed", { kind: "rpc" });
    expect(JSON.stringify(logged.mock.calls)).not.toMatch(/rpc\.solana\.test|SECRET|test-bot-token/);
  });

  it("a failing Telegram call is caught and logged by kind, never with the token", async () => {
    bot.api.config.use(() => Promise.reject(new Error("POST https://api.telegram.org/bottest-bot-token-not-real/sendMessage")));
    await expect(handleUpdateSafely(bot, message("/start"))).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledWith("[telegram] update failed", { kind: "unexpected" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("test-bot-token");
  });
});

describe("read-only", () => {
  it("only ever sends messages and chat actions", async () => {
    await bot.handleUpdate(message("/start"));
    await bot.handleUpdate(message(MINT));
    await bot.handleUpdate(message("/check nope"));
    expect(new Set(calls.map((c) => c.method))).toEqual(new Set(["sendMessage", "sendChatAction"]));
  });
});
