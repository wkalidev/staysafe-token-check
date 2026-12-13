"use client";

import { useEffect, useRef, useState } from "react";
import { subscribeBeamPass } from "@/lib/ui/hero-signal";
import { SCENE_MEDIA } from "@/lib/ui/scene-gate";

/** Desktop with a mouse and motion allowed: the only place the moving light effects run. */
const LIGHT_MEDIA = `${SCENE_MEDIA} and (prefers-reduced-motion: no-preference)`;

/**
 * The lamp's light behind the hero: a large, very soft glow around the tower. Static everywhere; on a desktop it
 * breathes slowly (opacity only), paused while the hero is off screen or the tab is hidden.
 */
export function LampLight() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let onScreen = true;
    const sync = () => el.toggleAttribute("data-paused", !onScreen || document.visibilityState !== "visible");
    const observer = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      sync();
    });
    observer.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <div ref={ref} aria-hidden="true" className="lamp-light" />;
}

/**
 * When the searchlight in the 3D scene sweeps toward the headline, a faint warm light passes behind it, at most
 * every eight seconds. Only the scene sends that signal, so phones, reduced motion and the SVG radar never get it.
 */
export function HeadlineLight() {
  const [pass, setPass] = useState(0);
  useEffect(() => {
    if (!window.matchMedia(LIGHT_MEDIA).matches) return;
    return subscribeBeamPass(() => setPass((n) => n + 1));
  }, []);
  // A new key replays the animation; the span sits behind the text, so the words keep their contrast.
  return pass > 0 ? <span key={pass} aria-hidden="true" className="headline-light" /> : null;
}

/**
 * A faint flashlight that follows the mouse over the dark page (dark theme, desktop with a mouse). Behind every
 * surface, moved with transform only, and only while the pointer moves; nothing runs at rest or on touch screens.
 */
export function Flashlight() {
  const ref = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(LIGHT_MEDIA);
    const sync = () => setEnabled(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const paint = () => {
      frame = 0;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      el.setAttribute("data-on", "");
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const leave = () => el.removeAttribute("data-on");
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [enabled]);

  return enabled ? <div ref={ref} aria-hidden="true" className="flashlight" /> : null;
}
