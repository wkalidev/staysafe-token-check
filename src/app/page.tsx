import Image from "next/image";
import { Suspense } from "react";
import { Checker, CheckerFallback, WhatWeCheck } from "./_components/checker";
import { GLASS, PILL_TONE } from "./_components/hub-bits";
import { Icon } from "./_components/icons";
import { LiveFeed } from "./_components/live-feed";
import { SiteNav } from "./_components/site-nav";
import { TipBanner } from "./_components/tip-banner";
import { TodayPanel } from "./_components/today-panel";
import { BrandLogo } from "./_components/brand-logo";
import { ThemeToggle } from "./_components/theme-toggle";
import {
  AUTHOR_SITE_URL,
  COINGECKO_API_URL,
  DISCLAIMER,
  HERO,
  REPO_URL,
  TELEGRAM_ALERTS_URL,
  TELEGRAM_BOT_URL,
} from "@/lib/ui/content";
import { verdictCopy } from "@/lib/ui/format";
import { VERDICT_PILL } from "@/lib/ui/hub";

// Official dark-background logo files, used unmodified; width follows each file's aspect ratio.
// Solana's wordmark fills its box edge to edge, so it renders smaller (16px) to match CoinGecko's weight at 20px.
const BUILT_WITH = [
  { label: "CoinGecko API", href: COINGECKO_API_URL, src: "/brand/coingecko.svg", ratio: 1000 / 219, height: 20 },
  { label: "Solana", href: "https://solana.com", src: "/brand/solana.svg", ratio: 646 / 96, height: 16 },
] as const;

// icon: official file in public/brand/, decorative (the link text is the accessible name).
// onDark: the file is white (made for dark backgrounds), so light theme puts it on a dark chip instead of recolouring it.
const FOOTER_LINKS: { label: string; href: string; icon?: string; onDark?: boolean }[] = [
  { label: "Data by CoinGecko API", href: COINGECKO_API_URL },
  { label: "Daily scam alerts", href: TELEGRAM_ALERTS_URL, icon: "/brand/telegram.svg" },
  { label: "Telegram bot", href: TELEGRAM_BOT_URL, icon: "/brand/telegram.svg" },
  { label: "GitHub", href: REPO_URL, icon: "/brand/github.svg", onDark: true },
  { label: "wkalidev.com", href: AUTHOR_SITE_URL },
];

export default async function Home({ searchParams }: PageProps<"/">) {
  // Only whether a mint is present, to size the loading placeholder; the checker itself validates the value.
  const pendingCheck = Boolean((await searchParams).mint);
  const hero = (
    <div className="flex flex-col gap-2">
      <p className="font-mono text-xs font-medium tracking-[0.2em] text-ok">{HERO.eyebrow}</p>
      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{HERO.title}</h1>
      <p className="max-w-prose text-base text-muted">{HERO.subline}</p>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col">
      <div className="hub-bg" aria-hidden="true" />
      <div className="mx-auto grid w-full max-w-[1400px] flex-1 grid-cols-[minmax(0,1fr)] gap-6 px-4 pt-4 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)_300px] lg:gap-8 lg:pt-0">
        {/* Left: brand and navigation. A sticky sidebar on wide screens; a header with a chip row on small ones. */}
        <header className="flex flex-col gap-3 *:shrink-0 lg:sticky lg:top-0 lg:h-dvh lg:gap-6 lg:overflow-y-auto lg:py-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BrandLogo />
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-semibold">Stay Safe</span>
                <span className="text-xs text-muted">Token Check · Solana</span>
              </div>
            </div>
            <div className="lg:hidden">
              <ThemeToggle />
            </div>
          </div>
          <SiteNav />
          <div className="mt-auto hidden flex-col gap-3 lg:flex">
            <ThemeToggle />
            <p className="text-xs text-muted">Read only. No wallet connection, ever.</p>
          </div>
        </header>

        {/* Centre: tip, search, result, live feed, how it works. */}
        <main className="flex min-w-0 flex-col gap-8 lg:py-6">
          <TipBanner />
          {/* useSearchParams needs a Suspense boundary so the rest of the page can prerender. */}
          <Suspense fallback={<CheckerFallback hero={hero} pendingCheck={pendingCheck} />}>
            <Checker hero={hero} />
          </Suspense>
          <LiveFeed />
          <WhatWeCheck />
        </main>

        {/* Right: today's numbers, the riskiest new tokens, the channel, the legend. Stacks under the feed on small screens. */}
        <aside aria-label="Today and community" className="flex flex-col gap-4 *:shrink-0 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:py-6">
          <TodayPanel />
          <ChannelCard />
          <Legend />
        </aside>
      </div>

      <footer className="mx-auto w-full max-w-[1400px] px-4 sm:px-6">
        <div className="flex flex-col items-center gap-3 border-t border-border py-6 text-center text-muted">
          {/* Row 1: logos in their original colours, never filtered. Light theme puts them on a dark chip so the white wordmarks stay visible. */}
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <span className="font-mono text-xs font-normal uppercase tracking-wider text-muted">Built with</span>
            {BUILT_WITH.map((logo) => (
              <a
                key={logo.href}
                href={logo.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={logo.label}
                className="logo-chip inline-flex items-center rounded-md"
              >
                <Image
                  src={logo.src}
                  alt=""
                  width={Math.round(logo.ratio * logo.height)}
                  height={logo.height}
                  unoptimized
                  style={{ height: logo.height, width: "auto" }}
                />
              </a>
            ))}
          </div>

          {/* Row 2: links wrap whole; spacing alone separates them, so a wrapped line never starts with a dot. */}
          <nav aria-label="Footer" className="text-sm">
            <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2">
              {FOOTER_LINKS.map((link) => (
                <li key={link.href} className="flex items-center whitespace-nowrap">
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 transition-colors duration-150 hover:text-foreground"
                  >
                    {link.icon && (
                      <span aria-hidden="true" className={link.onDark ? "icon-chip inline-flex" : "inline-flex"}>
                        <Image src={link.icon} alt="" width={16} height={16} unoptimized className="size-4" />
                      </span>
                    )}
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* Row 3 */}
          <div className="flex flex-col items-center gap-1 text-xs">
            <p className="font-medium text-foreground">{DISCLAIMER}</p>
            <p className="whitespace-nowrap">Read only. No wallet connection, ever.</p>
            <p className="whitespace-nowrap">
              made by{" "}
              <a
                href={AUTHOR_SITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 transition-colors duration-150 hover:text-foreground hover:underline"
              >
                wkalidev
              </a>{" "}
              · stay safe, builders
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function ChannelCard() {
  return (
    <section aria-labelledby="channel-title" className="channel-card relative isolate flex flex-col gap-3 overflow-hidden rounded-xl border border-ok/30 p-4">
      <h2 id="channel-title" className="flex items-center gap-2 text-base font-semibold">
        <Icon name="megaphone" className="size-4 text-ok" />
        Join Stay Safe on Telegram
      </h2>
      <p className="text-sm text-muted">
        Every day at 12:00 UTC the scout checks the newest Solana pools and posts the worst offenders. No shilling, no calls.
      </p>
      <a
        href={TELEGRAM_ALERTS_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90"
      >
        <Icon name="send" className="size-4" />
        Join the channel
      </a>
      <a
        href={TELEGRAM_BOT_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-surface/70 px-4 py-2 text-sm transition-colors hover:border-ok hover:text-ok"
      >
        <Icon name="bot" className="size-4" />
        Check from Telegram: open the bot
      </a>
    </section>
  );
}

const LEGEND = [
  { verdict: "high_risk", text: "At least one critical signal." },
  { verdict: "caution", text: "Warning signals: look closer." },
  { verdict: "looks_ok", text: "None of our checks fired. Not a guarantee." },
  { verdict: "unknown", text: "Data missing, so no verdict." },
] as const;

function Legend() {
  return (
    <section aria-labelledby="legend-title" className={`${GLASS} flex flex-col gap-3 p-4`}>
      <h2 id="legend-title" className="text-base font-semibold">
        Verdict colours
      </h2>
      <ul className="flex flex-col gap-2">
        {LEGEND.map((row) => {
          const { tone, icon } = verdictCopy(row.verdict);
          return (
            <li key={row.verdict} className="flex items-start gap-2 text-xs">
              <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${PILL_TONE[tone]}`}>
                <Icon name={icon} className="size-3.5" />
                {VERDICT_PILL[row.verdict]}
              </span>
              <span className="pt-0.5 text-muted">{row.text}</span>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-border pt-3 text-xs font-medium">{DISCLAIMER}</p>
    </section>
  );
}
