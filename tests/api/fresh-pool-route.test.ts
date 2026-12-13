import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/fresh-pool/route";
import { ATTRIBUTION, CHECK_RATE_LIMIT, checkRateLimiter, globalRateLimiter } from "@/lib/api/check";
import { CoinGeckoError } from "@/lib/coingecko/client";
import { getFreshPoolMints } from "@/lib/coingecko/new-pools";

vi.mock("@/lib/coingecko/new-pools", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/coingecko/new-pools")>()),
  getFreshPoolMints: vi.fn(),
}));
const mints = vi.mocked(getFreshPoolMints);

const A = "DdM3tRNwKHCH9nUDyMkPvRu6Fpktuy3tDt1Rw2Lhpump";
const SECRETS = ["test-key-not-real", "rpc.solana.test", "coingecko.test", "api-key"];

function request(ip = "203.0.113.9", method = "GET"): NextRequest {
  return new NextRequest("https://staysafe.test/api/fresh-pool", { method, headers: { "x-forwarded-for": ip } });
}

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.resetAllMocks();
  checkRateLimiter.reset();
  globalRateLimiter.reset();
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("GET /api/fresh-pool", () => {
  it("returns one candidate mint with the CoinGecko attribution, never a name", async () => {
    mints.mockResolvedValue([A]);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ mint: A, attribution: ATTRIBUTION });
    // A random pick: never stored by a browser or the CDN.
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("404 when no recent pool qualifies", async () => {
    mints.mockResolvedValue([]);
    const res = await GET(request());
    expect(res.status).toBe(404);
  });

  it("500 without leaking details when CoinGecko fails", async () => {
    mints.mockRejectedValue(new CoinGeckoError("unauthorized", "CoinGecko https://coingecko.test?api-key=test-key-not-real 401"));
    const res = await GET(request());
    expect(res.status).toBe(500);
    const text = await res.text() + JSON.stringify(logged.mock.calls);
    for (const s of SECRETS) expect(text).not.toContain(s);
  });

  it("shares the /api/check rate limit", async () => {
    mints.mockResolvedValue([A]);
    for (let i = 0; i < CHECK_RATE_LIMIT.limit; i++) checkRateLimiter.check("203.0.113.9");
    const res = await GET(request());
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(mints).not.toHaveBeenCalled();
  });

  it("rejects other methods", async () => {
    expect((await POST()).status).toBe(405);
  });
});
