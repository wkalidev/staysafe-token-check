"use client";

import { useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY } from "@/lib/ui/theme-script";

type Theme = "dark" | "light";
const EVENT = "themechange";

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event(EVENT));
}

/** Dark by default. A saved choice is applied before paint by THEME_SCRIPT in the root layout. */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "dark" as Theme);

  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = `Switch to ${next} theme`;

  return (
    <button
      type="button"
      onClick={() => {
        applyTheme(next);
        try {
          localStorage.setItem(THEME_STORAGE_KEY, next);
        } catch {
          // Storage blocked: the choice lasts for this page only.
        }
      }}
      className="inline-flex items-center justify-center rounded-md border border-border px-3 py-1.5 text-sm text-muted transition-colors hover:text-foreground"
      // The label says what a press does; pressed means the light theme (not the default) is on.
      aria-label={label}
      aria-pressed={theme === "light"}
      title={label}
    >
      {theme === "dark" ? "Light theme" : "Dark theme"}
    </button>
  );
}
