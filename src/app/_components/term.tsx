"use client";

import { useEffect, useId, useRef, useState } from "react";
import { TERMS, type TermId } from "@/lib/ui/terms";

/** Space kept between a tooltip and the edge of the screen. */
const EDGE = 12;

/**
 * A word with a one-sentence explanation: on hover, on keyboard focus or on a tap. It is a real button described by
 * the tooltip, so screen readers read the sentence after the word. CSS shows it (.term in globals.css), so it works
 * before and without JavaScript; the script only keeps it on screen and closes it on Escape (WCAG 1.4.13).
 */
export function Term({ id, children }: { id: TermId; children: React.ReactNode }) {
  const tipId = useId();
  const tip = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDismissed(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  function show() {
    const el = tip.current;
    if (el) {
      el.style.setProperty("--shift", "0px");
      const overflow = el.getBoundingClientRect().right - (document.documentElement.clientWidth - EDGE);
      if (overflow > 0) el.style.setProperty("--shift", `${-Math.ceil(overflow)}px`);
    }
    setDismissed(false);
    setOpen(true);
  }

  return (
    <span className="term" data-dismissed={dismissed || undefined} onPointerEnter={show} onPointerLeave={() => setOpen(false)}>
      <button type="button" aria-describedby={tipId} onFocus={show} onBlur={() => setOpen(false)} className="term-word">
        {children}
      </button>
      <span ref={tip} role="tooltip" id={tipId} className="term-tip">
        <span className="term-text">{TERMS[id]}</span>
      </span>
    </span>
  );
}
