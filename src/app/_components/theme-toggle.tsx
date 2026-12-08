"use client";

import { useEffect, useSyncExternalStore } from "react";

type Theme = "dark" | "light";
const STORAGE_KEY = "theme";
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

/** Dark by default. A saved choice is applied after hydration (no inline script). */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "dark" as Theme);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === "light") applyTheme("light");
    } catch {
      // Storage blocked: keep the default.
    }
  }, []);

  const next: Theme = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => {
        applyTheme(next);
        try {
          localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // Storage blocked: the choice lasts for this page only.
        }
      }}
      className="rounded-md border border-border px-3 py-1.5 text-sm text-muted hover:text-foreground"
      aria-label={`Switch to ${next} theme`}
    >
      {theme === "dark" ? "Light" : "Dark"}
    </button>
  );
}
