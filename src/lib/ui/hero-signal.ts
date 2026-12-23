// The checker tells the hero what is happening: idle, scanning, or a result with its verdict. A tiny store with no
// React, so the lazily loaded 3D scene and the checker never import each other. Holds no token data, only a verdict.
import type { Verdict } from "@/lib/score/types";

export type HeroState = { phase: "idle" } | { phase: "scanning" } | { phase: "result"; verdict: Verdict };

/** Glow per verdict in the scene, the site's dark-theme tones: red, amber, green (the lime), gray. */
export const VERDICT_GLOW: Record<Verdict, string> = {
  high_risk: "#ff7a5c",
  caution: "#f2a93b",
  looks_ok: "#b8f400",
  unknown: "#a9a294",
};

let state: HeroState = { phase: "idle" };
const listeners = new Set<() => void>();

export function getHeroState(): HeroState {
  return state;
}

export function setHeroState(next: HeroState): void {
  if (next.phase === state.phase && (next.phase !== "result" || (state.phase === "result" && state.verdict === next.verdict))) return;
  state = next;
  for (const listener of listeners) listener();
}

export function subscribeHero(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Theme color per verdict for page effects (the stamp's light flash): the same tones as the stamps, per theme. */
export const VERDICT_TONE_VAR: Record<Verdict, string> = {
  high_risk: "var(--danger)",
  caution: "var(--warning)",
  looks_ok: "var(--ok)",
  unknown: "var(--neutral)",
};

/**
 * The beam's angle (radians around the tower, 0 toward the viewer) when it points at the headline, on the left of
 * the scene; and the shortest time between two light passes over the headline.
 */
export const HEADLINE_BEAM_ANGLE = -Math.PI / 2;
export const BEAM_PASS_MIN_MS = 8000;
const BEAM_PASS_WINDOW = 0.12;

/** True when the beam faces the headline and the last light pass was long enough ago. */
export function shouldPassHeadline(beamAngle: number, lastPassAt: number, now: number): boolean {
  const off = Math.atan2(Math.sin(beamAngle - HEADLINE_BEAM_ANGLE), Math.cos(beamAngle - HEADLINE_BEAM_ANGLE));
  return Math.abs(off) < BEAM_PASS_WINDOW && now - lastPassAt >= BEAM_PASS_MIN_MS;
}

const beamListeners = new Set<() => void>();

/** The scene calls this when its beam sweeps past the headline; the headline answers with a faint light pass. */
export function emitBeamPass(): void {
  for (const listener of beamListeners) listener();
}

export function subscribeBeamPass(listener: () => void): () => void {
  beamListeners.add(listener);
  return () => beamListeners.delete(listener);
}
