// Small shared pieces of the home page hub. No hooks: usable from server and client components alike.
import type { FeedBadge } from "@/lib/feed/query";
import type { Verdict } from "@/lib/score/types";
import { verdictCopy, type Tone } from "@/lib/ui/format";
import { BADGE_TEXT, VERDICT_PILL, identicon } from "@/lib/ui/hub";
import { Icon } from "./icons";

export const PILL_TONE: Record<Tone, string> = {
  danger: "border-danger/40 bg-danger-bg text-danger",
  warning: "border-warning/40 bg-warning-bg text-warning",
  ok: "border-ok/40 bg-ok-bg text-ok",
  neutral: "border-border bg-neutral-bg text-neutral",
};

/** Verdict as colour, icon and text together, so it never relies on colour alone. */
export function VerdictPill({ verdict, className = "" }: { verdict: Verdict; className?: string }) {
  const { tone, icon } = verdictCopy(verdict);
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${PILL_TONE[tone]} ${className}`}
    >
      <Icon name={icon} className="size-3.5" />
      {VERDICT_PILL[verdict]}
    </span>
  );
}

const BADGE_STYLE: Record<FeedBadge, { tone: Tone; icon: "sparkle" | "flame" | "mask" }> = {
  new: { tone: "ok", icon: "sparkle" },
  hot: { tone: "warning", icon: "flame" },
  impersonation: { tone: "danger", icon: "mask" },
};

export function Badge({ badge }: { badge: FeedBadge }) {
  const { tone, icon } = BADGE_STYLE[badge];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-px font-mono text-[10px] font-semibold tracking-wider ${PILL_TONE[tone]}`}
    >
      <Icon name={icon} className="size-3" />
      {BADGE_TEXT[badge]}
    </span>
  );
}

/** A face drawn from the mint address only. Decorative: the name next to it carries the meaning. */
export function Identicon({ mint, size = 40 }: { mint: string; size?: number }) {
  const { hue, cells } = identicon(mint);
  return (
    <svg
      viewBox="0 0 5 5"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      shapeRendering="crispEdges"
      className="shrink-0 rounded-lg border border-border"
      style={{ backgroundColor: `hsl(${hue} 30% 14%)` }}
    >
      {cells.map((on, i) =>
        on ? <rect key={i} x={i % 5} y={Math.floor(i / 5)} width={1} height={1} fill={`hsl(${hue} 70% 62%)`} /> : null,
      )}
    </svg>
  );
}

/** Pulsing "live" dot. The pulse is decorative and stops under reduced motion. */
export function LiveDot() {
  return (
    <span aria-hidden="true" className="relative inline-flex size-2.5">
      <span className="live-ping absolute inset-0 rounded-full bg-accent" />
      <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
    </span>
  );
}

export const GLASS =
  "rounded-xl border border-border/80 bg-surface/75 backdrop-blur-sm shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset]";
