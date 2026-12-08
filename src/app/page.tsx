import { Suspense } from "react";
import { Checker, CheckerFallback } from "./_components/checker";
import { ThemeToggle } from "./_components/theme-toggle";
import { HERO, TELEGRAM_ALERTS_URL } from "@/lib/ui/content";

const REPO_URL = "https://github.com/wkalidev/staysafe-token-check";
const COINGECKO_API_URL = "https://www.coingecko.com/en/api";

export default function Home() {
  const hero = (
    <div className="flex flex-col gap-2">
      <p className="font-mono text-xs font-medium tracking-[0.2em] text-ok">{HERO.eyebrow}</p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{HERO.title}</h1>
      <p className="max-w-prose text-base text-muted">{HERO.subline}</p>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col">
      {/* z-10 keeps the header above the hero photo, which reaches up behind it. */}
      <header className="relative z-10 mx-auto flex h-(--header-h) w-full max-w-2xl items-center justify-between px-4 sm:px-6">
        <span className="font-mono text-lg font-bold text-ok">{"{wk}"}</span>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 flex-col">
        {/* useSearchParams needs a Suspense boundary so the rest of the page can prerender. */}
        <Suspense fallback={<CheckerFallback hero={hero} />}>
          <Checker hero={hero} />
        </Suspense>
      </main>

      <footer className="mx-auto w-full max-w-2xl px-4 sm:px-6">
        <div className="flex flex-col gap-3 border-t border-border py-6 text-sm text-muted md:flex-row md:items-center md:justify-between md:gap-8">
          <span>Read only. No wallet connection, ever.</span>
          {/* Wraps onto a second line on narrow screens instead of squeezing. */}
          <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-2">
            <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
              Data by Coingecko API
            </a>
            <a href={TELEGRAM_ALERTS_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
              Get scam alerts on Telegram
            </a>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
              GitHub
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
