import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, POST, PUT } from "@/app/api/scout/route";
import { getEnv, type Env } from "@/lib/env";
import { getScout } from "@/lib/scout";

vi.mock("@/lib/env", () => ({ getEnv: vi.fn() }));
vi.mock("@/lib/scout", () => ({ getScout: vi.fn(), scoutErrorKind: () => "timeout" }));

const TEST_CRON_SECRET = "test_cron_secret_not_real-12345";
const BASE: Env = {
  COINGECKO_API_KEY: "test-key-not-real",
  COINGECKO_API_BASE: "https://coingecko.test/api/v3",
  SOLANA_RPC_URL: "https://rpc.solana.test",
  TELEGRAM_BOT_TOKEN: "test-bot-token-not-real",
  STAYSAFE_LLM_MODEL: "openai/gpt-oss-20b",
  CRON_SECRET: TEST_CRON_SECRET,
  SCOUT_CHANNEL_ID: "@staysafe_scout",
};
const OUTCOME = { status: "already_posted", day: "2026-12-09" };

function request(method: string, authorization: string | null): NextRequest {
  const headers: Record<string, string> = {};
  if (authorization !== null) headers.authorization = authorization;
  return new NextRequest("https://staysafe.test/api/scout", { method, headers });
}

let run: ReturnType<typeof vi.fn>;
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getEnv).mockReturnValue(BASE);
  run = vi.fn().mockResolvedValue(OUTCOME);
  vi.mocked(getScout).mockReturnValue({ run } as never);
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("/api/scout", () => {
  it.each([
    ["GET (Vercel Cron)", GET, "GET"],
    ["POST (manual run)", POST, "POST"],
  ] as const)("%s with the secret runs the scout", async (_name, handler, method) => {
    const res = await handler(request(method, `Bearer ${TEST_CRON_SECRET}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(OUTCOME);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no header", null],
    ["a wrong secret", "Bearer wrong_secret_wrong_secret_1"],
    ["the secret without Bearer", TEST_CRON_SECRET],
    ["a longer secret", `Bearer ${TEST_CRON_SECRET}x`],
    ["an empty bearer", "Bearer "],
  ])("refuses %s with 401 and never runs", async (_name, authorization) => {
    for (const [handler, method] of [[GET, "GET"], [POST, "POST"]] as const) {
      const res = await handler(request(method, authorization));
      expect(res.status).toBe(401);
    }
    expect(getScout).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("does not exist without CRON_SECRET", async () => {
    vi.mocked(getEnv).mockReturnValue({ ...BASE, CRON_SECRET: undefined });
    expect((await GET(request("GET", `Bearer ${TEST_CRON_SECRET}`))).status).toBe(404);
    expect(run).not.toHaveBeenCalled();
  });

  it("answers 503 when the bot or the channel is not configured", async () => {
    vi.mocked(getScout).mockReturnValue(null);
    expect((await POST(request("POST", `Bearer ${TEST_CRON_SECRET}`))).status).toBe(503);
  });

  it("a failed run answers 500 and logs the kind only", async () => {
    run.mockRejectedValue(new Error("https://api.telegram.org/bottest-bot-token-not-real/sendMessage"));
    const res = await POST(request("POST", `Bearer ${TEST_CRON_SECRET}`));
    expect(res.status).toBe(500);
    expect(logged).toHaveBeenCalledWith("[api/scout] run failed", { kind: "timeout" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("test-bot-token");
    expect(JSON.stringify(await res.json())).not.toContain("test-bot-token");
  });

  it("other methods are not allowed", async () => {
    for (const handler of [PUT, DELETE]) expect((await handler()).status).toBe(405);
  });

  it("is scheduled once a day by Vercel Cron", () => {
    const config = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] };
    expect(config.crons).toEqual([{ path: "/api/scout", schedule: expect.stringMatching(/^\d+ \d+ \* \* \*$/) }]);
  });
});
