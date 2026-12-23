"use client";

import { Scribble } from "./scribble";
import { arrivedMints } from "@/lib/ui/motion";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { feedBadges, type FeedFilter, type FeedSourceFilter } from "@/lib/feed/query";
import { truncateAddress, rateLimitMessage } from "@/lib/ui/format";
import { fetchFeed, type FeedCard, type FeedOutcome, type FeedResult } from "@/lib/ui/feed-api";
import { EMPTY_FEED, FEED_TABS, feedTokenName, relativeTime } from "@/lib/ui/hub";
import { Badge, Identicon, LiveDot, VerdictPill } from "./hub-bits";
import { Icon } from "./icons";

const SOURCES: { id: FeedSourceFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "scout", label: "Scout" },
  { id: "check", label: "Checked here" },
];

/** First page refreshes on its own while the tab is visible. The CDN serves it, so this costs the store nothing. */
const REFRESH_MS = 60_000;

type Settled =
  | {
      status: "ready";
      items: FeedCard[];
      nextPage: number | null;
      total: number;
      /** When the server built the first page: an older cached copy never replaces a newer list. */
      updatedAt: string;
      more: "idle" | "loading" | "error";
      /** Mints the last quiet refresh brought in: those lines slide in. */
      arrived: string[];
    }
  | { status: "error"; message: string };
type State = { status: "loading" } | Settled;

function errorMessage(outcome: Exclude<FeedOutcome, { kind: "ok" }>): string {
  return outcome.kind === "rate_limited" ? rateLimitMessage(outcome.retryAfterSeconds) : "The feed could not be loaded.";
}

/** What the server renders into the first HTML. Null when the store could not be read in time. */
export type InitialFeed = Pick<FeedResult, "items" | "nextPage" | "total" | "updatedAt">;

const FIRST_KEY = "latest|all|0";

const ready = (page: InitialFeed): Settled => ({
  status: "ready",
  items: page.items,
  nextPage: page.nextPage,
  total: page.total,
  updatedAt: page.updatedAt,
  more: "idle",
  arrived: [],
});

/**
 * Forum-style live feed of our own verdicts. The first page comes with the HTML (`initial`), so it reads without
 * JavaScript; from there it refreshes in the browser. Without `initial` it loads once the page is interactive.
 * Every token name is rendered as a React text node (escaped); no token image or metadata URL is ever loaded.
 */
export function LiveFeed({ initial = null }: { initial?: InitialFeed | null }) {
  const [filter, setFilter] = useState<FeedFilter>("latest");
  const [source, setSource] = useState<FeedSourceFilter>("all");
  // Keyed like the checker: a new key means "loading" until a result for that key lands, with no setState in an effect.
  const [settled, setSettled] = useState<{ key: string; value: Settled } | null>(
    initial && { key: FIRST_KEY, value: ready(initial) },
  );
  // "3 min ago" is measured from the server's clock at first, so the browser renders the same text it received.
  const [now, setNow] = useState(() => (initial ? Date.parse(initial.updatedAt) : Date.now()));
  // The first page is already here: its first load is skipped, and the refresh below keeps it live.
  const hasInitial = useRef(initial !== null);
  const [reload, setReload] = useState(0);
  const tabsId = useId();
  const panelId = `${tabsId}-panel`;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // "Scout reports" in the nav links to #scout: show the scout's tokens.
  useEffect(() => {
    const fromHash = () => {
      if (window.location.hash === "#scout") setSource("scout");
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  const key = `${filter}|${source}|${reload}`;
  const state: State = settled?.key === key ? settled.value : { status: "loading" };
  const setState = (update: (cur: Settled) => Settled) =>
    setSettled((prev) => (prev && prev.key === key ? { key, value: update(prev.value) } : prev));

  useEffect(() => {
    if (hasInitial.current) {
      hasInitial.current = false;
      return;
    }
    let canceled = false;
    fetchFeed({ filter, source, page: 0 }, { fresh: reload > 0 }).then((outcome) => {
      if (canceled) return;
      setNow(Date.now());
      setSettled({
        key,
        value:
          outcome.kind === "ok"
            ? ready(outcome.result)
            : { status: "error", message: errorMessage(outcome) },
      });
    });
    return () => {
      canceled = true;
    };
  }, [key, filter, source, reload]);

  // Quiet refresh of the first page: replaces the list only when the visitor has not paged further.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      fetchFeed({ filter, source, page: 0 }, { fresh: true }).then((outcome) => {
        if (outcome.kind !== "ok") return;
        setSettled((prev) =>
          prev?.key === key &&
          prev.value.status === "ready" &&
          prev.value.items.length <= outcome.result.items.length &&
          prev.value.updatedAt <= outcome.result.updatedAt
            ? {
                key,
                value: {
                  ...prev.value,
                  items: outcome.result.items,
                  nextPage: outcome.result.nextPage,
                  total: outcome.result.total,
                  updatedAt: outcome.result.updatedAt,
                  arrived: arrivedMints(prev.value.items, outcome.result.items),
                },
              }
            : prev,
        );
      });
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [key, filter, source]);

  function loadMore() {
    if (state.status !== "ready" || state.nextPage === null || state.more === "loading") return;
    const page = state.nextPage;
    setState((cur) => (cur.status === "ready" ? { ...cur, more: "loading" } : cur));
    fetchFeed({ filter, source, page }).then((outcome) => {
      setState((cur) => {
        if (cur.status !== "ready") return cur;
        if (outcome.kind !== "ok") return { ...cur, more: "error" };
        const seen = new Set(cur.items.map((i) => i.mint));
        return {
          ...cur,
          items: [...cur.items, ...outcome.result.items.filter((i) => !seen.has(i.mint))],
          nextPage: outcome.result.nextPage,
          total: outcome.result.total,
          more: "idle",
        };
      });
    });
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = (index + delta + FEED_TABS.length) % FEED_TABS.length;
    setFilter(FEED_TABS[next]!.id);
    tabRefs.current[next]?.focus();
  }

  const activeTab = FEED_TABS.find((t) => t.id === filter)!;

  return (
    <section id="feed" aria-labelledby={`${tabsId}-title`} className="flex scroll-mt-6 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-2">
          <h2 id={`${tabsId}-title`} className="display flex items-center gap-3 text-4xl sm:text-5xl">
            <span>
              The <Scribble>logbook</Scribble>
            </span>
            <LiveDot />
          </h2>
          <p className="max-w-[52ch] text-sm text-muted">
            Every token checked here or spotted by the daily scout, newest first. Live: it refreshes every minute.
          </p>
        </div>
        <div id="scout" role="group" aria-label="Source" className="flex scroll-mt-6 gap-4 text-sm">
          {SOURCES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={source === s.id}
              onClick={() => setSource(s.id)}
              className="text-muted underline-offset-4 transition-colors hover:text-foreground aria-pressed:font-semibold aria-pressed:text-foreground aria-pressed:underline aria-pressed:decoration-accent aria-pressed:decoration-2"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Wraps instead of scrolling: no scrollbar of its own on any width. */}
      <div role="tablist" aria-label="Feed" className="flex flex-wrap gap-x-1 border-b border-border">
        {FEED_TABS.map((tab, i) => {
          const selected = tab.id === filter;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${tabsId}-${tab.id}`}
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => setFilter(tab.id)}
              onKeyDown={(e) => onTabKey(e, i)}
              className={`relative -mb-px border-b-2 px-2.5 py-2 text-sm whitespace-nowrap transition-colors ${
                selected ? "border-accent font-medium text-foreground" : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={panelId} aria-labelledby={`${tabsId}-${activeTab.id}`} aria-busy={state.status === "loading"} className="flex flex-col gap-4">
        {state.status === "loading" && <FeedSkeleton />}
        {state.status === "error" && (
          <div className="flex flex-col items-start gap-2 border-l-2 border-warning py-2 pl-4 text-sm">
            <p className="font-medium">Feed unavailable</p>
            <p className="text-muted">{state.message}</p>
            <button type="button" onClick={() => setReload((n) => n + 1)} className="font-medium underline underline-offset-4">
              Try again
            </button>
          </div>
        )}
        {state.status === "ready" && state.items.length === 0 && (
          <div className="flex items-start gap-3 py-6 text-sm">
            <Icon name="radar" className="mt-0.5 size-5 text-ok" />
            <p className="text-muted">{EMPTY_FEED[filter]}</p>
          </div>
        )}
        {state.status === "ready" && state.items.length > 0 && (
          <>
            <ol className="flex flex-col">
              {state.items.map((item) => (
                <li key={item.mint} className="border-b border-border">
                  <LogLine item={item} now={now} arrived={state.arrived.includes(item.mint)} />
                </li>
              ))}
            </ol>
            <div className="flex items-center justify-between gap-3 text-xs text-muted">
              <span>
                Showing {state.items.length} of {state.total}
              </span>
              {state.nextPage !== null && (
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={state.more === "loading"}
                  className="rounded-lg border border-border bg-surface px-4 py-2 text-sm text-foreground transition-colors hover:border-ok hover:text-ok disabled:opacity-60"
                >
                  {state.more === "loading" ? "Loading…" : state.more === "error" ? "Retry loading more" : "Load more"}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/**
 * One logbook line: when and by whom it was spotted, the token, the stamp and the top reasons. Token text is only
 * ever a React text node (escaped); the face is drawn from the mint, never from token metadata.
 */
function LogLine({ item, now, arrived }: { item: FeedCard; now: number; arrived: boolean }) {
  const name = feedTokenName(item);
  const badges = feedBadges(item, now).filter((b) => b !== "hot");
  const spotted = item.source === "scout" ? "by the scout" : "here";
  return (
    <article className={`log-line group ${arrived ? "log-in" : ""} grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-2 py-4 transition-colors sm:grid-cols-[7rem_minmax(0,1fr)_auto]`}>
      <p className="flex items-baseline gap-2 text-xs text-muted sm:flex-col sm:gap-0.5 sm:pt-0.5">
        <time dateTime={item.checkedAt} className="font-mono text-sm text-foreground">
          {relativeTime(item.checkedAt, now)}
        </time>
        <span>spotted {spotted}</span>
      </p>

      <div className="flex min-w-0 flex-col gap-1.5">
        <h3 className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Identicon mint={item.mint} size={20} />
          <span className={`font-semibold break-words ${item.nameHidden ? "italic text-muted" : ""}`}>{name}</span>
          {item.symbol && !item.nameHidden && item.name && <span className="font-mono text-xs text-muted">{item.symbol}</span>}
          <span className="font-mono text-xs text-muted">{truncateAddress(item.mint)}</span>
          {badges.map((b) => (
            <Badge key={b} badge={b} />
          ))}
        </h3>
        {item.reasons.length > 0 && (
          <ul className="flex flex-col gap-0.5 text-sm text-muted" aria-label="Top reasons">
            {item.reasons.map((r) => (
              <li key={r.label} className="flex gap-2">
                <span aria-hidden="true">–</span>
                <span className="min-w-0">{r.label}</span>
              </li>
            ))}
          </ul>
        )}
        {item.checks > 1 && <p className="text-xs text-muted">Seen {item.checks} times</p>}
      </div>

      <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end sm:justify-start">
        <VerdictPill verdict={item.verdict} />
        <Link
          href={`/?mint=${encodeURIComponent(item.mint)}`}
          className="inline-flex items-center gap-1 text-sm font-medium text-ok underline-offset-4 hover:underline"
          aria-label={`Read the full report on ${name}`}
        >
          Full report
          <Icon name="arrow" className="size-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
        </Link>
      </div>
    </article>
  );
}

function FeedSkeleton() {
  return (
    <ol className="flex flex-col" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <li key={i} className="grid animate-pulse gap-x-5 gap-y-2 border-b border-border py-4 sm:grid-cols-[7rem_minmax(0,1fr)_auto]">
          <div className="h-3 w-20 rounded-sm bg-surface-2" />
          <div className="flex flex-col gap-2">
            <div className="h-4 w-1/2 rounded-sm bg-surface-2" />
            <div className="h-3 w-3/4 rounded-sm bg-surface-2" />
            <div className="h-3 w-2/3 rounded-sm bg-surface-2" />
          </div>
          <div className="h-6 w-24 rounded-sm bg-surface-2" />
        </li>
      ))}
    </ol>
  );
}
