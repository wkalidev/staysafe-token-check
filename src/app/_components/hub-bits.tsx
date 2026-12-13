// Small shared pieces of the home page hub. No hooks: usable from server and client components alike.
import type { FeedBadge } from "@/lib/feed/query";
import type { Verdict } from "@/lib/score/types";
import { verdictCopy, type Tone } from "@/lib/ui/format";
import { BADGE_TEXT, VERDICT_PILL, identicon } from "@/lib/ui/hub";
import { Icon } from "./icons";

export const PILL_TONE: Record<Tone, string> = {
  danger: "bg-danger-bg text-danger",
  warning: "bg-warning-bg text-warning",
  ok: "bg-ok-bg text-ok",
  neutral: "bg-neutral-bg text-neutral",
};

/** Text color per tone, for stamps and inline marks. */
export const TONE_TEXT: Record<Tone, string> = {
  danger: "text-danger",
  warning: "text-warning",
  ok: "text-ok",
  neutral: "text-neutral",
};

/**
 * Verdict as an inked stamp: color, icon and words together, so it never relies on color alone.
 * `size="lg"` is the watch report's stamp, tilted; the default is the small one used in lists.
 */
export function VerdictPill({ verdict, size = "sm", className = "" }: { verdict: Verdict; size?: "sm" | "lg"; className?: string }) {
  const { tone, icon } = verdictCopy(verdict);
  const scale =
    size === "lg" ? "stamp-tilt gap-2 px-3 py-1.5 text-2xl sm:text-3xl" : "gap-1 border px-1.5 py-0.5 text-sm";
  return (
    <span className={`stamp inline-flex shrink-0 items-center whitespace-nowrap ${TONE_TEXT[tone]} ${scale} ${className}`}>
      <Icon name={icon} className={size === "lg" ? "size-6" : "size-3.5"} />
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
      className={`inline-flex items-center gap-1 rounded-sm px-1 font-mono text-[11px] font-semibold tracking-wide ${PILL_TONE[tone]}`}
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
      className="shrink-0 rounded-sm"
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

/** A plain panel, for the few places that need one (errors, empty states). Most structure is lines and space. */
export const GLASS = "rounded-md border border-border bg-surface";
