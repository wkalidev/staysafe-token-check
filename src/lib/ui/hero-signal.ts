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
