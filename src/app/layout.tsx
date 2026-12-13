import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Barlow_Condensed, Inter, JetBrains_Mono } from "next/font/google";
import { SITE_URL } from "@/lib/site";
import { THEME_SCRIPT } from "@/lib/ui/theme-script";
import "./globals.css";

// next/font self-hosts the files at build time: no request to Google from the browser.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });
// Headlines only: a free condensed grotesk (SIL Open Font License), two static weights.
const display = Barlow_Condensed({ variable: "--font-display-condensed", subsets: ["latin"], weight: ["600", "700"] });

const TITLE = "Stay Safe Token Check · wkalidev";
// Same text as the GitHub repository's About section.
const DESCRIPTION =
  "Read-only Solana token risk checker: mint/freeze authority, liquidity, pool age, holder concentration. Data by CoinGecko API.";

// Icons, the Open Graph image and the Twitter image come from the file conventions in this folder
// (icon.svg, apple-icon.png, opengraph-image.tsx, twitter-image.tsx). metadataBase makes their URLs, the
// Open Graph URL and the canonical link absolute on the custom domain, whichever domain served the page.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", title: TITLE, description: DESCRIPTION, siteName: "Stay Safe Token Check" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = {
  themeColor: "#12110e",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Set by src/proxy.ts for this request; the CSP only lets scripts carrying it run.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      data-theme="dark"
      // THEME_SCRIPT may switch data-theme before React hydrates <html>.
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} ${display.variable} h-full antialiased`}
    >
      <head>
        {/*
          Static first-party constant (see theme-script.ts), never data: applies a saved theme before paint.
          A plain <script> on purpose: next/script "beforeInteractive" queues inline code until the Next runtime
          loads, which is after first paint. In dev, React logs "Encountered a script tag..." for this; it is
          harmless, the script runs from the server HTML.
        */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
