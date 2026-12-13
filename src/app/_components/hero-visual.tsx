"use client";

import { useEffect, useState, type ComponentType } from "react";
import { probeSceneEnvironment, shouldLoad3d } from "@/lib/ui/scene-gate";
import { useReducedMotion } from "./motion";

type Scene = ComponentType<{ onReady: () => void }>;

/** Fallback start when the visitor has not moved the mouse yet: long after the page has settled. */
const IDLE_START_MS = 6000;

/**
 * The hero's picture. The SVG radar (children, server-rendered) is always there first and stays on phones, tablets,
 * under reduced motion and without WebGL. On a desktop the 3D watchtower is fetched once the page has loaded and the
 * browser is idle, at the first mouse move or after a few seconds, then fades in over the radar. Same box, so
 * nothing shifts; the page is fully usable before and without it.
 */
export function HeroVisual({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const [scene, setScene] = useState<Scene | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let canceled = false;
    let started = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let idleHandle: number | undefined;

    const load = () => {
      if (started || canceled) return;
      started = true;
      window.removeEventListener("pointermove", onFirstMove);
      clearTimeout(timer);
      if (!shouldLoad3d(probeSceneEnvironment(window))) return;
      import("./watchtower-scene")
        .then((m) => {
          if (!canceled) setScene(() => m.WatchtowerScene);
        })
        .catch(() => {
          // Chunk failed to load: the radar stays.
        });
    };
    const whenIdle = () => {
      if (typeof window.requestIdleCallback === "function") idleHandle = window.requestIdleCallback(load, { timeout: 2000 });
      else load();
    };
    const onFirstMove = () => whenIdle();
    const afterLoad = () => {
      window.addEventListener("pointermove", onFirstMove, { once: true, passive: true });
      timer = setTimeout(whenIdle, IDLE_START_MS);
    };

    if (document.readyState === "complete") afterLoad();
    else window.addEventListener("load", afterLoad, { once: true });

    return () => {
      canceled = true;
      clearTimeout(timer);
      window.removeEventListener("load", afterLoad);
      window.removeEventListener("pointermove", onFirstMove);
      if (idleHandle !== undefined) window.cancelIdleCallback?.(idleHandle);
    };
  }, []);

  const Scene = reduced ? null : scene;
  const showScene = Scene !== null && ready;
  return (
    <div className="relative">
      <div className={`transition-opacity duration-700 ${showScene ? "opacity-0" : "opacity-100"}`}>{children}</div>
      {Scene && (
        // Bleeds past the column on the right, top and bottom only, so it never covers the headline or the form.
        <div
          aria-hidden="true"
          className={`absolute -top-10 -right-6 -bottom-10 left-0 hidden transition-opacity duration-700 lg:block ${showScene ? "opacity-100" : "opacity-0"}`}
        >
          <Scene onReady={() => setReady(true)} />
        </div>
      )}
    </div>
  );
}
