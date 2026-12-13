// The watchtower's radar: a sweep turning over a stylized chain of blocks on the shoreline. Decorative only (the
// form next to it is the content), so it is hidden from assistive tech. No JavaScript: CSS turns the sweep and
// lights each block as the sweep passes (.radar-* in globals.css). `scanning` speeds it up while a check runs.
// Server-renderable, so it paints with the first HTML and never shifts the layout.

const C = 120; // center of the 240x240 view box
const R = 112;
const SWEEP_DEG = 40;
const TURN_S = 6;

/** A point at `deg` degrees clockwise from twelve o'clock, `r` from the center. */
function polar(deg: number, r: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [C + r * Math.sin(rad), C - r * Math.cos(rad)];
}

const [leadX, leadY] = polar(SWEEP_DEG, R);
const WEDGE = `M${C} ${C} L${C} ${C - R} A${R} ${R} 0 0 1 ${leadX.toFixed(2)} ${leadY.toFixed(2)} Z`;

// The chain: blocks along a gentle curve across the lower half, the shoreline the tower watches. One is a trap.
const BLOCKS = [
  { x: 46, y: 150 },
  { x: 70, y: 162 },
  { x: 96, y: 170 },
  { x: 124, y: 172, trap: true },
  { x: 152, y: 168 },
  { x: 178, y: 158 },
  { x: 200, y: 144 },
].map((b) => {
  // When the sweep's leading edge reaches the block: its angle from twelve o'clock, minus the wedge width.
  const deg = ((Math.atan2(b.x - C, -(b.y - C)) * 180) / Math.PI + 360) % 360;
  const delay = ((((deg - SWEEP_DEG) % 360) + 360) % 360) / 360;
  return { ...b, trap: b.trap ?? false, delay: `${(delay * TURN_S).toFixed(2)}s` };
});

const TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

export function Radar({ scanning = false, className = "" }: { scanning?: boolean; className?: string }) {
  return (
    <div className={`radar text-muted ${className}`} data-scanning={scanning ? "" : undefined} aria-hidden="true">
      <svg viewBox="0 0 240 240" className="block size-full" focusable="false">
        <defs>
          <linearGradient id="radar-sweep-fill" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--sweep)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--sweep)" />
          </linearGradient>
        </defs>

        {/* Rings, crosshair and bearing ticks: fine lines in the muted ink. */}
        <g fill="none" stroke="currentColor" strokeWidth="0.75" opacity="0.55">
          <circle cx={C} cy={C} r={R} />
          <circle cx={C} cy={C} r={84} strokeDasharray="2 4" />
          <circle cx={C} cy={C} r={56} strokeDasharray="2 4" />
          <circle cx={C} cy={C} r={28} strokeDasharray="2 4" />
          <path d={`M${C} ${C - R}V${C + R}M${C - R} ${C}H${C + R}`} opacity="0.5" />
          {TICKS.map((deg) => {
            const [x1, y1] = polar(deg, R);
            const [x2, y2] = polar(deg, deg % 90 === 0 ? R - 9 : R - 4);
            return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} />;
          })}
        </g>

        {/* The shoreline: blocks joined into a chain. */}
        <g fill="none" stroke="currentColor" strokeWidth="1">
          <polyline points={BLOCKS.map((b) => `${b.x},${b.y}`).join(" ")} opacity="0.6" />
          {BLOCKS.map((b) => (
            <rect
              key={`${b.x}`}
              x={b.x - 5}
              y={b.y - 5}
              width={10}
              height={10}
              fill="var(--background)"
              stroke={b.trap ? "var(--danger)" : "currentColor"}
            />
          ))}
        </g>

        {/* Each block flares as the sweep passes; the trap flares red. */}
        {BLOCKS.map((b) => (
          <rect
            key={`blip-${b.x}`}
            className="radar-blip"
            style={{ "--delay": b.delay } as React.CSSProperties}
            x={b.x - 5}
            y={b.y - 5}
            width={10}
            height={10}
            fill={b.trap ? "var(--danger)" : "var(--ok)"}
          />
        ))}

        <circle className="radar-pulse" cx={C} cy={C} r={R} fill="none" stroke="var(--ok)" strokeWidth="1.5" />

        <g className="radar-sweep">
          <path d={WEDGE} fill="url(#radar-sweep-fill)" />
          <line x1={C} y1={C} x2={leadX} y2={leadY} stroke="var(--ok)" strokeWidth="1.25" />
        </g>

        {/* The tower at the center. */}
        <circle cx={C} cy={C} r={3.5} fill="var(--ok)" />
      </svg>
    </div>
  );
}
