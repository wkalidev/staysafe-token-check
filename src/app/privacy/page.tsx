import type { Metadata } from "next";
import Link from "next/link";
import { FEED_CAP } from "@/lib/feed/item";
import { SITE_NAME } from "@/lib/site";
import { CONTACT_EMAIL, SOCIAL_CARD_ALT, SOCIAL_CARD_SIZE } from "@/lib/ui/content";
import { SiteBrand } from "../_components/brand-logo";
import { SiteFooter } from "../_components/site-footer";
import { ThemeToggle } from "../_components/theme-toggle";

const TITLE = `Privacy · ${SITE_NAME}`;
const DESCRIPTION =
  "Read only, no wallet, no account. What Stay Safe Token Check logs, and what appears publicly in the logbook when you check a token.";

// Setting openGraph here replaces the layout's object and the file-based image with it, so the image is named again.
const IMAGE = { url: "/opengraph-image", ...SOCIAL_CARD_SIZE, alt: SOCIAL_CARD_ALT };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/privacy" },
  openGraph: { type: "website", url: "/privacy", title: TITLE, description: DESCRIPTION, siteName: SITE_NAME, images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

const LINK = "underline underline-offset-4 transition-colors hover:text-ok";

// Every statement here describes what the code does today (AUDIT.md, sections 4b and 5): change both together.
export default function Privacy() {
  return (
    <div className="flex flex-1 flex-col overflow-x-clip">
      <header className="mx-auto flex w-full max-w-[760px] items-center justify-between gap-3 px-4 pt-4 sm:px-6 lg:pt-8">
        <SiteBrand />
        <ThemeToggle />
      </header>
      <main className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-10 px-4 pt-12 sm:px-6">
        <div className="flex flex-col gap-4">
          <h1 className="display text-5xl sm:text-6xl">Privacy</h1>
          <p className="text-base text-muted sm:text-lg">
            This site only reads public data. There is no wallet connection, no signature, no account, no cookies, no ads
            and no analytics scripts.
          </p>
        </div>

        <Section id="public" title="Checked tokens are public">
          <p className="border-l-2 border-warning py-1 pl-4 font-medium text-foreground">
            When you check a token on this site, its mint address can appear publicly in the logbook on the home page,
            marked “Checked here”.
          </p>
          <p>
            The entry shows the token: mint address, name, verdict, top reasons, when it was checked and how many times.
            It never shows who checked it, and we do not store that either. Only tokens listed by CoinGecko are added.
            The logbook keeps the latest {FEED_CAP} tokens.
          </p>
          <p>A wallet address pasted by mistake is not a token, so it is never listed.</p>
        </Section>

        <Section id="logged" title="What is logged">
          <ul className="flex list-disc flex-col gap-2 pl-5">
            <li>
              Your IP address is used in server memory to limit how many checks one visitor can run. We never write it to
              our database.
            </li>
            <li>
              Our host, Vercel, keeps standard request logs, like any web host. They can include your IP address and the
              page address, which contains the mint you opened.
            </li>
            <li>
              Errors and timings go to Sentry so we can fix problems, without your IP address, cookies or the token you
              checked.
            </li>
            <li>Your theme and closed tips are remembered in your own browser, not by us.</li>
          </ul>
        </Section>

        <Section id="others" title="Who else sees a check">
          <p>
            Our server asks CoinGecko and a Solana RPC provider about the mint address. They get the address from us, with
            nothing about you.
          </p>
        </Section>

        <Section id="telegram" title="The Telegram bot">
          <p>
            The bot reads the messages you send it to answer them, and for ten minutes uses the last token you checked to
            understand your next question. Your question can be sent to an AI provider (Groq) to write the answer, without
            your name or Telegram ID. Tokens checked in the bot are not added to the logbook.
          </p>
        </Section>

        <Section id="contact" title="Contact">
          <p>
            Questions about any of this:{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className={LINK}>
              {CONTACT_EMAIL}
            </a>
            .
          </p>
          <p>
            <Link href="/" className={LINK}>
              Back to the token check
            </Link>
          </p>
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="rule flex flex-col gap-3 pt-5 text-base text-muted">
      <h2 id={`${id}-title`} className="display text-3xl text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}
