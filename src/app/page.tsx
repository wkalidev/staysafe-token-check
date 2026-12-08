import { Suspense } from "react";
import { Checker, CheckerFallback } from "./_components/checker";
import { ThemeToggle } from "./_components/theme-toggle";
import { HERO, TELEGRAM_ALERTS_URL } from "@/lib/ui/content";

const REPO_URL = "https://github.com/wkalidev/staysafe-token-check";
const COINGECKO_API_URL = "https://www.coingecko.com/en/api";

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between py-5">
        <span className="font-mono text-lg font-bold text-ok">
          {"{wk}"}
        </span>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 flex-col gap-8 pb-12 pt-4">
        <div className="flex flex-col gap-2">
          <p className="font-mono text-xs font-medium tracking-[0.2em] text-ok">{HERO.eyebrow}</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{HERO.title}</h1>
          <p className="max-w-prose text-base text-muted">{HERO.subline}</p>
        </div>

        {/* useSearchParams needs a Suspense boundary so the rest of the page can prerender. */}
        <Suspense fallback={<CheckerFallback />}>
          <Checker />
        </Suspense>
      </main>

      <footer className="flex flex-col gap-2 border-t border-border py-6 text-sm text-muted sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
          Data by Coingecko API
        </a>
        <span>Read only. No wallet connection, ever.</span>
        <a href={TELEGRAM_ALERTS_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
          Get scam alerts on Telegram
        </a>
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
          GitHub
        </a>
      </footer>
    </div>
  );
}
