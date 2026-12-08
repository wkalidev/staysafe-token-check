import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { THEME_SCRIPT } from "@/lib/ui/theme-script";
import "./globals.css";

// next/font self-hosts the files at build time: no request to Google from the browser.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Stay Safe Token Check",
  description: "Quick, read-only risk check for Solana tokens. Not financial advice.",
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
