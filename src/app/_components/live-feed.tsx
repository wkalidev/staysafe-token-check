"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { feedBadges, type FeedFilter, type FeedSourceFilter } from "@/lib/feed/query";
import { truncateAddress, rateLimitMessage } from "@/lib/ui/format";
import { fetchFeed, type FeedCard, type FeedOutcome } from "@/lib/ui/feed-api";
import { EMPTY_FEED, FEED_TABS, feedTokenName, relativeTime } from "@/lib/ui/hub";
import { Badge, GLASS, Identicon, LiveDot, VerdictPill } from "./hub-bits";
import { Icon } from "./icons";

const SOURCES: { id: FeedSourceFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "scout", label: "Scout" },
  { id: "check", label: "Checked here" },
];

/** First page refreshes on its own while the tab is visible. The CDN serves it, so this costs the store nothing. */
const REFRESH_MS = 60_000;

type Settled =
  | { status: "ready"; items: FeedCard[]; nextPage: number | null; total: number; more: "idle" | "loading" | "error" }
  | { status: "error"; message: string };
type State = { status: "loading" } | Settled;

function errorMessage(outcome: Exclude<FeedOutcome, { kind: "ok" }>): string {
  return outcome.kind === "rate_limited" ? rateLimitMessage(outcome.retryAfterSeconds) : "The feed could not be loaded.";
}

/**
 * Forum-style live feed of our own verdicts. Loaded after the page is interactive, so the search is never waiting on it.
 * Every token name is rendered as a React text node (escaped); no token image or metadata URL is ever loaded.
 */
export function LiveFeed() {
  const [filter, setFilter] = useState<FeedFilter>("latest");
  const [source, setSource] = useState<FeedSourceFilter>("all");
  // Keyed like the checker: a new key means "loading" until a result for that key lands, with no setState in an effect.
  const [settled, setSettled] = useState<{ key: string; value: Settled } | null>(null);
  const [now, setNow] = useState(() => Date.now());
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
    let cancelled = false;
    fetchFeed({ filter, source, page: 0 }, { fresh: reload > 0 }).then((outcome) => {
      if (cancelled) return;
      setNow(Date.now());
      setSettled({
        key,
        value:
          outcome.kind === "ok"
            ? { status: "ready", items: outcome.result.items, nextPage: outcome.result.nextPage, total: outcome.result.total, more: "idle" }
            : { status: "error", message: errorMessage(outcome) },
      });
    });
    return () => {
      cancelled = true;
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
          prev?.key === key && prev.value.status === "ready" && prev.value.items.length <= outcome.result.items.length
            ? { key, value: { ...prev.value, items: outcome.result.items, nextPage: outcome.result.nextPage, total: outcome.result.total } }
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={`${tabsId}-title`} className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <LiveDot />
            Live feed
          </h2>
          <p className="text-sm text-muted">Tokens checked here and by the daily new-pool scout. Newest first.</p>
        </div>
        <div id="scout" role="group" aria-label="Source" className="flex scroll-mt-6 gap-1 rounded-lg border border-border bg-surface/70 p-1">
          {SOURCES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={source === s.id}
              onClick={() => setSource(s.id)}
              className="rounded-md px-2.5 py-1 text-xs text-muted transition-colors hover:text-foreground aria-pressed:bg-surface-2 aria-pressed:text-foreground"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div role="tablist" aria-label="Feed" className="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1">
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
              className={`relative -mb-px shrink-0 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors ${
                selected ? "border-accent font-medium text-foreground" : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={panelId} aria-labelledby={`${tabsId}-${activeTab.id}`} aria-busy={state.status === "loading"} className="flex flex-col gap-3">
        {state.status === "loading" && <FeedSkeleton />}
        {state.status === "error" && (
          <div className={`${GLASS} flex flex-col items-start gap-2 p-5 text-sm`}>
            <p className="font-medium">Feed unavailable</p>
            <p className="text-muted">{state.message}</p>
            <button type="button" onClick={() => setReload((n) => n + 1)} className="font-medium underline underline-offset-4">
              Try again
            </button>
          </div>
        )}
        {state.status === "ready" && state.items.length === 0 && (
          <div className={`${GLASS} flex items-start gap-3 p-5 text-sm`}>
            <Icon name="radar" className="mt-0.5 size-5 text-ok" />
            <p className="text-muted">{EMPTY_FEED[filter]}</p>
          </div>
        )}
        {state.status === "ready" && state.items.length > 0 && (
          <>
            <ol className="flex flex-col gap-3">
              {state.items.map((item) => (
                <li key={item.mint}>
                  <Thread item={item} now={now} />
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

function Thread({ item, now }: { item: FeedCard; now: number }) {
  const name = feedTokenName(item);
  const badges = feedBadges(item, now);
  return (
    <article className={`${GLASS} thread group flex gap-3 p-4`}>
      <Identicon mint={item.mint} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <h3 className="min-w-0 text-sm leading-snug">
            <span className={`font-semibold break-words ${item.nameHidden ? "italic text-muted" : ""}`}>{name}</span>
            {item.symbol && !item.nameHidden && item.name && (
              <span className="ml-1.5 font-mono text-xs text-muted">{item.symbol}</span>
            )}
            <span className="ml-1.5 font-mono text-xs text-muted">· {truncateAddress(item.mint)}</span>
          </h3>
          <VerdictPill verdict={item.verdict} />
        </div>

        {(badges.length > 0 || item.reasons.length > 0) && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Badges and reasons">
            {badges.map((b) => (
              <li key={b}>
                <Badge badge={b} />
              </li>
            ))}
            {item.reasons.map((r) => (
              <li key={r.label} className="max-w-full truncate rounded-md border border-border bg-surface-2/70 px-2 py-0.5 text-xs text-muted">
                {r.label}
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <time dateTime={item.checkedAt}>{relativeTime(item.checkedAt, now)}</time>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Icon name={item.source === "scout" ? "radar" : "search"} className="size-3.5" />
              {item.source === "scout" ? "Scout" : "Checked"}
            </span>
            {item.checks > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span>recorded {item.checks}×</span>
              </>
            )}
          </p>
          <Link
            href={`/?mint=${encodeURIComponent(item.mint)}`}
            className="inline-flex items-center gap-1 font-medium text-ok underline-offset-4 hover:underline"
            aria-label={`View full check of ${name}`}
          >
            View full check
            <Icon name="arrow" className="size-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}

function FeedSkeleton() {
  return (
    <ol className="flex flex-col gap-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <li key={i} className={`${GLASS} flex animate-pulse gap-3 p-4`}>
          <div className="size-10 rounded-lg bg-surface-2" />
          <div className="flex flex-1 flex-col gap-2">
            <div className="flex justify-between gap-3">
              <div className="h-4 w-1/2 rounded bg-surface-2" />
              <div className="h-5 w-20 rounded-full bg-surface-2" />
            </div>
            <div className="h-5 w-3/4 rounded bg-surface-2" />
            <div className="h-3 w-1/3 rounded bg-surface-2" />
          </div>
        </li>
      ))}
    </ol>
  );
}

