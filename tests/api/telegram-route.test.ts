import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/telegram/route";
import { MAX_UPDATE_BYTES } from "@/lib/telegram/limits";
import { getEnv, type Env } from "@/lib/env";
import { getBot, handleUpdateSafely } from "@/lib/telegram/bot";
import { secretTokenMatches } from "@/lib/telegram/secret";

vi.mock("@/lib/env", () => ({ getEnv: vi.fn() }));
vi.mock("@/lib/telegram/bot", () => ({ getBot: vi.fn(), handleUpdateSafely: vi.fn() }));

const TEST_WEBHOOK_SECRET = "test_webhook_secret_not_real-123";
const BASE: Env = {
  COINGECKO_API_KEY: "test-key-not-real",
  COINGECKO_API_BASE: "https://coingecko.test/api/v3",
  SOLANA_RPC_URL: "https://rpc.solana.test",
  TELEGRAM_BOT_TOKEN: "test-bot-token-not-real",
  TELEGRAM_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
  STAYSAFE_LLM_MODEL: "openai/gpt-oss-20b",
};
const BOT = { fake: "bot" };
const UPDATE = { update_id: 1, message: { message_id: 1, text: "/start" } };

function post(body: unknown, secret: string | null = TEST_WEBHOOK_SECRET): NextRequest {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (secret !== null) headers["x-telegram-bot-api-secret-token"] = secret;
  return new NextRequest("https://staysafe.test/api/telegram", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getEnv).mockReturnValue(BASE);
  vi.mocked(getBot).mockReturnValue(Promise.resolve(BOT as never));
  vi.mocked(handleUpdateSafely).mockResolvedValue(undefined);
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => logged.mockRestore());

describe("POST /api/telegram", () => {
  it("hands a valid update with the right secret to the bot", async () => {
    const res = await POST(post(UPDATE));
    expect(res.status).toBe(200);
    expect(handleUpdateSafely).toHaveBeenCalledWith(BOT, UPDATE);
  });

  it.each([
    ["a wrong secret", "wrong_secret_wrong_secret_123"],
    ["a secret differing in the last character", `${TEST_WEBHOOK_SECRET.slice(0, -1)}4`],
    ["a longer secret", `${TEST_WEBHOOK_SECRET}x`],
    ["an empty secret", ""],
    ["no secret header", null],
  ])("rejects %s with 401 and never touches the bot", async (_name, secret) => {
    const res = await POST(post(UPDATE, secret));
    expect(res.status).toBe(401);
    expect(getBot).not.toHaveBeenCalled();
    expect(handleUpdateSafely).not.toHaveBeenCalled();
  });

  it("security F10: refuses an oversized body with 413 before parsing it", async () => {
    const huge = JSON.stringify({ update_id: 2, message: { text: "x".repeat(MAX_UPDATE_BYTES) } });
    const res = await POST(post(huge));
    expect(res.status).toBe(413);
    expect(handleUpdateSafely).not.toHaveBeenCalled();

    // A lying Content-Length is refused straight away too.
    const declared = new NextRequest("https://staysafe.test/api/telegram", {
      method: "POST",
      headers: {
        "x-telegram-bot-api-secret-token": TEST_WEBHOOK_SECRET,
        "content-length": String(MAX_UPDATE_BYTES + 1),
      },
      body: JSON.stringify(UPDATE),
    });
    expect((await POST(declared)).status).toBe(413);
  });

  it("an oversized body without the secret is still a 401: the secret is checked first", async () => {
    const res = await POST(post("x".repeat(MAX_UPDATE_BYTES + 10), "wrong_secret_wrong_secret_123"));
    expect(res.status).toBe(401);
  });

  it("answers 404 when the bot is not configured, whatever the header", async () => {
    vi.mocked(getEnv).mockReturnValue({ ...BASE, TELEGRAM_BOT_TOKEN: undefined });
    expect((await POST(post(UPDATE))).status).toBe(404);
    vi.mocked(getEnv).mockReturnValue({ ...BASE, TELEGRAM_WEBHOOK_SECRET: undefined });
    expect((await POST(post(UPDATE, null))).status).toBe(404);
    expect(handleUpdateSafely).not.toHaveBeenCalled();
  });

  it("rejects a body that is not an update", async () => {
    expect((await POST(post("{not json"))).status).toBe(400);
    expect((await POST(post({ message: {} }))).status).toBe(400);
    expect((await POST(post({ update_id: "1" }))).status).toBe(400);
    expect(handleUpdateSafely).not.toHaveBeenCalled();
  });

  it("returns 500 so Telegram retries when the bot cannot start, logging only the kind", async () => {
    vi.mocked(getBot).mockReturnValue(
      Promise.reject(new Error("https://api.telegram.org/bottest-bot-token-not-real/getMe failed")),
    );
    const res = await POST(post(UPDATE));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("test-bot-token");
    expect(logged).toHaveBeenCalledWith("[api/telegram] bot unavailable", { kind: "unexpected" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("test-bot-token");
  });

  it("refuses other methods", async () => {
    const res = GET();
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("POST");
  });
});

describe("secretTokenMatches", () => {
  it("matches only the exact secret", () => {
    expect(secretTokenMatches(TEST_WEBHOOK_SECRET, TEST_WEBHOOK_SECRET)).toBe(true);
    expect(secretTokenMatches(TEST_WEBHOOK_SECRET.toUpperCase(), TEST_WEBHOOK_SECRET)).toBe(false);
    expect(secretTokenMatches(null, TEST_WEBHOOK_SECRET)).toBe(false);
    expect(secretTokenMatches("", "")).toBe(false);
  });
});
