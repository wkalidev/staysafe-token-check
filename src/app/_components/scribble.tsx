"use client";

import { useEffect, useRef } from "react";

/**
 * One word with a hand-drawn underline: an inline SVG stroke that draws itself once. In the first HTML the line is
 * already there (no JavaScript needed); "load" draws it on page load, "view" waits until the word scrolls into view.
 * The stroke is aria-hidden: the word reads as plain text.
 */
export function Scribble({ children, trigger = "view", className = "" }: { children: string; trigger?: "load" | "view"; className?: string }) {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = svg.current;
    if (trigger !== "view" || !el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            // Removing the wait starts the draw animation afresh.
            el.removeAttribute("data-wait");
            observer.disconnect();
          } else {
            el.setAttribute("data-wait", "");
          }
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [trigger]);

  return (
    <span className={`scribble-word ${className}`}>
      {children}
      <svg ref={svg} aria-hidden="true" focusable="false" className={`scribble scribble-${trigger}`} viewBox="0 0 100 14" preserveAspectRatio="none">
        <path pathLength={1} d="M2 8.5C18 5.5 38 9.5 58 6.8 74 4.8 88 5.6 98 6.4M9 11.6C34 9.6 60 11 91 9.4" />
      </svg>
    </span>
  );
}
