import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CoinGeckoError, coingeckoGet } from "@/lib/coingecko/client";
import { jsonResponse, mockFetch } from "../helpers";

const Schema = z.object({ value: z.number() });
const fast = { retryDelayMs: 0 };

async function catchError(promise: Promise<unknown>): Promise<CoinGeckoError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(CoinGeckoError);
    return err as CoinGeckoError;
  }
  throw new Error("expected the request to fail");
}

describe("coingeckoGet", () => {
  it("sends the pro key as a header (not in the URL) and validates the body", async () => {
    const fetch = mockFetch(() => jsonResponse({ value: 1, extra: "dropped" }));
    const data = await coingeckoGet("/ping", Schema, { query: { page: 1 } });

    expect(data).toEqual({ value: 1 });
    const [input, init] = fetch.mock.calls[0]!;
    const url = String(input);
    expect(url).toBe("https://coingecko.test/api/v3/ping?page=1");
    expect(url).not.toContain("test-key-not-real");
    expect(new Headers(init?.headers).get("x-cg-pro-api-key")).toBe("test-key-not-real");
  });

  it("retries once on 429 and then succeeds", async () => {
    let calls = 0;
    const fetch = mockFetch(() => (++calls === 1 ? jsonResponse({}, 429) : jsonResponse({ value: 2 })));
    await expect(coingeckoGet("/x", Schema, fast)).resolves.toEqual({ value: 2 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("retries 5xx only once, then throws a typed http error", async () => {
    const fetch = mockFetch(() => jsonResponse({ error: "boom" }, 503));
    const err = await catchError(coingeckoGet("/x", Schema, fast));
    expect(err.kind).toBe("http");
    expect(err.status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 404", async () => {
    const fetch = mockFetch(() => jsonResponse({ errors: [{ status: "404" }] }, 404));
    const err = await catchError(coingeckoGet("/x", Schema, fast));
    expect(err.kind).toBe("not_found");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("maps 401/403 to unauthorized without retrying", async () => {
    const fetch = mockFetch(() => jsonResponse({}, 401));
    expect((await catchError(coingeckoGet("/x", Schema, fast))).kind).toBe("unauthorized");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("times out", async () => {
    mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const err = await catchError(coingeckoGet("/slow", Schema, { timeoutMs: 10 }));
    expect(err.kind).toBe("timeout");
  });

  it("maps fetch failures to a network error", async () => {
    mockFetch(() => {
      throw new TypeError("fetch failed");
    });
    expect((await catchError(coingeckoGet("/x", Schema))).kind).toBe("network");
  });

  it("rejects a bad shape without echoing response values", async () => {
    mockFetch(() => jsonResponse({ value: "sensitive-looking-payload" }));
    const err = await catchError(coingeckoGet("/x", Schema));
    expect(err.kind).toBe("invalid_response");
    expect(err.message).toContain("value");
    expect(err.message).not.toContain("sensitive-looking-payload");
    expect(err.message).not.toContain("test-key-not-real");
  });

  it("rejects a non-JSON body", async () => {
    mockFetch(() => new Response("<html>oops</html>", { status: 200 }));
    expect((await catchError(coingeckoGet("/x", Schema))).kind).toBe("invalid_response");
  });
});
