import type { ErrorEvent, NodeOptions } from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRequestError, register } from "@/instrumentation";
import { checkEnv, getSentryEnv } from "@/lib/env";
import { initSentry } from "@/lib/observability/init";
import { createRedactor, sentryOptions } from "@/lib/observability/options";
import * as Sentry from "@sentry/nextjs";

vi.mock("@sentry/nextjs", async () => (await import("./fake-sentry")).createFakeSentry());

const DSN = "https://publickey@o1.ingest.sentry.test/1";
const BOT = "123456789:test-bot-token-not-real-000";
const RPC = "https://rpc.solana.test/?api-key=test-rpc-key-not-real";
const ENV = { SENTRY_DSN: DSN, VERCEL_ENV: "production", TELEGRAM_BOT_TOKEN: BOT, SOLANA_RPC_URL: RPC, CRON_SECRET: "test_cron_secret_not_real" };

const init = vi.mocked(Sentry.init);
beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

type SentSpan = Parameters<NonNullable<NodeOptions["beforeSendSpan"]>>[0];

describe("without a usable DSN", () => {
  it.each([undefined, "", "  ", "not a url", "http://k@sentry.test/1"])("SENTRY_DSN=%j never starts Sentry", (dsn) => {
    expect(getSentryEnv({ SENTRY_DSN: dsn })).toBeNull();
    expect(initSentry({ SENTRY_DSN: dsn })).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it("register and onRequestError do nothing with Sentry", async () => {
    vi.stubEnv("SENTRY_DSN", "");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await register();
    await onRequestError(new Error("x"), {} as never, {} as never);
    expect(init).not.toHaveBeenCalled();
    expect(Sentry.captureRequestError).not.toHaveBeenCalled();
  });

  it("warns about an invalid DSN by name only", () => {
    const { warnings } = checkEnv({ COINGECKO_API_KEY: "test-key-not-real", SENTRY_DSN: "nonsense-value" });
    expect(warnings).toContain("SENTRY_DSN is invalid: tracing is off");
    expect(warnings.join()).not.toContain("nonsense-value");
  });
});

describe("with a DSN", () => {
  it.each(["nodejs", "edge"])("starts on the %s runtime", async (runtime) => {
    vi.stubEnv("SENTRY_DSN", DSN);
    vi.stubEnv("NEXT_RUNTIME", runtime);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await register();
    expect(init).toHaveBeenCalledTimes(1);
  });

  it("a Sentry failure does not stop the server", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    init.mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(initSentry(ENV)).toBe(false);
  });

  it("traces everything, collects nothing on its own, and sends no trace headers out", () => {
    const options = sentryOptions(ENV)!;
    expect(options).toMatchObject({
      dsn: DSN,
      environment: "production",
      tracesSampleRate: 1,
      defaultIntegrations: false,
      tracePropagationTargets: [],
      maxBreadcrumbs: 0,
    });
    const flat = (v: unknown): unknown[] => (v !== null && typeof v === "object" ? Object.values(v).flatMap(flat) : [v]);
    expect(flat(options.dataCollection).every((v) => v === false || v === 0)).toBe(true);
    expect(options.dataCollection?.httpBodies).toEqual([]);
  });
});

describe("redaction", () => {
  const redact = createRedactor([BOT, RPC]);

  it("removes secrets, bot tokens and bearer headers, and cuts URLs to their host", () => {
    expect(redact(`GET https://api.telegram.org/bot${BOT}/sendMessage`)).toBe("GET https://api.telegram.org");
    expect(redact("987654321:AAAAAAAAAAAAAAAAAAAAAAAA failed")).toBe("[redacted] failed");
    expect(redact("Authorization: Bearer abc.def")).toBe("Authorization: Bearer [redacted]");
    expect(redact("https://user:pass@rpc.test/v2/key?x=1")).toBe("https://rpc.test");
    expect(redact("chat openai/gpt-oss-20b")).toBe("chat openai/gpt-oss-20b");
  });

  it("applies to spans, and drops query strings", () => {
    const span = {
      name: "GET /api/check?mint=abc",
      attributes: { "http.target": "/api/check?mint=abc", "url.query": "mint=abc", note: `x ${ENV.CRON_SECRET}`, n: 3 },
    } as unknown as SentSpan;
    const out = sentryOptions(ENV)!.beforeSendSpan!(span);
    expect(out.name).toBe("GET /api/check");
    expect(out.attributes).toEqual({ "http.target": "/api/check", note: "x [redacted]", n: 3 });
  });

  it("applies to errors, and drops the request, the user, breadcrumbs and extras", async () => {
    const event = {
      request: { headers: { authorization: "x" } },
      user: { id: "42" },
      breadcrumbs: [{ message: "hi" }],
      extra: { a: 1 },
      message: `m ${ENV.CRON_SECRET}`,
      exception: { values: [{ type: "Error", value: `fetch ${RPC} failed` }] },
      contexts: { nextjs: { request_path: "/x", note: RPC } },
    } as unknown as ErrorEvent;
    const out = JSON.stringify(await sentryOptions(ENV)!.beforeSend!(event, {}));
    expect(out).not.toMatch(/not.real|authorization|"user"|breadcrumbs|extra/);
    expect(out).toContain("fetch [redacted] failed");
  });
});
