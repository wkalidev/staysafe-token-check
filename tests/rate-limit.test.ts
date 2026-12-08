import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/lib/rate-limit";

describe("createRateLimiter", () => {
  it("allows up to the limit, then blocks with Retry-After seconds", () => {
    const rl = createRateLimiter({ limit: 3, windowMs: 60_000 });
    expect(rl.check("a", 0)).toEqual({ ok: true, remaining: 2 });
    expect(rl.check("a", 0)).toEqual({ ok: true, remaining: 1 });
    expect(rl.check("a", 0)).toEqual({ ok: true, remaining: 0 });
    expect(rl.check("a", 0)).toEqual({ ok: false, retryAfterSeconds: 60 });
    expect(rl.check("a", 59_001)).toEqual({ ok: false, retryAfterSeconds: 1 });
  });

  it("opens a new window once the old one has passed", () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 1_000 });
    rl.check("a", 0);
    expect(rl.check("a", 999).ok).toBe(false);
    expect(rl.check("a", 1_000).ok).toBe(true);
  });

  it("counts keys separately", () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 1_000 });
    expect(rl.check("a", 0).ok).toBe(true);
    expect(rl.check("b", 0).ok).toBe(true);
    expect(rl.check("a", 0).ok).toBe(false);
  });

  it("bounds memory by evicting the oldest keys", () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2 });
    rl.check("a", 0);
    rl.check("b", 0);
    rl.check("c", 0); // evicts "a"
    expect(rl.check("a", 0).ok).toBe(true);
  });

  it("reset clears every window", () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000 });
    rl.check("a", 0);
    rl.reset();
    expect(rl.check("a", 0).ok).toBe(true);
  });
});
