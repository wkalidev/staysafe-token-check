"use client";

import type { CheckResult } from "@/lib/ui/check-api";
import {
  EMPTY,
  HONESTY_NOTE,
  formatAge,
  formatPercent,
  formatTransferFee,
  formatUsd,
  holderShareSuffix,
  liquidityTerm,
  poolAgeTerm,
  sortSignals,
  sourceDownMessages,
  truncateAddress,
  verdictCopy,
} from "@/lib/ui/format";
import { holderBars, holderSourceNote, reportDate, ruleBasedSummary, signalCounts, topReasons, whyItMatters } from "@/lib/ui/report";
import type { Severity } from "@/lib/score/types";
import { signalTag, wrongResultUrl } from "@/lib/ui/content";
import { VERDICT_TONE_VAR } from "@/lib/ui/hero-signal";
import { useTilt } from "./motion";
import { CopyAddress } from "./copy-address";
import { TONE_TEXT, VerdictPill } from "./hub-bits";
import { Icon } from "./icons";
import { CountUp } from "./motion";
import { RiskMeter } from "./risk-meter";
import { ShareBar } from "./share-bar";
import { Term } from "./term";

const COINGECKO_API_URL = "https://www.coingecko.com/en/api";


const SEVERITY_STYLE: Record<Severity, { text: string; border: string; icon: "octagon" | "triangle" | "info" }> = {
  critical: { text: "text-danger", border: "border-l-danger", icon: "octagon" },
  warn: { text: "text-warning", border: "border-l-warning", icon: "triangle" },
  info: { text: "text-muted", border: "border-l-border", icon: "info" },
};

const SECTION_TITLE = "display text-3xl";

export function ResultView({ result }: { result: CheckResult }) {
  const verdict = verdictCopy(result.verdict);
  const { market, mint, holders, errors } = result.data;
  const down = sourceDownMessages(errors);
  const listed = market?.status === "listed" ? market : null;
  const mintOk = mint?.status === "ok" ? mint : null;
  const counts = signalCounts(result.signals);
  const reasons = topReasons(result.signals);
  const tiltRef = useTilt<HTMLElement>();
  const signals = sortSignals(result.signals);
  // A new check replays the count-up even when the numbers are the same.
  const runKey = `${result.mint}@${result.checkedAt}`;

  return (
    <div className="flex flex-col gap-8">
      {/* The watch report: what a share card shows too (see /api/report-image). Token text is plain React text. */}
      <section
        ref={tiltRef}
        aria-labelledby="verdict-title"
        className={`verdict-in tilt relative flex flex-col gap-5 rounded-md border border-border bg-surface p-5 sm:p-7 ${result.verdict === "high_risk" ? "flash-danger" : ""}`}
      >
        {/* The stamp lands with a short light flash in the verdict's tone, behind the text. */}
        <span aria-hidden="true" className="stamp-flash" style={{ "--flash": VERDICT_TONE_VAR[result.verdict] } as React.CSSProperties} />
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-dashed border-border pb-3">
          <h2 className="display text-2xl">Watch report</h2>
          <p className="font-mono text-xs text-muted">
            <time dateTime={result.checkedAt}>{reportDate(result.checkedAt)}</time>
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
          <div className="flex min-w-0 flex-col gap-2">
            {listed?.token ? (
              <p className="display min-w-0 text-4xl break-words sm:text-5xl">
                {listed.token.name} <span className="font-mono text-base font-normal text-muted">{listed.token.symbol}</span>
              </p>
            ) : (
              <p className="display text-4xl text-muted sm:text-5xl">Unnamed token</p>
            )}
            <p className="text-sm text-muted">
              Mint <CopyAddress address={result.mint} label="mint address" />
            </p>
          </div>
          <div className="flex flex-col items-start gap-3 sm:items-end">
            <h3 id="verdict-title">
              <span className="sr-only">Verdict: </span>
              <VerdictPill verdict={result.verdict} size="lg" className="stamp-in" />
            </h3>
            <RiskMeter verdict={result.verdict} counts={counts} />
          </div>
        </div>

        <p className={`text-base font-medium ${TONE_TEXT[verdict.tone]}`}>{verdict.note}</p>

        {reasons.length > 0 && (
          <ol className="flex flex-col border-t border-border" aria-label="Top reasons">
            {reasons.map((r, i) => (
              <li key={r.id} className="flex gap-3 border-b border-border py-2.5 text-sm">
                <span aria-hidden="true" className="font-mono text-muted">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className={SEVERITY_STYLE[r.severity].text}>{r.label}</span>
              </li>
            ))}
          </ol>
        )}

        <p className="font-mono text-xs text-muted" aria-label="Signals found">
          <span className={counts.critical > 0 ? "text-danger" : ""}>{counts.critical} critical</span> ·{" "}
          <span className={counts.warn > 0 ? "text-warning" : ""}>
            {counts.warn} {counts.warn === 1 ? "warning" : "warnings"}
          </span>{" "}
          · {counts.info} info
        </p>
        <ShareBar verdict={result.verdict} mint={result.mint} />
      </section>

      <p className="-mt-5 text-sm text-muted">
        {HONESTY_NOTE}{" "}
        <a
          href={wrongResultUrl(result.mint)}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-4 transition-colors hover:text-foreground"
        >
          Report a wrong result<span className="sr-only"> on GitHub (opens in a new tab)</span>
        </a>
      </p>

      {down.length > 0 && (
        <div role="note" className="flex gap-2 border-l-2 border-warning bg-warning-bg p-3 text-sm text-foreground">
          <Icon name="triangle" className="mt-0.5 size-4 text-warning" />
          <div>
            <p className="font-medium">Partial data</p>
            <ul>
              {down.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="text-muted">The checks that needed it were skipped. Try again in a minute.</p>
          </div>
        </div>
      )}

      {/* Explanation: rule-based on the website (see AUDIT.md, trade-offs) */}
      <section aria-labelledby="explain-title" className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h2 id="explain-title" className={SECTION_TITLE}>
            What this means
          </h2>
          <span
            className="text-xs text-muted italic"
            title="Written from fixed rules for each check, not by AI"
          >
            (rule-based, not AI)
          </span>
        </div>
        <p className="max-w-[68ch] text-base leading-relaxed">
          {ruleBasedSummary(result.signals, result.mint)}
        </p>
      </section>

      {/* Checks that fired */}
      <section aria-labelledby="signals-title" className="flex flex-col gap-3">
        <h2 id="signals-title" className={SECTION_TITLE}>
          Checks that fired
        </h2>
        {signals.length === 0 ? (
          <p className="text-sm text-muted">None of our checks fired.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {signals.map((s, i) => {
              const style = SEVERITY_STYLE[s.severity];
              return (
                <li
                  key={s.id}
                  className={`scan-line flex flex-col gap-2 rounded-sm border-l-2 border-border bg-surface p-3 ${style.border}`}
                  style={{ "--i": i } as React.CSSProperties}
                >
                  <span className={`flex items-center gap-1.5 font-mono text-xs font-semibold ${style.text}`}>
                    <Icon name={style.icon} className="size-4" />
                    {signalTag(s.severity)}
                  </span>
                  <span className="text-sm font-medium">{s.label}</span>
                  <span className="text-sm text-muted">{s.detail}</span>
                  <details className="group text-sm">
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-ok underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
                      Why it matters
                      <Icon name="chevron" className="size-4 transition-transform duration-150 group-open:rotate-180" />
                    </summary>
                    <p className="pt-2 text-foreground">{whyItMatters(s, result.mint)}</p>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Liquidity and market */}
      <section aria-labelledby="market-title" className="flex flex-col gap-3">
        <h2 id="market-title" className={SECTION_TITLE}>
          Liquidity and pools
        </h2>
        {listed ? (
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Stat term={<Term id="liquidity">{liquidityTerm(listed.liquidityScope)}</Term>}>
                <CountUp key={runKey} value={listed.totalLiquidityUsd} format={formatUsd} />
              </Stat>
              <Stat term="24h volume">
                <CountUp key={runKey} value={listed.volume24hUsd} format={formatUsd} />
              </Stat>
              <Stat term={<Term id="pool">{poolAgeTerm(listed.allPoolsSeen)}</Term>}>{formatAge(listed.oldestPoolAgeDays)}</Stat>
            </dl>
            {listed.pools.length > 0 && (
              <ul className="flex flex-col gap-1 border-t border-border pt-3 text-sm">
                {listed.pools.slice(0, 3).map((p) => (
                  <li key={p.address} className="flex min-w-0 items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{p.name}</span>
                    <span className="shrink-0 font-mono text-xs text-muted" title={p.address}>
                      {truncateAddress(p.address)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Attribution />
          </div>
        ) : (
          <div className="flex flex-col gap-2 border-t border-border pt-4 text-sm text-muted">
            <p>{market?.status === "not_listed" ? "CoinGecko lists no pools for this token." : "Market data was not available."}</p>
            <Attribution />
          </div>
        )}
      </section>

      {/* Holders */}
      <section aria-labelledby="holders-title" className="flex flex-col gap-3">
        <h2 id="holders-title" className={SECTION_TITLE}>
          {holders?.source === "rpc" ? "Largest token accounts" : "Largest holders"}
        </h2>
        {holders ? (
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <p className="text-sm">
              <Term id="holder_concentration">Holder concentration</Term>: top 10 hold{" "}
              <span className="font-mono font-semibold tabular-nums">
                <CountUp key={runKey} value={holders.top10Share} format={formatPercent} />
              </span>
              <span className="text-muted">{holderShareSuffix(holders)}</span>
            </p>
            <HolderChart holders={holders.holders} />
            <p className="text-xs text-muted">{holderSourceNote(holders)}</p>
          </div>
        ) : (
          <p className="border-t border-border pt-4 text-sm text-muted">Holder data was not available.</p>
        )}
      </section>

      {/* On-chain permissions */}
      <section aria-labelledby="facts-title" className="flex flex-col gap-3">
        <h2 id="facts-title" className={SECTION_TITLE}>
          On-chain permissions
        </h2>
        <dl className="grid grid-cols-1 gap-px border-y border-border bg-border sm:grid-cols-2">
          <Fact term={<Term id="mint_authority">Mint authority</Term>}>{mintOk ? <Authority value={mintOk.mintAuthority} label="mint authority" /> : EMPTY}</Fact>
          <Fact term={<Term id="freeze_authority">Freeze authority</Term>}>
            {mintOk ? <Authority value={mintOk.freezeAuthority} label="freeze authority" /> : EMPTY}
          </Fact>
          <Fact term="Token program">{mintOk ? (mintOk.isToken2022 ? "Token-2022" : "SPL Token") : EMPTY}</Fact>
          {mintOk?.transferFee ? (
            <Fact term="Transfer fee">{formatTransferFee(mintOk.transferFee)}</Fact>
          ) : (
            <Fact term={<Term id="token_2022">Extensions</Term>}>{mintOk ? String(mintOk.extensions.length) : EMPTY}</Fact>
          )}
        </dl>
        <p className="text-xs text-muted">
          Checked <time dateTime={result.checkedAt}>{new Date(result.checkedAt).toLocaleString()}</time>.
        </p>
      </section>
    </div>
  );
}

function Attribution() {
  return (
    <p className="text-xs text-muted">
      <a
        href={COINGECKO_API_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-4 hover:text-foreground"
      >
        Data by CoinGecko API
      </a>
    </p>
  );
}

type HolderList = NonNullable<CheckResult["data"]["holders"]>["holders"];

function HolderChart({ holders }: { holders: HolderList }) {
  const bars = holderBars(holders);
  if (bars.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1.5" aria-label="Share of supply per holder">
      {bars.map((b) => (
        <li key={b.key} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-xs sm:grid-cols-[minmax(0,12rem)_1fr_auto]">
          <span className="min-w-0 truncate font-mono" title={b.label}>
            {b.label}
            {b.infrastructure && <span className="ml-1 rounded bg-surface-2 px-1 text-[10px] text-muted">pool</span>}
          </span>
          <span className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
            <span
              className={`bar-grow block h-full rounded-full ${b.key === "rest" ? "bg-border" : b.infrastructure ? "bg-neutral" : "bg-accent"}`}
              style={{ width: `${b.percentage}%` }}
            />
          </span>
          <span className="w-14 text-right font-mono tabular-nums">{formatPercent(b.percentage)}</span>
        </li>
      ))}
    </ul>
  );
}

function Authority({ value, label }: { value: string | null; label: string }) {
  if (value === null) return <span className="font-mono">Revoked</span>;
  return <CopyAddress address={value} label={label} />;
}

function Stat({ term, children }: { term: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted">{term}</dt>
      <dd className="font-mono text-lg font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

function Fact({ term, children }: { term: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 bg-surface px-4 py-3">
      <dt className="shrink-0 text-sm text-muted">{term}</dt>
      <dd className="min-w-0 text-right font-mono text-sm">{children}</dd>
    </div>
  );
}
