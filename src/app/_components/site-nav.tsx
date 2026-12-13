"use client";

import { useEffect, useState } from "react";
import { REPO_URL, TELEGRAM_ALERTS_URL, TELEGRAM_BOT_URL } from "@/lib/ui/content";
import { Icon, type IconName } from "./icons";

type NavItem = { label: string; href: string; icon: IconName; section?: string; external?: boolean };

const NAV: NavItem[] = [
  { label: "Check a token", href: "#check", icon: "search", section: "check" },
  { label: "Live feed", href: "#feed", icon: "activity", section: "feed" },
  { label: "Scout reports", href: "#scout", icon: "radar", section: "scout" },
  { label: "How it works", href: "#how-it-works", icon: "book", section: "how-it-works" },
  { label: "Stay Safe channel", href: TELEGRAM_ALERTS_URL, icon: "megaphone", external: true },
  { label: "Telegram bot", href: TELEGRAM_BOT_URL, icon: "bot", external: true },
  { label: "GitHub", href: REPO_URL, icon: "code", external: true },
];

const SECTIONS = ["check", "feed", "how-it-works"] as const;

/** Sidebar on wide screens, a scrolling row of chips on small ones. The section in view is marked current. */
export function SiteNav() {
  const [active, setActive] = useState<string>("check");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-20% 0px -60% 0px" },
    );
    for (const id of SECTIONS) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <nav aria-label="Main">
      <ul className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
        {NAV.map((item, i) => {
          const current = item.section !== undefined && item.section === active;
          return (
            <li key={item.label} className={item.external && !NAV[i - 1]?.external ? "lg:mt-4 lg:border-t lg:border-border lg:pt-4" : ""}>
              <a
                href={item.href}
                onClick={() => item.section && setActive(item.section === "scout" ? "feed" : item.section)}
                {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                aria-current={current ? "location" : undefined}
                className={`nav-link group relative flex items-center gap-2.5 rounded-lg border px-3 py-1.5 text-sm whitespace-nowrap transition-colors lg:border-transparent lg:py-2 ${
                  current
                    ? "border-ok/40 bg-ok-bg/70 font-medium text-foreground lg:border-ok/30"
                    : "border-border bg-surface/60 text-muted hover:bg-surface-2 hover:text-foreground lg:bg-transparent"
                }`}
              >
                <Icon name={item.icon} className={`size-4 transition-colors ${current ? "text-ok" : "group-hover:text-ok"}`} />
                {item.label}
                {item.external && <span className="sr-only"> (opens in a new tab)</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
