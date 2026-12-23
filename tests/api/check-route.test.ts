import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, PATCH, POST, PUT } from "@/app/api/check/route";
import { ATTRIBUTION, CHECK_RATE_LIMIT, GLOBAL_RATE_LIMIT, checkRateLimiter, globalRateLimiter } from "@/lib/api/check";
import { CoinGeckoError } from "@/lib/coingecko/client";
import { checkToken, type TokenCheck } from "@/lib/score/check";
import { SolanaDataError } from "@/lib/solana/rpc";
import { AUTHORITY, MINT, cleanMint, healthyMarket } from "../score/factories";

vi.mock("@/lib/score/check", () => ({ checkToken: vi.fn() }));
// after() needs a live request scope: here it runs the callback straight away, so the feed hook is exercised.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => unknown) => void fn(),
}));
const recorded = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/feed/store", () => ({
  getFeedRecorder: () => ({ record: async (items: unknown[]) => void recorded.push(items), read: async () => [] }),
}));
const check = vi.mocked(checkToken);

// Values from vitest.config env: if any of these reach a response or a log, a secret leaked.
const SECRETS = ["test-key-not-real", "rpc.solana.test", "coingecko.test", "api-key"];

function request(query: string, ip = "203.0.113.7", method = "GET"): NextRequest {
  return new NextRequest(`https://staysafe.test/api/check${query}`, {
    method,
    headers: { "x-forwarded-for": `${ip}, 10.0.0.1` },
  });
}

function tokenCheck(overrides: Partial<TokenCheck> = {}): TokenCheck {
  return {
    mint: MINT,
    verdict: "looks_ok",
    signals: [],
    data: {
      market: healthyMarket(),
      mint: cleanMint(),
      holders: {
        source: "coingecko",
        top10Share: 20,
        otherShare: 20,
        ownersChecked: true,
        holders: [{ address: AUTHORITY, label: null, percentage: 20, infrastructure: false }],
      },
      errors: {},
    },
    checkedAt: "2026-12-08T12:00:00.000Z",
    ...overrides,
  };
}

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  checkRateLimiter.reset();
  globalRateLimiter.reset();
  check.mockResolvedValue(tokenCheck());
  recorded.length = 0;
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  logged.mockRestore();
});

const expectNoSecrets = (text: string) => {
  for (const secret of SECRETS) expect(text).not.toContain(secret);
};

describe("GET /api/check", () => {
  it("returns the check for a valid mint", async () => {
    const res = await GET(request(`?mint=${MINT}`));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(check).toHaveBeenCalledWith(MINT);
    expect(body).toMatchObject({ mint: MINT, verdict: "looks_ok", signals: [], checkedAt: "2026-12-08T12:00:00.000Z" });
    expect(Object.keys(body).sort()).toEqual(["attribution", "checkedAt", "data", "mint", "signals", "verdict"]);
    expect(body.data.market).toMatchObject({ status: "listed", totalLiquidityUsd: 250_000, skippedPools: 0 });
    expect(body.data.mint).toMatchObject({ status: "ok", mintAuthority: null });
  });

  it("always carries the CoinGecko attribution", async () => {
    const body = await (await GET(request(`?mint=${MINT}`))).json();
    expect(body.attribution).toBe(ATTRIBUTION);
    expect(ATTRIBUTION).toBe("Data by CoinGecko API");
  });

  it("trims whitespace around the mint", async () => {
    const res = await GET(request(`?mint=%20${MINT}%20`));
    expect(res.status).toBe(200);
    expect(check).toHaveBeenCalledWith(MINT);
  });

  it.each([
    ["missing", ""],
    ["empty", "?mint="],
    ["not base58", "?mint=<script>alert(1)</script>"],
    ["too short", "?mint=abc"],
    ["too long", `?mint=${MINT}${MINT}`],
    ["repeated", `?mint=${MINT}&mint=${MINT}`],
  ])("400 for %s input, without echoing it", async (_case, query) => {
    const res = await GET(request(query));
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "Invalid or missing mint address." });
    expect(text).not.toContain("script");
    expect(text).not.toContain("abc");
    expect(check).not.toHaveBeenCalled();
  });

  it(`429 with Retry-After after ${CHECK_RATE_LIMIT.limit} requests per minute from one IP`, async () => {
    for (let i = 0; i < CHECK_RATE_LIMIT.limit; i++) {
      expect((await GET(request(`?mint=${MINT}`))).status).toBe(200);
    }
    const res = await GET(request(`?mint=${MINT}`));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(Number(res.headers.get("Retry-After"))).toBeLessThanOrEqual(60);
    expect(await res.json()).toEqual({ error: "Too many requests. Try again shortly." });
    expect(check).toHaveBeenCalledTimes(CHECK_RATE_LIMIT.limit);
  });

  it(`security F7: a global limit of ${GLOBAL_RATE_LIMIT.limit} per minute caps many IPs together`, async () => {
    for (let i = 0; i < GLOBAL_RATE_LIMIT.limit; i++) {
      expect((await GET(request(`?mint=${MINT}`, `10.1.${Math.floor(i / 250)}.${i % 250}`))).status).toBe(200);
    }
    const res = await GET(request(`?mint=${MINT}`, "192.0.2.99"));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(check).toHaveBeenCalledTimes(GLOBAL_RATE_LIMIT.limit);
  });

  it("security F7: a finished check is cached by the CDN per mint; errors never are", async () => {
    const ok = await GET(request(`?mint=${MINT}`));
    expect(ok.headers.get("Cache-Control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=60");

    check.mockResolvedValue(tokenCheck({ data: { ...tokenCheck().data, errors: { market: "timeout" } } }));
    const partial = await GET(request(`?mint=${MINT}`));
    expect(partial.headers.get("Cache-Control")).toBe("public, max-age=0, s-maxage=15, stale-while-revalidate=15");

    expect((await GET(request("?mint=bad"))).headers.get("Cache-Control")).toBe("no-store");
    check.mockRejectedValue(new Error("down"));
    expect((await GET(request(`?mint=${MINT}`))).headers.get("Cache-Control")).toBe("no-store");
  });

  it("rate limits per IP, and counts invalid requests too", async () => {
    for (let i = 0; i < CHECK_RATE_LIMIT.limit; i++) await GET(request("?mint=bad", "198.51.100.1"));
    expect((await GET(request(`?mint=${MINT}`, "198.51.100.1"))).status).toBe(429);
    expect((await GET(request(`?mint=${MINT}`, "198.51.100.2"))).status).toBe(200);
  });

  it.each([
    ["CoinGecko", new CoinGeckoError("unauthorized", "GET https://coingecko.test/api/v3 401 test-key-not-real", 401)],
    ["Solana", new SolanaDataError("rpc", "request to https://rpc.solana.test/?api-key=abc failed")],
    ["unknown", new Error("boom at https://rpc.solana.test/?api-key=abc")],
  ])("500 with a generic message on an unexpected %s error, logging the kind only", async (_case, err) => {
    check.mockRejectedValue(err);
    const res = await GET(request(`?mint=${MINT}`));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "Something went wrong. Try again later." });
    expectNoSecrets(text);

    expect(logged).toHaveBeenCalledTimes(1);
    const log = JSON.stringify(logged.mock.calls);
    expectNoSecrets(log);
    expect(log).toMatch(/"kind":"(unauthorized|rpc|unexpected)"/);
  });

  it("never puts secrets or internal fields in the body, even if checkToken returned them", async () => {
    const leaky = tokenCheck({
      data: {
        market: {
          ...healthyMarket({ skippedPools: 2 }),
          topHolders: { holders: [], top10Share: 20, lastUpdatedAt: null },
          rawResponse: { apiKey: "test-key-not-real" },
        } as never,
        mint: { ...cleanMint(), rpcUrl: "https://rpc.solana.test/?api-key=abc" } as never,
        holders: null,
        errors: { market: "GET https://coingecko.test/api/v3?x_cg_pro_api_key=test-key-not-real", mint: "timeout" },
      },
      signals: [{ id: "new_pool", severity: "warn", label: "l", detail: "d", debug: "rpc.solana.test" } as never],
    });
    check.mockResolvedValue(leaky);

    const text = await (await GET(request(`?mint=${MINT}`))).text();
    expectNoSecrets(text);
    const body = JSON.parse(text);
    expect(body.data.errors).toEqual({ market: "unexpected", mint: "timeout" });
    expect(body.data.market.skippedPools).toBe(2);
    expect(body.data.market).not.toHaveProperty("topHolders");
    expect(body.data.market).not.toHaveProperty("rawResponse");
    expect(body.data.mint).not.toHaveProperty("rpcUrl");
    expect(body.signals).toEqual([{ id: "new_pool", severity: "warn", label: "l", detail: "d" }]);
  });

  it("passes not_listed and not_a_mint results through", async () => {
    check.mockResolvedValue(
      tokenCheck({
        verdict: "unknown",
        data: { market: { status: "not_listed" }, mint: { status: "not_a_mint", owner: AUTHORITY }, holders: null, errors: {} },
      }),
    );
    const body = await (await GET(request(`?mint=${MINT}`))).json();
    expect(body.data.market).toEqual({ status: "not_listed" });
    expect(body.data.mint).toEqual({ status: "not_a_mint", owner: AUTHORITY });
  });
});

describe("other methods", () => {
  it.each([
    ["POST", POST],
    ["PUT", PUT],
    ["PATCH", PATCH],
    ["DELETE", DELETE],
  ])("%s -> 405 with Allow: GET", async (_method, handler) => {
    const res = await handler();
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("GET");
    expect(check).not.toHaveBeenCalled();
  });
});

describe("GET /api/check: live feed", () => {
  it("records a finished check of a listed mint: mint, name and verdict, nothing about the caller", async () => {
    const res = await GET(request(`?mint=${MINT}`, "198.51.100.23"));
    expect(res.status).toBe(200);
    expect(recorded).toHaveLength(1);
    const [item] = recorded[0] as Record<string, unknown>[];
    expect(item).toMatchObject({ mint: MINT, verdict: "looks_ok", source: "check" });
    const text = JSON.stringify(recorded);
    expect(text).not.toContain("198.51.100.23");
    expect(text).not.toContain(AUTHORITY); // a holder's wallet is never stored
  });

  it("never records an address that is not a mint (a pasted wallet)", async () => {
    check.mockResolvedValue(tokenCheck({ data: { ...tokenCheck().data, mint: { status: "not_a_mint", owner: AUTHORITY } } }));
    await GET(request(`?mint=${MINT}`));
    expect(recorded).toEqual([]);
  });

  it("does not record failed checks", async () => {
    check.mockRejectedValue(new Error("boom"));
    await GET(request(`?mint=${MINT}`));
    expect(recorded).toEqual([]);
  });
});
