"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchFeed, type FeedResult } from "@/lib/ui/feed-api";
import { feedTokenName } from "@/lib/ui/hub";
import { COINGECKO_API_URL } from "@/lib/ui/content";
import { Identicon } from "./hub-bits";
import { Scribble } from "./scribble";

const STATS: { key: keyof FeedResult["stats"]; label: string; tone: string }[] = [
  { key: "scanned", label: "Tokens scanned", tone: "text-foreground" },
  { key: "flagged", label: "Flagged", tone: "text-warning" },
  { key: "impersonation", label: "Impersonators", tone: "text-danger" },
  { key: "ok", label: "No major red flags", tone: "text-ok" },
];

const REFRESH_MS = 60_000;

/** What the server renders into the first HTML. Null when the store could not be read in time. */
export type InitialToday = Pick<FeedResult, "stats" | "hallOfShame" | "updatedAt">;

/**
 * "Today" counters and the riskiest new tokens. The numbers come with the HTML (`initial`), as plain text, and
 * refresh every minute while the tab is visible, on the logbook's own request when it has one (see fetchFeed).
 */
export function TodayPanel({ initial = null }: { initial?: InitialToday | null }) {
  const [data, setData] = useState<InitialToday | null | "error">(initial);
  const hasInitial = initial !== null;

  useEffect(() => {
    let canceled = false;
    const load = () =>
      fetchFeed({ filter: "latest", source: "all", page: 0 }).then((outcome) => {
        if (canceled) return;
        // A failed refresh keeps the numbers already shown; an older cached copy never replaces a newer one.
        setData((prev) => {
          const shown = prev !== null && prev !== "error" ? prev : null;
          if (outcome.kind !== "ok") return shown ?? "error";
          return shown && shown.updatedAt > outcome.result.updatedAt ? shown : outcome.result;
        });
      });
    if (!hasInitial) void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, REFRESH_MS);
    return () => {
      canceled = true;
      clearInterval(timer);
    };
  }, [hasInitial]);

  const result = data && data !== "error" ? data : null;

  return (
    <>
      <section aria-labelledby="today-title" className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="today-title" className="display text-3xl">
            <Scribble>Today</Scribble>
          </h2>
          <span className="text-xs text-muted">last 24 hours</span>
        </div>
        <dl className="grid grid-cols-2 border-t border-border">
          {STATS.map((s, i) => (
            <div key={s.key} className={`flex flex-col-reverse gap-1 border-b border-border py-3 ${i % 2 === 0 ? "pr-3" : "border-l pl-3"}`}>
              <dt className="text-xs text-muted">{s.label}</dt>
              <dd className={`display text-4xl tabular-nums ${s.tone}`}>
                {result ? result.stats[s.key] : <span className="text-muted">{data === "error" ? "—" : "·"}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted">
          From checks run here and the daily scout. Verdicts use{" "}
          <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-foreground">
            Data by CoinGecko API
          </a>{" "}
          and the Solana RPC.
        </p>
      </section>

      <section aria-labelledby="shame-title" className="rule flex flex-col gap-3 pt-5">
        <h2 id="shame-title" className="display text-3xl">
          <Scribble>Riskiest</Scribble> new tokens today
        </h2>
        <p className="-mt-1 text-xs text-muted">Flagged, first pool under a week old. Known projects never make this list.</p>
        {!result && data !== "error" && (
          <ol className="flex animate-pulse flex-col gap-2" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="h-10 rounded-sm bg-surface-2" />
            ))}
          </ol>
        )}
        {data === "error" && <p className="text-sm text-muted">Could not load today&apos;s list.</p>}
        {result && result.hallOfShame.length === 0 && (
          <p className="text-sm text-muted">No flagged token with a pool under a week old in the last 24 hours. Yet.</p>
        )}
        {result && result.hallOfShame.length > 0 && (
          <ol className="flex flex-col">
            {result.hallOfShame.map((entry, i) => {
              const name = feedTokenName(entry);
              return (
                <li key={entry.mint} className="border-b border-border last:border-b-0">
                  <Link
                    href={`/?mint=${encodeURIComponent(entry.mint)}`}
                    className="group flex items-start gap-3 py-2.5"
                    aria-label={`${i + 1}. ${name}: ${entry.mainFlag}. Read the full report`}
                  >
                    <span aria-hidden="true" className="display w-5 text-2xl text-muted tabular-nums">
                      {i + 1}
                    </span>
                    <span className="flex min-w-0 flex-col" aria-hidden="true">
                      <span className="flex items-center gap-2">
                        <Identicon mint={entry.mint} size={16} />
                        <span className={`truncate text-sm font-semibold group-hover:underline ${entry.nameHidden ? "italic text-muted" : ""}`}>{name}</span>
                      </span>
                      {/* Red only when a critical signal fired; a caution token's top reason is a warning. */}
                      <span className={`text-xs ${entry.critical > 0 ? "text-danger" : "text-warning"}`}>{entry.mainFlag}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}
