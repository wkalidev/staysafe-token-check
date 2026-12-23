// The new-pool scout: once a day, check the base tokens of Solana pools created in the last 24 hours and
// post one brief to the channel. Read-only like the rest of the app: it reads public data and posts text.
//
// Idempotent per UTC day: before doing any work it asks the channel whether today's brief is already
// there (the channel keeps it pinned, see ./telegram), and this instance also remembers the last day it
// posted. Concurrent triggers on one instance share a single run.
import type { ScoutCandidates } from "@/lib/coingecko/new-pools";
import { AGENT_DEFAULTS, type Explanation } from "@/lib/explain/ai";
import type { ScoutFacts } from "@/lib/explain/scout";
import { agentSpan, annotateAgent, annotateSpan, reportError, toolSpan } from "@/lib/observability/spans";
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

/** True when a data source failed during the check: it still has a verdict, from what was left. */
const isPartial = (check: TokenCheck) => Object.keys(check.data.errors).length > 0;

export function createScout(deps: ScoutDeps) {
  const now = deps.now ?? (() => new Date());
  let postedDay: string | null = null;
  let inFlight: Promise<ScoutOutcome> | null = null;

  const step = <T>(name: string, fn: () => Promise<T>) => toolSpan(name, {}, deps.errorKind, fn);

  /** One check as a step of the run. The mint is public here: it comes from CoinGecko's pool list, not a user. */
  function checkStep(mint: string): Promise<TokenCheck> {
    return toolSpan("check_token", { "staysafe.mint": mint }, deps.errorKind, async () => {
      const check = await deps.check(mint);
      const { market, mint: mintError, holders } = check.data.errors;
      annotateSpan({
        "staysafe.check.verdict": check.verdict,
        "staysafe.check.partial": isPartial(check),
        "staysafe.check.error.market": market,
        "staysafe.check.error.mint": mintError,
        "staysafe.check.error.holders": holders,
      });
      return check;
    });
  }

  async function runOnce(): Promise<ScoutOutcome> {
    const day = utcDay(now());
    const marker = briefMarker(day);
    if (postedDay === day || (await step("telegram_find_brief", () => deps.channel.alreadyPosted(marker)))) {
      postedDay = day;
      return { status: "already_posted", day };
    }

    const { source, mints } = await deps.candidates();
    let failed = 0;
    const results = await mapLimited(mints, SCOUT_CONCURRENCY, async (mint) => {
      try {
        return await checkStep(mint);
      } catch (err) {
        failed++;
        console.error("[scout] check failed", { kind: deps.errorKind(err) });
        reportError("scout.check", deps.errorKind(err));
        return null;
      }
    });
    const checks = results.filter((c): c is TokenCheck => c !== null);
    annotateAgent({
      "staysafe.scout.source": source,
      "staysafe.tokens.candidates": mints.length,
      "staysafe.tokens.checked": checks.length,
      "staysafe.tokens.failed": failed,
      "staysafe.tokens.partial": checks.filter(isPartial).length,
      "staysafe.tokens.flagged": rankFlagged(checks).length,
    });
    if (deps.record) {
      await deps.record(checks).catch((err: unknown) => console.error("[scout] feed record failed", { kind: deps.errorKind(err) }));
    }
    // Nothing checked: "none flagged" would mislead, so say so plainly instead of summarizing.
    const summary: Explanation =
      mints.length > 0 && checks.length === 0
        ? { text: "None of today's new tokens could be checked. The scout runs again tomorrow.", source: "rules" }
        : await deps.summarize(scoutFacts(checks));

    annotateAgent({ "staysafe.answer.source": summary.source });

    const brief = formatBrief({ day, candidates: mints.length, checks, failed, summary });
    await step("telegram_post_brief", () => deps.channel.post(brief));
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

  /** One agent run in the trace, whatever triggered it: concurrent triggers share it. */
  function tracedRun(): Promise<ScoutOutcome> {
    return agentSpan("new-pool-scout", AGENT_DEFAULTS, deps.errorKind, async () => {
      const outcome = await runOnce();
      annotateAgent({ "staysafe.scout.status": outcome.status });
      return outcome;
    });
  }

  return {
    run(): Promise<ScoutOutcome> {
      inFlight ??= tracedRun().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
  };
}
