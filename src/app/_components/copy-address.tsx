"use client";

import { useRef, useState } from "react";
import { truncateAddress } from "@/lib/ui/format";
import { Icon } from "./icons";

/** Shortened address in mono, full value in the title, and a copy button. */
export function CopyAddress({ address, label = "address" }: { address: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the full address is still in the title attribute.
    }
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="font-mono" title={address}>
        {truncateAddress(address)}
      </span>
      <button
        type="button"
        onClick={copy}
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted hover:bg-surface-2 hover:text-foreground"
        aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
      >
        <Icon name="copy" className="size-3.5" />
        <span aria-hidden="true">{copied ? "Copied" : "Copy"}</span>
      </button>
    </span>
  );
}
