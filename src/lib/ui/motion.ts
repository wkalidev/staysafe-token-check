// Pure motion helpers: no DOM, no React. Timing lives in the components; the math lives here.

export const COUNT_UP_MS = 600;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Value to display `elapsedMs` into a count-up from 0 to `target`.
 * Always returns exactly `target` once the duration has passed, and immediately when motion is reduced.
 */
export function countUpValue(
  target: number,
  elapsedMs: number,
  { durationMs = COUNT_UP_MS, reducedMotion = false }: { durationMs?: number; reducedMotion?: boolean } = {},
): number {
  if (reducedMotion || durationMs <= 0 || !Number.isFinite(target) || elapsedMs >= durationMs) return target;
  if (elapsedMs <= 0) return 0;
  return target * easeOutCubic(elapsedMs / durationMs);
}

export type TypewriterState = { phrase: number; chars: number; deleting: boolean };

export const TYPEWRITER_TIMING = { type: 55, erase: 28, hold: 1600, gap: 350 } as const;

/** Next typewriter step and how long to wait before it. Types a phrase, holds it, erases, moves on. */
export function typewriterStep(
  state: TypewriterState,
  phrases: readonly string[],
): { next: TypewriterState; delayMs: number } {
  const text = phrases[state.phrase] ?? "";
  if (!state.deleting) {
    if (state.chars < text.length) return { next: { ...state, chars: state.chars + 1 }, delayMs: TYPEWRITER_TIMING.type };
    return { next: { ...state, deleting: true }, delayMs: TYPEWRITER_TIMING.hold };
  }
  if (state.chars > 0) return { next: { ...state, chars: state.chars - 1 }, delayMs: TYPEWRITER_TIMING.erase };
  return {
    next: { phrase: (state.phrase + 1) % Math.max(phrases.length, 1), chars: 0, deleting: false },
    delayMs: TYPEWRITER_TIMING.gap,
  };
}

/**
 * Tilt toward the pointer for a card: x and y are the pointer's position across the card (0 to 1). Returns degrees
 * for rotateX and rotateY, at most `maxDeg` either way, rounded so tiny moves do not restyle the card.
 */
export function tiltAngles(x: number, y: number, maxDeg = 3): { rotateX: number; rotateY: number } {
  const clamp = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0.5));
  const round = (n: number) => Math.round(n * 10) / 10 || 0;
  return {
    rotateX: round(-(clamp(y) - 0.5) * 2 * maxDeg),
    rotateY: round((clamp(x) - 0.5) * 2 * maxDeg),
  };
}

/** Mints in `next` that were not in `previous`: the logbook lines that arrived with a refresh and slide in. */
export function arrivedMints(previous: readonly { mint: string }[], next: readonly { mint: string }[]): string[] {
  const known = new Set(previous.map((i) => i.mint));
  return next.filter((i) => !known.has(i.mint)).map((i) => i.mint);
}
