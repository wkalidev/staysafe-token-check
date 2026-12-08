import { describe, expect, it, vi } from "vitest";
import { fetchCheck, fetchFreshPool } from "@/lib/ui/check-api";
import { jsonResponse } from "../helpers";
import { MINT } from "../score/factories";

const okBody = {
  mint: MINT,
  verdict: "looks_ok",
  signals: [],
  data: { market: { status: "not_listed" }, mint: { status: "not_found" }, holders: null, errors: { market: "timeout" } },
  checkedAt: "2026-12-08T12:00:00.000Z",
  attribution: "Data by Coingecko API",
};

// The browser calls a relative URL, so tests/helpers mockFetch (which parses absolute URLs) is not used here.
function mockFetch(respond: () => Response) {
  const fn = vi.fn<(input: string) => Promise<Response>>(() => Promise.resolve().then(respond));
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("fetchCheck", () => {
  it("calls only our own API, with the mint encoded", async () => {
    const fetch = mockFetch(() => jsonResponse(okBody));
    await fetchCheck(MINT);
    const url = fetch.mock.calls[0]?.[0];
    expect(String(url)).toBe(`/api/check?mint=${MINT}`);
  });

  it("returns the validated result", async () => {
    mockFetch(() => jsonResponse(okBody));
    const out = await fetchCheck(MINT);
    expect(out).toMatchObject({ kind: "ok", result: { verdict: "looks_ok", data: { errors: { market: "timeout" } } } });
  });

  it.each([
    [400, {}, { kind: "invalid" }],
    [429, { "Retry-After": "17" }, { kind: "rate_limited", retryAfterSeconds: 17 }],
    [429, {}, { kind: "rate_limited", retryAfterSeconds: null }],
    [500, {}, { kind: "error" }],
    [502, {}, { kind: "error" }],
  ])("status %d -> %j", async (status, headers, expected) => {
    mockFetch(() => jsonResponse({ error: "x" }, status, headers));
    expect(await fetchCheck(MINT)).toEqual(expected);
  });

  it("treats an unexpected response shape as an error", async () => {
    mockFetch(() => jsonResponse({ ...okBody, verdict: "totally_safe" }));
    expect(await fetchCheck(MINT)).toEqual({ kind: "error" });
  });

  it("treats a network failure as an error", async () => {
    mockFetch(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await fetchCheck(MINT)).toEqual({ kind: "error" });
  });
});

describe("fetchFreshPool", () => {
  const A = "DdM3tRNwKHCH9nUDyMkPvRu6Fpktuy3tDt1Rw2Lhpump";

  it("returns the mint from our own route", async () => {
    const fn = mockFetch(() => jsonResponse({ mint: A, attribution: "Data by Coingecko API" }));
    expect(await fetchFreshPool()).toEqual({ kind: "ok", mint: A });
    expect(fn.mock.calls[0]?.[0]).toBe("/api/fresh-pool");
  });

  it("maps 404 to none (the chip hides), 429 to rate_limited, anything else to error", async () => {
    mockFetch(() => jsonResponse({ error: "No fresh pool right now." }, 404));
    expect(await fetchFreshPool()).toEqual({ kind: "none" });
    mockFetch(() => jsonResponse({ error: "slow" }, 429, { "Retry-After": "12" }));
    expect(await fetchFreshPool()).toEqual({ kind: "rate_limited", retryAfterSeconds: 12 });
    mockFetch(() => jsonResponse({ error: "x" }, 500));
    expect(await fetchFreshPool()).toEqual({ kind: "error" });
  });

  it("rejects a response that is not a valid mint", async () => {
    mockFetch(() => jsonResponse({ mint: "not-a-mint" }));
    expect(await fetchFreshPool()).toEqual({ kind: "error" });
    mockFetch(() => Promise.reject(new Error("offline")) as unknown as Response);
    expect(await fetchFreshPool()).toEqual({ kind: "error" });
  });
});
