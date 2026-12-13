"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import { parseMintAddress } from "@/lib/address";
import { fetchCheck, fetchFreshPool, type CheckOutcome } from "@/lib/ui/check-api";
import {
  FRESH_POOL_LABEL,
  LOADING_LINES,
  PLACEHOLDER_PHRASES,
  PLACEHOLDER_PHRASES_SHORT,
  WHAT_WE_CHECK,
  exampleMints,
} from "@/lib/ui/content";
import { rateLimitMessage, verdictCopy } from "@/lib/ui/format";
import { SearchCard } from "./search-card";
import { Icon } from "./icons";
import { useRevealOnce, useTypewriter } from "./motion";
import { ResultView } from "./result-view";

type Settled = { key: string; outcome: CheckOutcome };

// Shared by "Try one" and "What we check" so the two labels always match. Only the hero eyebrow is lime.
const MONO_LABEL = "font-mono text-xs font-normal uppercase tracking-wider text-muted";

/**
 * The mint lives in ?mint=, so a shared link reopens the same check.
 * Only our own /api/check and /api/fresh-pool are called; nothing here talks to CoinGecko or the RPC.
 */
export function Checker({ hero }: { hero: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const mint = useSearchParams().get("mint")?.trim() ?? "";
  const [input, setInput] = useState(mint);
  const [rerun, setRerun] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const [emptyHint, setEmptyHint] = useState(false);
  const [focused, setFocused] = useState(false);
  // "Fresh pool" chip: hidden for the rest of the visit once the server has no suitable pool.
  const [freshHidden, setFreshHidden] = useState(false);
  const [freshBusy, setFreshBusy] = useState(false);
  const [freshNote, setFreshNote] = useState<string | null>(null);
  const inputId = useId();
  const hintId = useId();

  // A new key starts a request; the view is "loading" until a result for that key lands.
  const key = mint ? `${mint}#${rerun}` : null;

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    fetchCheck(mint, controller.signal).then(
      (outcome) => setSettled({ key, outcome }),
      () => {}, // aborted: a newer request replaced this one
    );
    return () => controller.abort();
  }, [key, mint]);

  // Keep the field in sync when the URL changes (back/forward, opened link).
  const [lastMint, setLastMint] = useState(mint);
  if (mint !== lastMint) {
    setLastMint(mint);
    setInput(mint);
  }

  function run(raw: string) {
    const value = raw.trim();
    if (!value) {
      setEmptyHint(true);
      return;
    }
    setEmptyHint(false);
    if (value === mint) {
      setRerun((n) => n + 1);
      return;
    }
    router.push(`${pathname}?mint=${encodeURIComponent(value)}`, { scroll: false });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run(input);
  }

  /** Reads the clipboard on a click (the browser may ask first) and checks it straight away if it is a mint. */
  async function paste() {
    setFreshNote(null);
    try {
      const text = (await navigator.clipboard.readText()).trim().slice(0, 100);
      setInput(text);
      if (parseMintAddress(text)) run(text);
    } catch {
      setFreshNote("Could not read the clipboard. Paste with Ctrl+V (or ⌘V) instead.");
    }
  }

  function tryExample(exampleMint: string) {
    setFreshNote(null);
    setInput(exampleMint);
    run(exampleMint);
  }

  async function tryFreshPool() {
    setFreshBusy(true);
    setFreshNote(null);
    const outcome = await fetchFreshPool();
    setFreshBusy(false);
    switch (outcome.kind) {
      case "ok":
        tryExample(outcome.mint);
        return;
      case "none":
        setFreshHidden(true);
        return;
      case "rate_limited":
        setFreshNote(rateLimitMessage(outcome.retryAfterSeconds));
        return;
      case "error":
        setFreshNote("Could not find a fresh pool. Try again in a moment.");
        return;
    }
  }

  const outcome = key && settled?.key === key ? settled.outcome : null;
  const loading = key !== null && outcome === null;
  // Typewriter runs only while the field is empty and unfocused; it stops as soon as the user focuses it.
  const placeholder = useTypewriter(PLACEHOLDER_PHRASES, input === "" && !focused);
  const placeholderShort = useTypewriter(PLACEHOLDER_PHRASES_SHORT, input === "" && !focused);
  const readyToCheck = !loading && parseMintAddress(input) !== null;

  return (
    <>
      <SearchCard hero={hero}>
        <form onSubmit={submit} className="glow flex flex-col gap-2" noValidate>
          <label htmlFor={inputId} className="text-sm font-medium">
            Solana token mint address
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex min-w-0 flex-1 overflow-hidden rounded-lg">
              <input
                id={inputId}
                name="mint"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                maxLength={100}
                aria-describedby={hintId}
                aria-invalid={emptyHint || outcome?.kind === "invalid" ? true : undefined}
                className="min-w-0 flex-1 rounded-lg border border-border bg-surface py-2.5 pr-20 pl-3 font-mono text-sm focus:border-accent"
              />
              <button
                type="button"
                onClick={paste}
                disabled={loading}
                className="absolute inset-y-1.5 right-1.5 inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 px-2 text-xs text-muted transition-colors duration-150 hover:border-ok hover:text-ok disabled:opacity-60"
                aria-label="Paste mint address from clipboard"
              >
                <Icon name="clipboard" className="size-3.5" />
                <span className="hidden sm:inline">Paste</span>
              </button>
              {/* Decorative animated placeholder. The <label> above is what assistive tech reads. */}
              {input === "" && (
                <>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-12 left-3 flex items-center overflow-hidden font-mono text-sm whitespace-nowrap text-muted sm:hidden"
                  >
                    {placeholderShort}
                  </span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-20 left-3 hidden items-center overflow-hidden font-mono text-sm whitespace-nowrap text-muted sm:flex"
                  >
                    {placeholder}
                  </span>
                </>
              )}
              {loading && <span aria-hidden="true" className="scan-sweep rounded-lg" />}
            </div>
            <button
              type="submit"
              disabled={loading}
              className={`rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-60 ${readyToCheck ? "pulse-lime" : ""}`}
            >
              {loading ? "Checking…" : "Check"}
            </button>
          </div>
          <p id={hintId} className="text-xs text-muted">
            {emptyHint
              ? "Enter a mint address first."
              : (freshNote ?? "Paste the token's mint address, not a wallet or pool.")}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className={MONO_LABEL}>Try one</span>
            {exampleMints().map((example) => (
              <button
                key={example.mint}
                type="button"
                onClick={() => tryExample(example.mint)}
                disabled={loading}
                className="rounded-full border border-border bg-surface px-3 py-1 text-xs transition-[color,border-color,transform] duration-150 hover:border-ok hover:text-ok disabled:opacity-60 motion-safe:active:scale-[0.97]"
                aria-label={`Check ${example.label}`}
              >
                {example.label}
              </button>
            ))}
            {!freshHidden && (
              // Picks a token from a pool created minutes ago, server-side. Its name is never shown here.
              <button
                type="button"
                onClick={tryFreshPool}
                disabled={loading || freshBusy}
                className="rounded-full border border-border bg-surface px-3 py-1 text-xs transition-[color,border-color,transform] duration-150 hover:border-ok hover:text-ok disabled:opacity-60 motion-safe:active:scale-[0.97]"
                aria-label="Check a token from a pool created in the last few minutes"
              >
                {freshBusy ? "Finding…" : FRESH_POOL_LABEL}
              </button>
            )}
          </div>
        </form>
      </SearchCard>

      {/* Idle: "contents", so the empty wrapper adds no gap to the page column (the live region is out of flow). */}
      <div className={key === null ? "contents" : "flex flex-col gap-8"}>
        {/* Persistent live region: screen readers announce the verdict or error when it changes. */}
        <p role="status" aria-live="polite" className="sr-only">
          {announcement(loading, outcome)}
        </p>

        {loading && <Skeleton />}
        {outcome && <OutcomeView outcome={outcome} onRetry={() => setRerun((n) => n + 1)} />}
      </div>
    </>
  );
}

function announcement(loading: boolean, outcome: CheckOutcome | null): string {
  if (loading) return "Checking token…";
  if (!outcome) return "";
  switch (outcome.kind) {
    case "ok":
      return `Verdict: ${verdictCopy(outcome.result.verdict).title}.`;
    case "invalid":
      return "That is not a valid Solana mint address.";
    case "rate_limited":
      return rateLimitMessage(outcome.retryAfterSeconds);
    case "error":
      return "Something went wrong. Try again later.";
  }
}

function OutcomeView({ outcome, onRetry }: { outcome: CheckOutcome; onRetry: () => void }) {
  switch (outcome.kind) {
    case "ok":
      // Keyed per check so the verdict and numbers animate again for every new result.
      return <ResultView key={`${outcome.result.mint}@${outcome.result.checkedAt}`} result={outcome.result} />;
    case "invalid":
      return (
        <ErrorBox title="Invalid address">
          That is not a valid Solana mint address. Check that you copied the whole address.
        </ErrorBox>
      );
    case "rate_limited":
      return <ErrorBox title="Slow down">{rateLimitMessage(outcome.retryAfterSeconds)}</ErrorBox>;
    case "error":
      return (
        <ErrorBox title="Check failed" onRetry={onRetry}>
          Something went wrong on our side. Try again in a moment.
        </ErrorBox>
      );
  }
}

function ErrorBox({ title, children, onRetry }: { title: string; children: React.ReactNode; onRetry?: () => void }) {
  return (
    <div className="flex gap-3 rounded-xl border border-danger/50 bg-danger-bg p-4 text-sm">
      <Icon name="octagon" className="mt-0.5 size-5 text-danger" />
      <div className="flex flex-col gap-2">
        <p className="font-semibold text-danger">{title}</p>
        <p className="text-foreground">{children}</p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="self-start text-sm font-medium underline underline-offset-4">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

/** "How it works": the six checks, always shown under the feed. */
export function WhatWeCheck() {
  const listRef = useRevealOnce<HTMLUListElement>();
  return (
    <section id="how-it-works" aria-labelledby="what-we-check-title" className="flex scroll-mt-6 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="what-we-check-title" className="text-xl font-semibold tracking-tight">
          How it works
        </h2>
        <p className="text-sm text-muted">
          Every check reads the token&apos;s on-chain mint account and its CoinGecko pools, then runs the same six tests. No
          wallet connection, ever.
        </p>
      </div>
      {/* Fades up once when scrolled into view (CSS .reveal); the lift lives on the inner card so the two transforms never fight. */}
      <ul ref={listRef} className="reveal grid grid-cols-1 gap-2 sm:grid-cols-2">
        {WHAT_WE_CHECK.map((item, i) => (
          <li key={item.title} className="reveal-item" style={{ "--i": i } as React.CSSProperties}>
            <div className="group flex h-full gap-3 rounded-lg border border-border bg-surface/80 p-3 transition-transform duration-150 motion-safe:hover:-translate-y-0.5">
              <Icon
                name={item.icon}
                className="mt-0.5 size-4 text-muted transition-colors duration-150 group-hover:text-ok group-focus-within:text-ok"
              />
              <div>
                <p className="font-mono text-sm font-semibold">{item.title}</p>
                <p className="text-sm text-muted">{item.line}</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Skeleton() {
  return (
    // At least a screen tall: the live feed below stays out of view until the result (usually longer) replaces this,
    // so the swap does not shift visible content (CLS).
    <div className="flex min-h-svh flex-col gap-6" aria-hidden="true">
      {/* Decorative terminal lines. They appear on a timer, not in step with the request: no fake progress. */}
      <div className="flex flex-col gap-1 rounded-lg border border-border bg-surface px-4 py-3 font-mono text-sm text-muted">
        {LOADING_LINES.map((line, i) => (
          <p key={line} className="term-line" style={{ "--i": i } as React.CSSProperties}>
            {line}
          </p>
        ))}
      </div>
      <div className="flex animate-pulse flex-col gap-6">
        <div className="h-32 rounded-xl bg-surface-2" />
        <div className="flex flex-col gap-2">
          <div className="h-4 w-24 rounded bg-surface-2" />
          <div className="h-16 rounded-lg bg-surface-2" />
          <div className="h-16 rounded-lg bg-surface-2" />
        </div>
        <div className="h-40 rounded-lg bg-surface-2" />
      </div>
    </div>
  );
}

/**
 * Shown while the search params resolve on first load. Same hero and the same height as the form, and, when the URL
 * already names a mint, the same screen-tall space as the loading skeleton, so nothing below moves when it is replaced.
 */
export function CheckerFallback({ hero, pendingCheck = false }: { hero: React.ReactNode; pendingCheck?: boolean }) {
  return (
    <>
      <SearchCard hero={hero}>
        <div className="flex flex-col gap-2" aria-hidden="true">
          <div className="h-5 w-56 rounded bg-surface-2" />
          <div className="h-11 rounded-lg bg-surface-2" />
          <div className="h-4 w-64 rounded bg-surface-2" />
          <div className="mt-1 h-7 w-72 rounded-full bg-surface-2" />
        </div>
      </SearchCard>
      {pendingCheck && <div className="min-h-svh" aria-hidden="true" />}
    </>
  );
}
