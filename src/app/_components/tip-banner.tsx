"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { SAFETY_TIPS, readTipsDismissed, writeTipsDismissed } from "@/lib/ui/hub";
import { Icon } from "./icons";
import { useReducedMotion } from "./motion";

const ROTATE_MS = 8_000;
const noop = () => () => {};
const storage = () => (typeof window === "undefined" ? undefined : window.localStorage);

/** Rotating safety tip. Closing it is remembered in localStorage when allowed (see readTipsDismissed). */
export function TipBanner() {
  // Read after hydration: the server renders the banner, a stored dismissal hides it on the client.
  const storedDismissed = useSyncExternalStore(noop, () => readTipsDismissed(storage()), () => false);
  const [closed, setClosed] = useState(false);
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % SAFETY_TIPS.length), ROTATE_MS);
    return () => clearInterval(timer);
  }, [reduced]);

  if (closed || storedDismissed) return null;

  return (
    <aside aria-label="Safety tip" className="flex items-start gap-3 border-b border-border pb-3 text-sm">
      <Icon name="bulb" className="mt-0.5 size-4 shrink-0 text-warning" />
      {/* Two lines reserved on a phone, so a longer tip never pushes the page down. */}
      <p className="min-h-[2lh] min-w-0 flex-1 sm:min-h-0">
        <span className="mr-1.5 font-semibold">From the tower:</span>
        {/* Changes every few seconds: not announced, so screen readers are not interrupted. */}
        <span key={index} className="tip-text">
          {SAFETY_TIPS[index]}
        </span>
      </p>
      <button
        type="button"
        onClick={() => {
          writeTipsDismissed(storage());
          setClosed(true);
        }}
        className="-m-1 rounded-md p-1 text-muted transition-colors hover:text-foreground"
        aria-label="Dismiss safety tips"
      >
        <Icon name="x" className="size-4" />
      </button>
    </aside>
  );
}
