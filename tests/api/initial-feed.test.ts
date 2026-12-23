import { beforeEach, describe, expect, it, vi } from "vitest";
import { initialFeed } from "@/lib/api/initial-feed";
import type { FeedItem } from "@/lib/feed/item";
import { FEED_PAGE_SIZE } from "@/lib/feed/query";

const store = vi.hoisted(() => ({ read: async (): Promise<unknown[]> => [] }));
vi.mock("@/lib/feed/store", () => ({ getFeedRecorder: () => ({ read: () => store.read(), record: async () => {} }) }));

function item(i: number): FeedItem {
  const now = new Date().toISOString();
  return {
    mint: `So1111111111111111111111111111111111111111${String(i).padStart(2, "1")}`,
    name: `Token ${i}`,
    symbol: "T",
    nameHidden: false,
    verdict: "caution",
    reasons: [{ severity: "warn", label: "Low liquidity" }],
    critical: 0,
    warnings: 1,
    impersonation: false,
    newPool: true,
    poolCreatedAt: now,
    verified: false,
    source: "scout",
    checks: 1,
    firstSeenAt: now,
    checkedAt: now,
  };
}

beforeEach(() => {
  store.read = async () => [];
});

describe("initialFeed", () => {
  it("returns the first page and the day's counters", async () => {
    store.read = async () => Array.from({ length: 12 }, (_, i) => item(i));
    const feed = await initialFeed();
    expect(feed?.items).toHaveLength(FEED_PAGE_SIZE);
    expect(feed?.stats).toEqual({ scanned: 12, flagged: 12, impersonation: 0, ok: 0 });
    expect(feed?.nextPage).toBe(1);
    // Internal counts stay on the server, as in /api/feed.
    expect(feed?.items[0]).not.toHaveProperty("warnings");
  });

  it("is null, never zeros, when the store is empty", async () => {
    expect(await initialFeed()).toBeNull();
  });

  it("is null when the store is slower than the limit, so the page never waits on it", async () => {
    store.read = () => new Promise(() => {});
    expect(await initialFeed(5)).toBeNull();
  });

  it("is null when the read fails, logged by kind only", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    store.read = async () => {
      throw new Error("https://kv.example/token");
    };
    expect(await initialFeed()).toBeNull();
    expect(logged).toHaveBeenCalledWith("[home] feed read failed", { kind: "unexpected" });
    logged.mockRestore();
  });
});
