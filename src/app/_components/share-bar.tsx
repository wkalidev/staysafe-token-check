"use client";

import { useRef, useState } from "react";
import type { Verdict } from "@/lib/score/types";
import { shareLinks } from "@/lib/ui/report";
import { Icon } from "./icons";

const BUTTON =
  "inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm transition-colors duration-150 hover:border-ok hover:text-ok";

/** Copy the report link, or share it on X or Telegram. The shared text never contains the token's name. */
export function ShareBar({ verdict, mint }: { verdict: Verdict; mint: string }) {
  const links = shareLinks(verdict, mint);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function copy() {
    try {
      await navigator.clipboard.writeText(links.url);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the address bar holds the same link.
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-mono text-xs uppercase tracking-wider text-muted">Share</span>
      <button type="button" onClick={copy} className={BUTTON}>
        <Icon name={copied ? "check" : "link"} className="size-4" />
        <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
      </button>
      <a href={links.x} target="_blank" rel="noopener noreferrer" className={BUTTON}>
        <Icon name="x" className="size-4" />
        Post on X
      </a>
      <a href={links.telegram} target="_blank" rel="noopener noreferrer" className={BUTTON}>
        <Icon name="send" className="size-4" />
        Telegram
      </a>
    </div>
  );
}
