import * as Sentry from "@sentry/nextjs";
import type { BotFullInfo, Update } from "grammy/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createExplainer } from "@/lib/explain/ai";
import { createRateLimiter } from "@/lib/rate-limit";
import { createBot } from "@/lib/telegram/bot";
import { MINT, cleanMint, healthyMarket } from "../score/factories";
import type { FakeSentry } from "./fake-sentry";

vi.mock("@sentry/nextjs", async () => (await import("./fake-sentry")).createFakeSentry());
const fake = Sentry as unknown as FakeSentry;

const CHAT_ID = 987654321;
const QUESTION = "why are so many pools fake?";
const TRIGGER = "staysafe.followup.trigger";

function newBot() {
  const bot = createBot(
    "123:TEST",
    {
      check: (mint) =>
        Promise.resolve({
          mint,
          verdict: "looks_ok",
          signals: [],
          data: { market: healthyMarket(), mint: cleanMint(), holders: null, errors: {} },
          checkedAt: "2026-12-08T12:00:00.000Z",
        }),
      limiter: createRateLimiter({ limit: 100, windowMs: 60_000 }),
      explainer: createExplainer({ client: null }),
    },
    { id: 1, is_bot: true, first_name: "B", username: "b_bot" } as BotFullInfo,
  );
  bot.api.config.use(() => Promise.resolve({ ok: true, result: true } as never));
  return bot;
}

/** One update inside a request span, as Next.js provides it. Returns that span and the follow-up run, if any. */
async function send(bot: ReturnType<typeof newBot>, text: string, repliedText?: string) {
  fake.spans.length = 0;
  const chat = { id: CHAT_ID, type: "private" as const, first_name: "Secretname" };
  const message = {
    message_id: 1,
    date: 1,
    chat,
    from: { id: 7, is_bot: false, first_name: "Secretname" },
    text,
    ...(repliedText ? { reply_to_message: { message_id: 1, date: 1, chat, from: { id: 1, is_bot: true, first_name: "B" }, text: repliedText } } : {}),
  };
  await fake.startSpan({ name: "request" }, () => bot.handleUpdate({ update_id: 1, message } as unknown as Update));
  return { request: fake.spans[0]!, run: fake.spans.find((s) => s.name === "invoke_agent telegram-follow-up") };
}

describe("staysafe.followup.trigger", () => {
  beforeEach(() => vi.clearAllMocks());

  it("glossary without a report, recent_report after one, reply for a reply", async () => {
    const bot = newBot();
    const before = await send(bot, QUESTION);
    expect(before.request.attributes[TRIGGER]).toBe("glossary");
    expect(before.run).toBeUndefined();

    expect((await send(bot, MINT)).request.attributes).not.toHaveProperty(TRIGGER);

    const after = await send(bot, QUESTION);
    expect(after.request.attributes[TRIGGER]).toBe("recent_report");
    expect(after.run?.attributes[TRIGGER]).toBe("recent_report");
    const sent = JSON.stringify(fake.spans.map((s) => [s.name, s.attributes, s.status]));
    for (const secret of [QUESTION, String(CHAT_ID), "Secretname", MINT]) expect(sent).not.toContain(secret);

    const reply = await send(bot, QUESTION, `Mint: ${MINT}`);
    expect(reply.request.attributes[TRIGGER]).toBe("reply");
    expect(reply.run?.attributes[TRIGGER]).toBe("reply");
  });
});
