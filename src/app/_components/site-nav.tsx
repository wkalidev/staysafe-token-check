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

/** The left rail's links on wide screens, a wrapping row on small ones. The section in view is marked current. */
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
      {/* Wraps on small screens instead of scrolling sideways: one page scroll, no scrollbar of its own. */}
      <ul className="flex flex-wrap gap-x-5 gap-y-2 lg:flex-col lg:gap-0">
        {NAV.map((item, i) => {
          const current = item.section !== undefined && item.section === active;
          const firstExternal = item.external && !NAV[i - 1]?.external;
          return (
            <li
              key={item.label}
              // External links live in the footer and the channel block on small screens; the rail shows them all.
              className={`${item.external ? "hidden lg:block" : ""} ${firstExternal ? "lg:mt-5 lg:border-t lg:border-border lg:pt-5" : ""}`}
            >
              <a
                href={item.href}
                onClick={() => item.section && setActive(item.section === "scout" ? "feed" : item.section)}
                {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                aria-current={current ? "location" : undefined}
                className={`relative flex items-center gap-2.5 py-1 text-sm whitespace-nowrap transition-colors lg:py-1.5 lg:pl-3 ${
                  current ? "font-semibold text-foreground" : "text-muted hover:text-foreground"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute bottom-0 left-0 h-0.5 w-full bg-accent transition-opacity lg:top-1.5 lg:bottom-1.5 lg:h-auto lg:w-0.5 ${current ? "opacity-100" : "opacity-0"}`}
                />
                <Icon name={item.icon} className={`hidden size-4 lg:block ${current ? "text-ok" : ""}`} />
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
