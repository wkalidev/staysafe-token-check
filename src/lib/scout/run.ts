// The new-pool scout: once a day, check the base tokens of Solana pools created in the last 24 hours and
// post one brief to the channel. Read-only like the rest of the app: it reads public data and posts text.
//
// Idempotent per UTC day: before doing any work it asks the channel whether today's brief is already
// there (the channel keeps it pinned, see ./telegram), and this instance also remembers the last day it
// posted. Concurrent triggers on one instance share a single run.
import type { ScoutCandidates } from "@/lib/coingecko/new-pools";
import type { Explanation } from "@/lib/explain/ai";
import type { ScoutFacts } from "@/lib/explain/scout";
import type { TokenCheck } from "@/lib/score/check";
import { briefMarker, formatBrief, rankFlagged, rankPassed, scoutFacts, utcDay } from "./brief";

/** Checks run at most this many at a time, to stay well inside CoinGecko and RPC rate limits. */
export const SCOUT_CONCURRENCY = 3;

export type ScoutChannel = {
  /** True when a brief carrying `marker` is already in the channel. */
  alreadyPosted(marker: string): Promise<boolean>;
  post(text: string): Promise<void>;
};

export type ScoutDeps = {
  candidates: () => Promise<ScoutCandidates>;
  check: (mint: string) => Promise<TokenCheck>;
  summarize: (facts: ScoutFacts) => Promise<Explanation>;
  channel: ScoutChannel;
  /** Hands every finished check to the live feed. Optional; a failure here never stops the brief. */
  record?: (checks: TokenCheck[]) => Promise<void>;
  /** Error kind for logs: never messages, which can contain URLs or keys. */
  errorKind: (err: unknown) => string;
  now?: () => Date;
};

export type ScoutOutcome =
  | { status: "already_posted"; day: string }
  | {
      status: "posted";
      day: string;
      source: ScoutCandidates["source"];
      candidates: number;
      flagged: number;
      passed: number;
      failed: number;
      summary: Explanation["source"];
    };

/** Runs `fn` over `items`, at most `limit` at a time, keeping order. */
async function mapLimited<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export function createScout(deps: ScoutDeps) {
  const now = deps.now ?? (() => new Date());
  let postedDay: string | null = null;
  let inFlight: Promise<ScoutOutcome> | null = null;

  async function runOnce(): Promise<ScoutOutcome> {
    const day = utcDay(now());
    if (postedDay === day || (await deps.channel.alreadyPosted(briefMarker(day)))) {
      postedDay = day;
      return { status: "already_posted", day };
    }

    const { source, mints } = await deps.candidates();
    let failed = 0;
    const results = await mapLimited(mints, SCOUT_CONCURRENCY, async (mint) => {
      try {
        return await deps.check(mint);
      } catch (err) {
        failed++;
        console.error("[scout] check failed", { kind: deps.errorKind(err) });
        return null;
      }
    });
    const checks = results.filter((c): c is TokenCheck => c !== null);
    if (deps.record) {
      await deps.record(checks).catch((err: unknown) => console.error("[scout] feed record failed", { kind: deps.errorKind(err) }));
    }
    // Nothing checked: "none flagged" would mislead, so say so plainly instead of summarizing.
    const summary: Explanation =
      mints.length > 0 && checks.length === 0
        ? { text: "None of today's new tokens could be checked. The scout runs again tomorrow.", source: "rules" }
        : await deps.summarize(scoutFacts(checks));

    await deps.channel.post(formatBrief({ day, candidates: mints.length, checks, failed, summary }));
    postedDay = day;
    return {
      status: "posted",
      day,
      source,
      candidates: mints.length,
      flagged: rankFlagged(checks).length,
      passed: rankPassed(checks).length,
      failed,
      summary: summary.source,
    };
  }

  return {
    run(): Promise<ScoutOutcome> {
      inFlight ??= runOnce().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
  };
}
