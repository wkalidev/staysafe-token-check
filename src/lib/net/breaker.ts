// Small circuit breaker for the outside services (CoinGecko, Solana RPC, Groq). After `failureThreshold`
// failures in a row the circuit opens: calls fail fast, without waiting for a timeout, for `cooldownMs`. Then a
// single trial call is let through ("half open"); success closes the circuit, failure opens it again.
// Per server instance, in memory, like the rate limits.

export type CircuitBreaker = {
  /** True when a call may go out now. In the half-open state only one trial call is allowed. */
  allow(now?: number): boolean;
  success(): void;
  failure(now?: number): void;
  state(now?: number): "closed" | "open" | "half_open";
  reset(): void;
};

export function createCircuitBreaker({
  failureThreshold = 5,
  cooldownMs = 30_000,
}: { failureThreshold?: number; cooldownMs?: number } = {}): CircuitBreaker {
  let failures = 0;
  let openedAt: number | null = null;
  let trialInFlight = false;

  const state = (now = Date.now()) =>
    openedAt === null ? "closed" : now - openedAt >= cooldownMs ? "half_open" : "open";

  return {
    allow(now = Date.now()) {
      const s = state(now);
      if (s === "closed") return true;
      if (s === "open" || trialInFlight) return false;
      trialInFlight = true;
      return true;
    },
    success() {
      failures = 0;
      openedAt = null;
      trialInFlight = false;
    },
    failure(now = Date.now()) {
      trialInFlight = false;
      failures += 1;
      if (openedAt !== null || failures >= failureThreshold) openedAt = now;
    },
    state,
    reset() {
      failures = 0;
      openedAt = null;
      trialInFlight = false;
    },
  };
}

/** One breaker per outside service, shared by every caller on this instance. */
export const breakers = {
  coingecko: createCircuitBreaker(),
  solanaRpc: createCircuitBreaker(),
  groq: createCircuitBreaker({ failureThreshold: 3, cooldownMs: 60_000 }),
} as const;

/** Test helper and manual reset. */
export function resetCircuitBreakers(): void {
  for (const b of Object.values(breakers)) b.reset();
}
