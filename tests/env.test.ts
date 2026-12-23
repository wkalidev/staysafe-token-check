import { afterEach, describe, expect, it, vi } from "vitest";
import { checkEnv } from "@/lib/env";
import { register } from "@/instrumentation";

// Security F13: configuration mistakes show at startup, by field name only, without stopping the server.

const SECRET_VALUE = "test-key-not-real-0123456789";
const OK = {
  COINGECKO_API_KEY: SECRET_VALUE,
  SOLANA_RPC_URL: "https://rpc.solana.test/?api-key=test-rpc-key-not-real",
  KV_REST_API_URL: "https://feed-store.test",
  KV_REST_API_TOKEN: "test-kv-token-not-real-0123",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("checkEnv", () => {
  it("warns, by name only, when the feed store is not configured", () => {
    const { errors, warnings } = checkEnv({ ...OK, KV_REST_API_URL: undefined, KV_REST_API_TOKEN: "" });
    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      "KV_REST_API_URL and KV_REST_API_TOKEN are unset: the live feed and AI explanations are kept in memory per instance",
    ]);
  });

  it("refuses a feed store URL that is not https", () => {
    expect(checkEnv({ ...OK, KV_REST_API_URL: "http://feed-store.test" }).errors).toEqual([
      "KV_REST_API_URL is missing or invalid",
    ]);
  });

  it("a complete config has no errors or warnings", () => {
    expect(checkEnv(OK)).toEqual({ errors: [], warnings: [] });
  });

  it("names a missing or invalid field without its value", () => {
    const report = checkEnv({ ...OK, COINGECKO_API_KEY: undefined, SOLANA_RPC_URL: "not a url" });
    expect(report.errors).toEqual(["COINGECKO_API_KEY is missing or invalid", "SOLANA_RPC_URL is missing or invalid"]);
    expect(JSON.stringify(report)).not.toContain("not a url");
  });

  it.each([
    [{ ...OK, SOLANA_RPC_URL: "http://rpc.solana.test" }, "SOLANA_RPC_URL is not https"],
    [{ COINGECKO_API_KEY: SECRET_VALUE }, "SOLANA_RPC_URL is unset: the public, rate-limited RPC is used"],
    [{ ...OK, TELEGRAM_BOT_TOKEN: "test-bot-token-not-real-123" }, "TELEGRAM_WEBHOOK_SECRET is unset: the bot webhook answers 404"],
    [{ ...OK, CRON_SECRET: "test_cron_secret_not_real" }, "the scout needs SCOUT_CHANNEL_ID and TELEGRAM_BOT_TOKEN as well as CRON_SECRET"],
  ])("warns about a weakened setup (%#)", (env, warning) => {
    expect(checkEnv(env).warnings).toContain(warning);
  });
});

describe("register (instrumentation)", () => {
  it("logs problems by name and never throws or prints a value", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("COINGECKO_API_KEY", "short");
    vi.stubEnv("SOLANA_RPC_URL", "http://rpc.solana.test/?api-key=test-rpc-key-not-real");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(register()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith("[env] COINGECKO_API_KEY is missing or invalid");
    const logged = JSON.stringify([error.mock.calls, warn.mock.calls]);
    expect(logged).not.toContain("short");
    expect(logged).not.toContain("test-rpc-key-not-real");
  });

  it("does nothing on the edge runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await register();
    expect(error).not.toHaveBeenCalled();
  });
});
