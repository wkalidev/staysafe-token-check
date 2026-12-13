import type { Verdict } from "@/lib/score/types";
import type { SignalCounts } from "@/lib/ui/report";
import { meterStep } from "@/lib/ui/report";

// A half-circle gauge in four bands. The needle marks the verdict's band, not a computed score: the checks are
// rules, and a precise-looking number would promise more than they know. Colour is never the only cue: the
// verdict title and the counts sit next to it in text.

const BANDS = ["stroke-ok", "stroke-warning", "stroke-warning", "stroke-danger"] as const;
const BAND_NAMES = ["no major red flags", "caution", "caution, several warnings", "high risk"] as const;
const C = { x: 60, y: 60, r: 46 };

function point(deg: number, r = C.r) {
  const rad = (deg * Math.PI) / 180;
  return { x: C.x + r * Math.cos(rad), y: C.y - r * Math.sin(rad) };
}

function arc(from: number, to: number) {
  const a = point(from);
  const b = point(to);
  return `M${a.x.toFixed(2)} ${a.y.toFixed(2)}A${C.r} ${C.r} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

export function RiskMeter({ verdict, counts }: { verdict: Verdict; counts: SignalCounts }) {
  const step = meterStep(verdict, counts);
  const label = step === null ? "Risk meter: not enough data to place this token" : `Risk meter: ${BAND_NAMES[step]}`;
  const needle = step === null ? null : point(180 - 45 * (step + 0.5), C.r - 14);

  return (
    <svg viewBox="0 0 120 68" className="w-32 shrink-0 sm:w-36" role="img" aria-label={label}>
      {BANDS.map((cls, i) => (
        <path
          key={i}
          d={arc(180 - 45 * i - 2, 180 - 45 * (i + 1) + 2)}
          fill="none"
          strokeWidth={10}
          strokeLinecap="butt"
          className={step === null ? "stroke-border" : step === i ? cls : `${cls} opacity-25`}
        />
      ))}
      {needle ? (
        <g className="meter-needle text-foreground">
          <line x1={C.x} y1={C.y} x2={needle.x} y2={needle.y} stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
          <circle cx={C.x} cy={C.y} r={4.5} fill="currentColor" />
        </g>
      ) : (
        <text x={C.x} y={C.y - 4} textAnchor="middle" className="fill-muted font-mono text-[20px] font-bold">
          ?
        </text>
      )}
    </svg>
  );
}
