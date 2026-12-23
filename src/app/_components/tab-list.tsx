"use client";

import { useRef } from "react";
import { tabForKey } from "@/lib/ui/tabs";

type Tab<Id extends string> = { id: Id; label: string };

export const tabId = (prefix: string, id: string) => `${prefix}-${id}`;

/**
 * A tab list that filters one panel: aria-selected, one tab stop, arrows, Home and End. The selected tab is a solid
 * block in the text color, so it stands out in both themes without relying on hue.
 */
export function TabList<Id extends string>({
  tabs,
  selected,
  onSelect,
  label,
  idPrefix,
  panelId,
  className = "",
}: {
  tabs: readonly Tab<Id>[];
  selected: Id;
  onSelect: (id: Id) => void;
  label: string;
  idPrefix: string;
  panelId: string;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="tablist" aria-label={label} className={`flex flex-wrap gap-1 ${className}`}>
      {tabs.map((tab, i) => {
        const active = tab.id === selected;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={tabId(idPrefix, tab.id)}
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => {
              const next = tabForKey(event.key, i, tabs.length);
              if (next === null) return;
              event.preventDefault();
              onSelect(tabs[next]!.id);
              refs.current[next]?.focus();
            }}
            className={`rounded-sm px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors ${
              active ? "bg-foreground font-semibold text-background" : "text-muted hover:bg-surface-2 hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
