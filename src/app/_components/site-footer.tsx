import Image from "next/image";
import Link from "next/link";
import { AUTHOR_SITE_URL, COINGECKO_API_URL, DISCLAIMER, REPO_URL, TELEGRAM_ALERTS_URL, TELEGRAM_BOT_URL, wrongResultUrl } from "@/lib/ui/content";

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
  { label: "Report a wrong result", href: wrongResultUrl() },
];

const LINK = "transition-colors duration-150 hover:text-foreground";

/** The footer of every page: credits, links, the disclaimer and who runs the site. */
export function SiteFooter() {
  return (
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
                  className={`inline-flex items-center gap-1.5 ${LINK}`}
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
            <li className="flex items-center">
              <Link href="/privacy" className={LINK}>
                Privacy
              </Link>
            </li>
          </ul>
        </nav>

        {/* Row 3 */}
        <div className="flex flex-col items-center gap-1 text-xs">
          <p className="font-medium text-foreground">{DISCLAIMER}</p>
          <p className="whitespace-nowrap">Read only. No wallet connection, ever.</p>
          <p className="whitespace-nowrap">
            Who runs this:{" "}
            <a
              href={AUTHOR_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`underline underline-offset-4 ${LINK}`}
            >
              wkalidev
            </a>{" "}
            · stay safe, builders
          </p>
        </div>
      </div>
    </footer>
  );
}
