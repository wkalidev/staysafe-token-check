"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchFeed, type FeedResult } from "@/lib/ui/feed-api";
import { feedTokenName } from "@/lib/ui/hub";
import { COINGECKO_API_URL } from "@/lib/ui/content";
import { GLASS, Identicon } from "./hub-bits";
import { Icon, type IconName } from "./icons";
import { CountUp } from "./motion";

const STATS: { key: keyof FeedResult["stats"]; label: string; icon: IconName; tone: string }[] = [
  { key: "scanned", label: "Tokens scanned", icon: "radar", tone: "text-foreground" },
  { key: "flagged", label: "Flagged", icon: "triangle", tone: "text-warning" },
  { key: "impersonation", label: "Impersonation attempts", icon: "mask", tone: "text-danger" },
  { key: "ok", label: "No major red flags", icon: "check", tone: "text-ok" },
];

const whole = (n: number) => String(Math.round(n));

/** "Today" counters and the hall of shame. Shares the feed's first request (see fetchFeed). */
export function TodayPanel() {
  const [data, setData] = useState<FeedResult | null | "error">(null);

  useEffect(() => {
    let cancelled = false;
    fetchFeed({ filter: "latest", source: "all", page: 0 }).then((outcome) => {
      if (!cancelled) setData(outcome.kind === "ok" ? outcome.result : "error");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const result = data && data !== "error" ? data : null;

  return (
    <>
      <section aria-labelledby="today-title" className={`${GLASS} flex flex-col gap-4 p-4`}>
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="today-title" className="text-base font-semibold">
            Today
          </h2>
          <span className="text-xs text-muted">last 24 hours</span>
        </div>
        <dl className="grid grid-cols-2 gap-2">
          {STATS.map((s) => (
            <div key={s.key} className="stat-tile flex flex-col gap-1 rounded-lg border border-border bg-surface-2/60 p-3">
              <dt className="flex items-center gap-1.5 text-xs text-muted">
                <Icon name={s.icon} className={`size-3.5 ${s.tone}`} />
                {s.label}
              </dt>
              <dd className={`font-mono text-2xl font-semibold tabular-nums ${s.tone}`}>
                {result ? <CountUp value={result.stats[s.key]} format={whole} /> : <span className="text-muted">{data === "error" ? "—" : "·"}</span>}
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

      <section aria-labelledby="shame-title" className={`${GLASS} flex flex-col gap-3 p-4`}>
        <h2 id="shame-title" className="flex items-center gap-2 text-base font-semibold">
          <Icon name="skull" className="size-4 text-danger" />
          Hall of shame
          <span className="text-xs font-normal text-muted">today</span>
        </h2>
        {!result && data !== "error" && (
          <ol className="flex animate-pulse flex-col gap-2" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="h-10 rounded-lg bg-surface-2" />
            ))}
          </ol>
        )}
        {data === "error" && <p className="text-sm text-muted">Could not load today&apos;s list.</p>}
        {result && result.hallOfShame.length === 0 && (
          <p className="text-sm text-muted">No high-risk token recorded in the last 24 hours. Yet.</p>
        )}
        {result && result.hallOfShame.length > 0 && (
          <ol className="flex flex-col gap-1">
            {result.hallOfShame.map((entry, i) => {
              const name = feedTokenName(entry);
              return (
                <li key={entry.mint}>
                  <Link
                    href={`/?mint=${encodeURIComponent(entry.mint)}`}
                    className="flex items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-surface-2"
                    aria-label={`${i + 1}. ${name}: ${entry.mainFlag}. View full check`}
                  >
                    <span aria-hidden="true" className="w-4 text-center font-mono text-xs text-muted">
                      {i + 1}
                    </span>
                    <Identicon mint={entry.mint} size={28} />
                    <span className="flex min-w-0 flex-col" aria-hidden="true">
                      <span className={`truncate text-sm font-medium ${entry.nameHidden ? "italic text-muted" : ""}`}>{name}</span>
                      <span className="truncate text-xs text-danger">{entry.mainFlag}</span>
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
