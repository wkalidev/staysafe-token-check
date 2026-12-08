import Image from "next/image";
import { Suspense } from "react";
import { Checker, CheckerFallback } from "./_components/checker";
import { ThemeToggle } from "./_components/theme-toggle";
import { HERO, TELEGRAM_ALERTS_URL } from "@/lib/ui/content";

const REPO_URL = "https://github.com/wkalidev/staysafe-token-check";
const COINGECKO_API_URL = "https://www.coingecko.com/en/api";

// Official dark-background logo files, used unmodified; width follows each file's aspect ratio.
// Solana's wordmark fills its box edge to edge, so it renders smaller (16px) to match Coingecko's weight at 20px.
const BUILT_WITH = [
  { label: "Coingecko API", href: COINGECKO_API_URL, src: "/brand/coingecko.svg", ratio: 1000 / 219, height: 20 },
  { label: "Solana", href: "https://solana.com", src: "/brand/solana.svg", ratio: 646 / 96, height: 16 },
] as const;

// icon: official file in public/brand/, decorative (the link text is the accessible name).
// onDark: the file is white (made for dark backgrounds), so light theme puts it on a dark chip instead of recolouring it.
const FOOTER_LINKS: { label: string; href: string; icon?: string; onDark?: boolean }[] = [
  { label: "Data by Coingecko API", href: COINGECKO_API_URL },
  { label: "Get scam alerts on Telegram", href: TELEGRAM_ALERTS_URL, icon: "/brand/telegram.svg" },
  { label: "GitHub", href: REPO_URL, icon: "/brand/github.svg", onDark: true },
];

const AUTHOR_URL = "https://github.com/wkalidev";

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

          {/* Row 2: one line from sm up, " · " between links. On mobile the dots drop and links wrap whole. */}
          <nav aria-label="Footer" className="text-sm">
            <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 sm:flex-nowrap sm:gap-x-0">
              {FOOTER_LINKS.map((link, i) => (
                <li key={link.href} className="flex items-center whitespace-nowrap">
                  {i > 0 && (
                    <span aria-hidden="true" className="hidden px-3 sm:inline">
                      ·
                    </span>
                  )}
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
            <p className="whitespace-nowrap">Read only. No wallet connection, ever.</p>
            <p className="whitespace-nowrap">
              made by{" "}
              <a
                href={AUTHOR_URL}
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
