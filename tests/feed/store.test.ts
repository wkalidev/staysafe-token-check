import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedItem } from "@/lib/feed/item";
import { FEED_KEY, createFeedRecorder, createMemoryStore, createRedisStore, type FeedStore } from "@/lib/feed/store";
import { jsonResponse } from "../helpers";

const MINT_A = "So11111111111111111111111111111111111111112";
const MINT_B = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const FAKE_KV_CREDENTIAL = "test-kv-token-not-real-0123";

function item(mint: string, checkedAt = "2026-12-13T10:00:00.000Z"): FeedItem {
  return {
    mint,
    name: "N",
    symbol: "S",
    nameHidden: false,
    verdict: "looks_ok",
    reasons: [],
    critical: 0,
    warnings: 0,
    impersonation: false,
    newPool: false,
    poolCreatedAt: null,
    verified: false,
    source: "check",
    checks: 1,
    firstSeenAt: checkedAt,
    checkedAt,
  };
}

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("createRedisStore", () => {
  it("sends one command per request with the token in a header, never the URL", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init! });
      const [cmd] = JSON.parse(String(init!.body)) as string[];
      return cmd === "GET" ? jsonResponse({ result: JSON.stringify([item(MINT_A)]) }) : jsonResponse({ result: "OK" });
    });
    const store = createRedisStore("https://feed-store.test", FAKE_KV_CREDENTIAL, fetchImpl as typeof fetch);
    expect(await store.read()).toEqual([item(MINT_A)]);
    await store.write([item(MINT_B)]);
    expect(calls.map((c) => c.url)).toEqual(["https://feed-store.test", "https://feed-store.test"]);
    expect(calls.every((c) => !c.url.includes(FAKE_KV_CREDENTIAL))).toBe(true);
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${FAKE_KV_CREDENTIAL}`);
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual(["SET", FEED_KEY, JSON.stringify([item(MINT_B)])]);
  });

  it("reads an empty, missing or corrupt value as an empty feed", async () => {
    for (const result of [null, "not json", JSON.stringify({ a: 1 }), 42]) {
      const store = createRedisStore("https://feed-store.test", FAKE_KV_CREDENTIAL, (async () => jsonResponse({ result })) as typeof fetch);
      expect(await store.read()).toEqual([]);
    }
  });

  it("throws a kind, never the URL or token, on HTTP errors and odd responses", async () => {
    const http = createRedisStore("https://feed-store.test", FAKE_KV_CREDENTIAL, (async () => jsonResponse({ error: "x" }, 401)) as typeof fetch);
    await expect(http.read()).rejects.toMatchObject({ kind: "http" });
    const odd = createRedisStore("https://feed-store.test", FAKE_KV_CREDENTIAL, (async () => jsonResponse(["nope"])) as typeof fetch);
    await expect(odd.read()).rejects.toMatchObject({ kind: "invalid_response" });
    await http.read().catch((err: Error) => {
      expect(err.message).not.toContain(FAKE_KV_CREDENTIAL);
      expect(err.message).not.toContain("feed-store.test");
    });
  });
});

describe("createFeedRecorder", () => {
  function counting(): FeedStore & { writes: number } {
    const inner = createMemoryStore();
    const store = {
      kind: "memory" as const,
      writes: 0,
      read: () => inner.read(),
      write: async (items: readonly FeedItem[]) => {
        store.writes++;
        await inner.write(items);
      },
    };
    return store;
  }

  it("dedupes by mint and batches writes: one deferred write per interval, never a lost item", async () => {
    let t = 0;
    const waits: number[] = [];
    let wake: () => void = () => {};
    const sleep = (ms: number) => {
      waits.push(ms);
      return new Promise<void>((resolve) => {
        wake = () => {
          t += ms;
          resolve();
        };
      });
    };
    const store = counting();
    const rec = createFeedRecorder(store, { now: () => t, minWriteIntervalMs: 10_000, mintCooldownMs: 0, readCacheMs: 0, sleep });

    await rec.record([item(MINT_A)]); // first write of the instance: straight away
    expect(store.writes).toBe(1);

    t = 1_000;
    const second = rec.record([item(MINT_B, "2026-12-13T10:01:00.000Z")]);
    const third = rec.record([item(MINT_A, "2026-12-13T10:02:00.000Z")]); // joins the scheduled write
    expect(waits).toEqual([9_000]); // the rest of the interval, scheduled once
    expect((await rec.read()).map((i) => i.mint)).toEqual([MINT_A, MINT_B]); // readable while waiting
    expect(store.writes).toBe(1);

    wake();
    await Promise.all([second, third]);
    expect(store.writes).toBe(2);
    const stored = await store.read();
    expect(stored.map((i) => i.mint)).toEqual([MINT_A, MINT_B]);
    expect(stored[0]!.checks).toBe(2);
  });

  it("skips a mint seen again within the cooldown, unless forced (the scout)", async () => {
    let t = 0;
    const store = counting();
    const rec = createFeedRecorder(store, { now: () => t, minWriteIntervalMs: 0, mintCooldownMs: 60_000, readCacheMs: 0 });
    await rec.record([item(MINT_A)]);
    t = 10_000;
    await rec.record([item(MINT_A, "2026-12-13T10:05:00.000Z")]);
    expect((await store.read())[0]!.checks).toBe(1);
    await rec.record([item(MINT_A, "2026-12-13T10:06:00.000Z")], { force: true });
    expect((await store.read())[0]!.checks).toBe(2);
  });

  it("never throws: a failing store keeps the items for the next write and logs a kind only", async () => {
    let fail = true;
    const inner = createMemoryStore();
    const store: FeedStore = {
      kind: "redis",
      read: async () => {
        if (fail) throw new Error(`secret https://feed-store.test ${FAKE_KV_CREDENTIAL}`);
        return inner.read();
      },
      write: (items) => inner.write(items),
    };
    const rec = createFeedRecorder(store, { now: () => 0, minWriteIntervalMs: 0, mintCooldownMs: 0, readCacheMs: 0 });
    await expect(rec.record([item(MINT_A)])).resolves.toBeUndefined();
    expect(await rec.read()).toEqual([item(MINT_A)]); // still served from memory
    expect(JSON.stringify(logged.mock.calls)).not.toContain(FAKE_KV_CREDENTIAL);
    fail = false;
    await rec.record([item(MINT_B, "2026-12-13T10:01:00.000Z")]);
    expect((await inner.read()).map((i) => i.mint).sort()).toEqual([MINT_A, MINT_B].sort());
  });
});
