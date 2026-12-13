import "server-only";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { FEED_CAP, mergeFeed, parseStoredFeed, type FeedItem } from "./item";

// Where the feed lives. With KV_REST_API_URL and KV_REST_API_TOKEN set (an Upstash Redis database, e.g. from the
// Vercel Marketplace), every server instance shares one list under one key. Without them the list is kept in this
// instance's memory: it still works, but each instance shows only what it saw since it started.
//
// The whole list (at most FEED_CAP short records) is one JSON value, read, merged and written back. Two instances
// flushing in the same moment can lose one batch; for a best-effort feed that is accepted (see AUDIT.md).

export type FeedStore = {
  kind: "redis" | "memory";
  read(): Promise<FeedItem[]>;
  write(items: readonly FeedItem[]): Promise<void>;
};

export const FEED_KEY = "staysafe:feed:v1";
const TIMEOUT_MS = 3_000;

export function createMemoryStore(): FeedStore {
  let items: FeedItem[] = [];
  return {
    kind: "memory",
    read: async () => items,
    write: async (next) => {
      items = [...next];
    },
  };
}

const RedisResultSchema = z.object({ result: z.unknown() });

export class FeedStoreError extends Error {
  constructor(readonly kind: "timeout" | "http" | "invalid_response" | "network") {
    super(`feed store: ${kind}`);
  }
}

/** Upstash's REST API: one command per POST, the token in the Authorization header (never in a URL). */
export function createRedisStore(url: string, token: string, fetchImpl: typeof fetch = fetch): FeedStore {
  async function command(args: (string | number)[]): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (err) {
      throw new FeedStoreError(err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network");
    }
    if (!res.ok) throw new FeedStoreError("http");
    const parsed = RedisResultSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new FeedStoreError("invalid_response");
    return parsed.data.result;
  }

  return {
    kind: "redis",
    async read() {
      const raw = await command(["GET", FEED_KEY]);
      if (typeof raw !== "string") return [];
      try {
        return parseStoredFeed(JSON.parse(raw));
      } catch {
        return [];
      }
    },
    async write(items) {
      await command(["SET", FEED_KEY, JSON.stringify(items.slice(0, FEED_CAP))]);
    },
  };
}

export type FeedRecorder = {
  /** Queues items; writes them now if the last write is old enough (or `force`). Never throws. */
  record(items: readonly FeedItem[], options?: { force?: boolean }): Promise<void>;
  /** Items from the store, cached for a few seconds per instance. Empty list on a store error. */
  read(): Promise<FeedItem[]>;
};

export type RecorderOptions = {
  now?: () => number;
  /**
   * Writes at most this often per instance. Items recorded in between wait for one scheduled write at the end of the
   * interval; record() resolves only after it, so the caller's after() keeps the function alive until they are stored.
   */
  minWriteIntervalMs?: number;
  /** Waits for the scheduled write. Tests replace it to skip real time. */
  sleep?: (ms: number) => Promise<void>;
  /** A mint recorded again within this long by a visitor's check is skipped (repeat checks never reach the store). */
  mintCooldownMs?: number;
  readCacheMs?: number;
};

/**
 * Batches writes so a busy instance costs the store about two commands every 10 seconds, whatever the traffic.
 * Errors are logged by kind only.
 */
export function createFeedRecorder(store: FeedStore, options: RecorderOptions = {}): FeedRecorder {
  const now = options.now ?? Date.now;
  const minWriteIntervalMs = options.minWriteIntervalMs ?? 10_000;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const mintCooldownMs = options.mintCooldownMs ?? 10 * 60_000;
  const readCacheMs = options.readCacheMs ?? 10_000;

  let pending: FeedItem[] = [];
  let lastWrite = -Infinity;
  const recentMints = new Map<string, number>();
  let cached: { at: number; items: FeedItem[] } | null = null;
  let writing: Promise<void> | null = null;

  function pruneRecent(t: number) {
    for (const [mint, at] of recentMints) if (t - at > mintCooldownMs) recentMints.delete(mint);
  }

  async function flush(): Promise<void> {
    const batch = pending;
    pending = [];
    lastWrite = now();
    try {
      const merged = mergeFeed(await store.read(), batch);
      await store.write(merged);
      cached = { at: now(), items: merged };
    } catch (err) {
      pending = mergeFeed(batch, pending); // keep them for the next write
      console.error("[feed] write failed", { kind: err instanceof FeedStoreError ? err.kind : "unexpected" });
    }
  }

  return {
    async record(items, { force = false } = {}) {
      const t = now();
      pruneRecent(t);
      for (const item of items) {
        if (!force && recentMints.has(item.mint)) continue;
        recentMints.set(item.mint, t);
        pending = mergeFeed(pending, [item]);
      }
      // A write already running or scheduled takes everything pending when it starts. Items that arrived while it
      // was writing get one more write; a failed write keeps them for the next record() (no retry loop).
      if (writing) await writing;
      if (pending.length === 0) return;
      if (writing) return writing;
      const wait = force ? 0 : Math.max(0, minWriteIntervalMs - (now() - lastWrite));
      writing = (wait > 0 ? sleep(wait) : Promise.resolve()).then(flush).finally(() => {
        writing = null;
      });
      await writing;
    },
    async read() {
      const t = now();
      if (cached && t - cached.at < readCacheMs) return mergeFeed(cached.items, pending);
      try {
        const items = await store.read();
        cached = { at: t, items };
        return mergeFeed(items, pending);
      } catch (err) {
        console.error("[feed] read failed", { kind: err instanceof FeedStoreError ? err.kind : "unexpected" });
        return mergeFeed(cached?.items ?? [], pending);
      }
    },
  };
}

let recorder: FeedRecorder | null = null;

/** The recorder for this server instance, on the shared store when it is configured. */
export function getFeedRecorder(): FeedRecorder {
  if (!recorder) {
    const env = getEnv();
    const store =
      env.KV_REST_API_URL && env.KV_REST_API_TOKEN
        ? createRedisStore(env.KV_REST_API_URL, env.KV_REST_API_TOKEN)
        : createMemoryStore();
    recorder = createFeedRecorder(store);
  }
  return recorder;
}
