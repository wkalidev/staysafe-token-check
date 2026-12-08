"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { countUpValue, typewriterStep, type TypewriterState } from "@/lib/ui/motion";

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True when the user asked for reduced motion. Server render assumes reduced (no motion until known). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => true,
  );
}

/**
 * Counts from 0 to `value` in ~600ms. The animated text is aria-hidden; screen readers
 * get only the final value. Mount with a new `key` to replay.
 */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(() => countUpValue(value, 0, { reducedMotion: reduced }));

  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const next = countUpValue(value, now - start);
      setShown(next);
      if (next !== value) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);

  const final = format(value);
  return (
    <>
      <span aria-hidden="true">{reduced ? final : format(shown)}</span>
      <span className="sr-only">{final}</span>
    </>
  );
}

/** Cycles through phrases like a typewriter while `active`. Static first phrase under reduced motion. */
export function useTypewriter(phrases: readonly string[], active: boolean): string {
  const reduced = useReducedMotion();
  const [state, setState] = useState<TypewriterState>({ phrase: 0, chars: 0, deleting: false });

  useEffect(() => {
    if (!active || reduced) return;
    let timer: ReturnType<typeof setTimeout>;
    let current: TypewriterState = { phrase: 0, chars: 0, deleting: false };
    const step = () => {
      const { next, delayMs } = typewriterStep(current, phrases);
      current = next;
      setState(next);
      timer = setTimeout(step, delayMs);
    };
    // Start at once so text left from an earlier run is replaced on the next frame.
    timer = setTimeout(step, 0);
    return () => clearTimeout(timer);
  }, [active, reduced, phrases]);

  if (reduced) return phrases[0] ?? "";
  if (!active) return "";
  return (phrases[state.phrase] ?? "").slice(0, state.chars);
}

/**
 * Marks the list as revealed the first time it scrolls into view; CSS (.reveal / .reveal-item)
 * does the staggered fade. Uses a data attribute, not state, so it never re-renders.
 */
export function useRevealOnce<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      el.dataset.revealed = "true";
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          el.dataset.revealed = "true";
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return ref;
}
