import "server-only";

export type RateLimitResult = { ok: true; remaining: number } | { ok: false; retryAfterSeconds: number };

export type RateLimiter = {
  check(key: string, now?: number): RateLimitResult;
  reset(): void;
};

/**
 * Fixed-window, in-memory rate limiter.
 *
 * Best effort only: state lives in this server instance's memory, so it resets on every cold
 * start and each serverless instance counts separately. A client spread across instances can
 * exceed the limit. Use a shared store (e.g. Redis/KV) if a hard limit is ever needed.
 */
export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = 10_000,
}: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();

  function prune(now: number): void {
    for (const [key, w] of windows) if (w.resetAt <= now) windows.delete(key);
    // Still full (e.g. many distinct IPs inside one window): drop the oldest entries.
    while (windows.size >= maxKeys) {
      const oldest = windows.keys().next().value;
      if (oldest === undefined) break;
      windows.delete(oldest);
    }
  }

  return {
    check(key, now = Date.now()) {
      let w = windows.get(key);
      if (!w || w.resetAt <= now) {
        if (!w && windows.size >= maxKeys) prune(now);
        windows.delete(key);
        w = { count: 0, resetAt: now + windowMs };
        windows.set(key, w);
      }
      if (w.count >= limit) {
        return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((w.resetAt - now) / 1000)) };
      }
      w.count += 1;
      return { ok: true, remaining: limit - w.count };
    },
    reset() {
      windows.clear();
    },
  };
}
