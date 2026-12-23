import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { parseCheckQuery } from "@/lib/api/check";
import { initialFeed } from "@/lib/api/initial-feed";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE } from "@/lib/site";
import { reportImageUrl } from "@/lib/ui/report-card";
import { Checker, CheckerFallback, WhatWeCheck } from "./_components/checker";
import { VerdictPill } from "./_components/hub-bits";
import { Icon } from "./_components/icons";
import { LiveFeed } from "./_components/live-feed";
import { HeroVisual } from "./_components/hero-visual";
import { Flashlight, HeadlineLight } from "./_components/hero-lights";
import { Scribble } from "./_components/scribble";
import { Radar } from "./_components/radar";
import { SearchCard } from "./_components/search-card";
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

// Official dark-background logo files, used unmodified; width follows each file's aspect ratio.
// Solana's wordmark fills its box edge to edge, so it renders smaller (16px) to match CoinGecko's weight at 20px.
const BUILT_WITH = [
  { label: "CoinGecko API", href: COINGECKO_API_URL, src: "/brand/coingecko.svg", ratio: 1000 / 219, height: 20 },
  { label: "Solana", href: "https://solana.com", src: "/brand/solana.svg", ratio: 646 / 96, height: 16 },
] as const;

const TELEGRAM_ICON = { src: "/brand/telegram.svg", alt: "Telegram logo" };

// icon: official file in public/brand/, with the brand it stands for as its alt text.
// onDark: the file is white (made for dark backgrounds), so light theme puts it on a dark chip instead of recoloring it.
const FOOTER_LINKS: { label: string; href: string; icon?: { src: string; alt: string }; onDark?: boolean }[] = [
  { label: "Data by CoinGecko API", href: COINGECKO_API_URL },
  { label: "Daily scam alerts", href: TELEGRAM_ALERTS_URL, icon: TELEGRAM_ICON },
  { label: "Telegram bot", href: TELEGRAM_BOT_URL, icon: TELEGRAM_ICON },
  { label: "GitHub", href: REPO_URL, icon: { src: "/brand/github.svg", alt: "GitHub logo" }, onDark: true },
  { label: "wkalidev.com", href: AUTHOR_SITE_URL },
];

/**
 * A report link (?mint=) shares its own watch report image; every other URL keeps the generic card from the
 * file conventions. Page metadata replaces the layout's openGraph and twitter objects, so both are restated whole.
 */
export async function generateMetadata({ searchParams }: PageProps<"/">): Promise<Metadata> {
  const mint = parseCheckQuery(toSearchParams(await searchParams));
  if (!mint) return {};
  const image = { url: reportImageUrl(mint), width: 1200, height: 630, alt: "Watch report for this Solana token" };
  return {
    openGraph: { type: "website", url: `/?mint=${mint}`, title: SITE_TITLE, description: SITE_DESCRIPTION, siteName: SITE_NAME, images: [image] },
    twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION, images: [image] },
  };
}

function toSearchParams(params: Record<string, string | string[] | undefined>): URLSearchParams {
  const out = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) out.append(key, v);
  }
  return out;
}

export default async function Home({ searchParams }: PageProps<"/">) {
  // Only whether a mint is present, to size the loading placeholder; the checker itself validates the value.
  const [params, feed] = await Promise.all([searchParams, initialFeed()]);
  const pendingCheck = Boolean(params.mint);
  const hero = (
    <div className="flex flex-col gap-4">
      {/* Two set lines on wider screens; on a phone the words reflow, balanced. Readable without JavaScript. */}
      <div className="hero-head">
        <HeadlineLight />
        <h1 className="display hero-title">
          <span className="hero-line">
            {HERO.titleLines[0].slice(0, -HERO.titleMark.length)}
            <Scribble trigger="load" className="text-ok">
              {HERO.titleMark}
            </Scribble>
          </span>{" "}
          <span className="hero-line">{HERO.titleLines[1]}</span>
        </h1>
      </div>
      <p className="max-w-[46ch] text-base text-muted sm:text-lg">{HERO.subline}</p>
    </div>
  );

  return (
    // overflow-x: clip keeps the lamp's glow from widening the page; it is not a scroll box, so sticky rails still work.
    <div className="flex flex-1 flex-col overflow-x-clip">
      <Flashlight />
      <div className="mx-auto grid w-full max-w-[1360px] flex-1 grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 px-4 pt-4 sm:px-6 lg:grid-cols-[190px_minmax(0,1fr)_270px] lg:pt-0 xl:gap-x-14">
        {/* Left rail: brand and navigation. Sticky on wide screens; a header with a row of links on small ones. */}
        <header className="rail flex flex-col gap-4 lg:min-h-dvh lg:gap-8 lg:py-8">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BrandLogo />
              {/* Two blocks on screen; the space keeps the words apart when they are read as one line. */}
              <p>
                <span className="display block text-2xl">Stay Safe</span>{" "}
                <span className="block text-xs text-muted">Token check · Solana</span>
              </p>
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

        {/* Center: tip, the hero and search, the result, the logbook, how it works, how to read a verdict. */}
        <main className="flex min-w-0 flex-col gap-12 lg:py-8">
          <TipBanner />
          {/* The headline and radar render here, outside the boundary, so they paint with the first HTML.
              useSearchParams needs a Suspense boundary so the rest of the page can prerender. */}
          <SearchCard
            hero={hero}
            radar={
              <HeroVisual>
                <Radar />
              </HeroVisual>
            }
          >
            <Suspense fallback={<CheckerFallback pendingCheck={pendingCheck} />}>
              <Checker />
            </Suspense>
          </SearchCard>
          <LiveFeed initial={feed && { items: feed.items, nextPage: feed.nextPage, total: feed.total, updatedAt: feed.updatedAt }} />
          <WhatWeCheck />
          <Legend />
        </main>

        {/* Right rail: today's numbers, the riskiest new tokens, the channel. Under the logbook on small screens. */}
        <aside aria-label="Today and community" className="rail flex flex-col gap-10 lg:py-8">
          <TodayPanel initial={feed && { stats: feed.stats, hallOfShame: feed.hallOfShame, updatedAt: feed.updatedAt }} />
          <ChannelCard />
        </aside>
      </div>

      <footer className="mx-auto w-full max-w-[1360px] px-4 sm:px-6">
        <div className="rule mt-16 flex flex-col items-center gap-3 py-8 text-center text-muted">
          {/* Row 1: logos in their original colors, never filtered. Light theme puts them on a dark chip so the white wordmarks stay visible. */}
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <span className="text-xs text-muted">Built with</span>
            {BUILT_WITH.map((logo) => (
              <a
                key={logo.href}
                href={logo.href}
                target="_blank"
                rel="noopener noreferrer"
                className="logo-chip inline-flex items-center rounded-md"
              >
                <Image
                  src={logo.src}
                  alt={logo.label}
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
                      <span className={link.onDark ? "icon-chip inline-flex" : "inline-flex"}>
                        <Image src={link.icon.src} alt={link.icon.alt} width={16} height={16} unoptimized className="size-4" />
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
    <section aria-labelledby="channel-title" className="rule flex flex-col gap-3 pt-5">
      <h2 id="channel-title" className="display text-3xl">
        The daily <Scribble>watch</Scribble>
      </h2>
      <p className="text-sm text-muted">
        Every day at 12:00 UTC the scout reads the newest Solana pools and posts the worst of them to Telegram. No
        shilling. No calls. Just the traps.
      </p>
      <a
        href={TELEGRAM_ALERTS_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1 inline-flex items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg transition-opacity hover:opacity-90"
      >
        <Icon name="send" className="size-4" />
        Join the channel
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      <a
        href={TELEGRAM_BOT_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 self-start text-sm underline decoration-border underline-offset-4 transition-colors hover:text-ok hover:decoration-ok"
      >
        <Icon name="bot" className="size-4" />
        Or check from Telegram with the bot
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </section>
  );
}

const LEGEND = [
  { verdict: "high_risk", text: "At least one critical signal. Walk away unless you know exactly why it is there." },
  { verdict: "caution", text: "Warning signals. Look closer before you put money in." },
  { verdict: "looks_ok", text: "None of our checks fired. Not a guarantee: rugs can still happen." },
  { verdict: "unknown", text: "Data missing, so no verdict. Try again in a minute." },
] as const;

/** How to read a verdict: an editorial list, the stamp on the left and what it means on the right. */
function Legend() {
  return (
    <section aria-labelledby="legend-title" className="flex flex-col gap-5">
      <h2 id="legend-title" className="display text-4xl sm:text-5xl">
        Reading the stamps
      </h2>
      <dl className="flex flex-col">
        {LEGEND.map((row) => (
          <div key={row.verdict} className="rule grid gap-2 py-4 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-6">
            <dt>
              <VerdictPill verdict={row.verdict} />
            </dt>
            <dd className="text-sm text-muted">{row.text}</dd>
          </div>
        ))}
      </dl>
      <p className="rule pt-4 text-sm font-medium">{DISCLAIMER}</p>
    </section>
  );
}
