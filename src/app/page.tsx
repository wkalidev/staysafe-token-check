import { Suspense } from "react";
import { Checker, CheckerFallback } from "./_components/checker";
import { ThemeToggle } from "./_components/theme-toggle";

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
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Stay Safe Token Check</h1>
          <p className="text-sm text-muted">
            Paste a Solana token mint to see on-chain and market risk signals.
          </p>
        </div>

        {/* useSearchParams needs a Suspense boundary so the rest of the page can prerender. */}
        <Suspense fallback={<CheckerFallback />}>
          <Checker />
        </Suspense>
      </main>

      <footer className="flex flex-col gap-2 border-t border-border py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
          Data by Coingecko API
        </a>
        <span>Read only. No wallet connection, ever.</span>
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
          GitHub
        </a>
      </footer>
    </div>
  );
}
