import "server-only";
import { getFeedRecorder } from "@/lib/feed/store";
import { toFeedResponse, type FeedResponse } from "./feed";

/** The page waits at most this long for the store; past it the browser loads the feed itself, as before. */
export const INITIAL_FEED_TIMEOUT_MS = 800;

/**
 * The feed's first page and the day's counters for the home page's first HTML, so crawlers, link previews and
 * visitors without JavaScript see real numbers. Reads our own store only (cached per instance), never CoinGecko
 * or the RPC. Null when the store is slow, down or empty: a failed read must not be shown as "0 tokens". Never throws.
 */
export async function initialFeed(timeoutMs = INITIAL_FEED_TIMEOUT_MS): Promise<FeedResponse | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const items = await Promise.race([getFeedRecorder().read(), timeout]);
    if (!items || items.length === 0) return null;
    return toFeedResponse(items, { filter: "latest", source: "all", page: 0 }, Date.now());
  } catch {
    console.error("[home] feed read failed", { kind: "unexpected" });
    return null;
  } finally {
    clearTimeout(timer);
  }
}
