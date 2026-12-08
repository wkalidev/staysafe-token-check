import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { THEME_SCRIPT } from "@/lib/ui/theme-script";
import "./globals.css";

// next/font self-hosts the files at build time: no request to Google from the browser.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });

const TITLE = "Stay Safe Token Check · wkalidev";
// Same text as the GitHub repository's About section.
const DESCRIPTION =
  "Read-only Solana token risk checker: mint/freeze authority, liquidity, pool age, holder concentration. Data by Coingecko API.";

// Icons, the Open Graph image and the Twitter image come from the file conventions in this folder
// (icon.svg, apple-icon.png, opengraph-image.tsx, twitter-image.tsx).
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { type: "website", title: TITLE, description: DESCRIPTION, siteName: "Stay Safe Token Check" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = {
  themeColor: "#0b0d0c",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="dark"
      // THEME_SCRIPT may switch data-theme before React hydrates <html>.
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        {/*
          Static first-party constant (see theme-script.ts), never data: applies a saved theme before paint.
          A plain <script> on purpose: next/script "beforeInteractive" queues inline code until the Next runtime
          loads, which is after first paint. In dev, React logs "Encountered a script tag..." for this; it is
          harmless, the script runs from the server HTML.
        */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
