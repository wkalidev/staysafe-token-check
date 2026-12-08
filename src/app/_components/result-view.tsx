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
  verdictCopy,
  type Tone,
} from "@/lib/ui/format";
import type { Severity } from "@/lib/score/types";
import { signalTag } from "@/lib/ui/content";
import { CopyAddress } from "./copy-address";
import { Icon } from "./icons";
import { CountUp } from "./motion";

const TONE_CLASS: Record<Tone, string> = {
  danger: "border-danger/60 bg-danger-bg text-danger",
  warning: "border-warning/60 bg-warning-bg text-warning",
  ok: "border-ok/50 bg-ok-bg text-ok",
  neutral: "border-border bg-neutral-bg text-neutral",
};

const SEVERITY_STYLE: Record<Severity, { className: string; icon: "octagon" | "triangle" | "info" }> = {
  critical: { className: "text-danger", icon: "octagon" },
  warn: { className: "text-warning", icon: "triangle" },
  info: { className: "text-muted", icon: "info" },
};

export function ResultView({ result }: { result: CheckResult }) {
  const verdict = verdictCopy(result.verdict);
  const { market, mint, holders, errors } = result.data;
  const down = sourceDownMessages(errors);
  const listed = market?.status === "listed" ? market : null;
  const mintOk = mint?.status === "ok" ? mint : null;
  // A new check replays the count-up even when the numbers are the same.
  const runKey = `${result.mint}@${result.checkedAt}`;

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="verdict-title"
        className={`verdict-in rounded-xl border p-5 ${TONE_CLASS[verdict.tone]} ${result.verdict === "high_risk" ? "flash-danger" : ""}`}
      >
        <div className="flex items-start gap-3">
          <Icon name={verdict.icon} className="mt-0.5 size-6" />
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium uppercase tracking-wide opacity-80">Verdict</p>
            <h2 id="verdict-title" className="text-xl font-semibold">
              {verdict.title}
            </h2>
            <p className="text-sm text-foreground">{verdict.note}</p>
            {listed?.token && (
              <p className="mt-1 text-sm text-muted">
                {listed.token.name} <span className="font-mono">({listed.token.symbol})</span>
              </p>
            )}
            <p className="text-sm text-muted">
              Mint <CopyAddress address={result.mint} label="mint address" />
            </p>
          </div>
        </div>
      </section>

      <p className="-mt-3 text-sm text-muted">{HONESTY_NOTE}</p>

      {down.length > 0 && (
        <div role="note" className="flex gap-2 rounded-lg border border-warning/50 bg-warning-bg p-3 text-sm text-foreground">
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

      <section aria-labelledby="signals-title" className="flex flex-col gap-3">
        <h2 id="signals-title" className="text-sm font-semibold uppercase tracking-wide text-muted">
          Signals
        </h2>
        {result.signals.length === 0 ? (
          <p className="text-sm text-muted">None of our checks fired.</p>
        ) : (
          <ul className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface font-mono text-sm">
            {sortSignals(result.signals).map((s, i) => {
              const style = SEVERITY_STYLE[s.severity];
              return (
                <li
                  key={s.id}
                  className="scan-line flex flex-col gap-1 border-b border-border px-3 py-2.5 last:border-b-0 sm:flex-row sm:gap-3"
                  style={{ "--i": i } as React.CSSProperties}
                >
                  <span className={`flex shrink-0 items-start gap-1.5 font-semibold sm:w-32 ${style.className}`}>
                    <Icon name={style.icon} className="mt-0.5 size-4" />
                    <span>
                      <span aria-hidden="true">[</span>
                      {signalTag(s.severity)}
                      <span aria-hidden="true">]</span>
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-sans font-medium">{s.label}</span>
                    <span className="font-sans text-muted">{s.detail}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="facts-title" className="flex flex-col gap-3">
        <h2 id="facts-title" className="text-sm font-semibold uppercase tracking-wide text-muted">
          Raw facts
        </h2>
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2">
          <Fact term={liquidityTerm(listed?.liquidityScope ?? null)} mono>
            {listed ? <CountUp key={runKey} value={listed.totalLiquidityUsd} format={formatUsd} /> : EMPTY}
          </Fact>
          <Fact term="24h volume" mono>
            {listed ? <CountUp key={runKey} value={listed.volume24hUsd} format={formatUsd} /> : EMPTY}
          </Fact>
          <Fact term={poolAgeTerm(listed?.allPoolsSeen ?? null)} value={listed ? formatAge(listed.oldestPoolAgeDays) : EMPTY} mono />
          <Fact
            term={holders?.source === "rpc" ? "Top 10 token accounts" : "Top 10 holders"}
            mono
            wide={holders !== null && holderShareSuffix(holders) !== ""}
          >
            {holders ? (
              <>
                <CountUp key={runKey} value={holders.top10Share} format={formatPercent} />
                {holderShareSuffix(holders)}
              </>
            ) : (
              EMPTY
            )}
          </Fact>
          <Fact term="Mint authority">
            {mintOk ? <Authority value={mintOk.mintAuthority} label="mint authority" /> : EMPTY}
          </Fact>
          <Fact term="Freeze authority">
            {mintOk ? <Authority value={mintOk.freezeAuthority} label="freeze authority" /> : EMPTY}
          </Fact>
          {/* Only Token-2022 mints with the transfer fee extension have this row; it spans both columns. */}
          {mintOk?.transferFee && <Fact term="Transfer fee" value={formatTransferFee(mintOk.transferFee)} mono wide />}
        </dl>
        {!listed && market?.status === "not_listed" && (
          <p className="text-xs text-muted">No market data: Coingecko lists no pools for this token.</p>
        )}
        <p className="text-xs text-muted">
          Checked <time dateTime={result.checkedAt}>{new Date(result.checkedAt).toLocaleString()}</time>.
        </p>
      </section>
    </div>
  );
}

function Authority({ value, label }: { value: string | null; label: string }) {
  if (value === null) return <span className="font-mono">Revoked</span>;
  return <CopyAddress address={value} label={label} />;
}

function Fact({
  term,
  value,
  mono = false,
  wide = false,
  children,
}: {
  term: string;
  value?: string;
  mono?: boolean;
  /** Spans both columns, for an odd row out. */
  wide?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={`flex items-center justify-between gap-4 bg-surface px-4 py-3 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="shrink-0 text-sm text-muted">{term}</dt>
      {/* Wraps on narrow screens: "59.29% (18.23% excluding pools and programs)" overflowed a 390px phone. */}
      <dd className={`min-w-0 text-right text-sm sm:whitespace-nowrap ${mono ? "font-mono tabular-nums" : ""}`}>
        {children ?? value}
      </dd>
    </div>
  );
}
