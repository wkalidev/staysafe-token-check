// Static page copy and examples. Plain facts only: never promise safety (see tests/ui/content.test.ts).
import type { Severity } from "@/lib/score/types";
import type { TermId } from "./terms";

export const HERO = {
  kicker: "Stay Safe · a token check for Solana",
  title: "Spot the trap before it springs.",
  /** The headline as set on a desktop: two deliberate lines, one emphasized word. */
  titleLines: ["Spot the trap", "before it springs."],
  titleMark: "trap",
  subline: "Paste a Solana mint. We read the chain and tell you who can still print it, freeze it or dump it on you.",
} as const;

/** The generic share image (opengraph-image.tsx): its size and alt text. */
export const SOCIAL_CARD_SIZE = { width: 1200, height: 630 };
export const SOCIAL_CARD_ALT = `${HERO.title} A read-only risk check for Solana tokens.`;

/** Animated placeholder phrases for the mint input (decorative; the label carries the meaning). */
/**
 * The input's animated placeholder. Each set must fit its field without being cut: PLACEHOLDER_MAX_CHARS for
 * widths from 640px, PLACEHOLDER_SHORT_MAX_CHARS below (a 360px phone). tests/ui/content.test.ts checks both.
 */
export const PLACEHOLDER_PHRASES = ["Paste a mint address…", "e.g. So1111…1112", "Look before you ape in"] as const;
export const PLACEHOLDER_PHRASES_SHORT = ["Paste a mint…", "So1111…1112", "Look first"] as const;
export const PLACEHOLDER_MAX_CHARS = 24;
export const PLACEHOLDER_SHORT_MAX_CHARS = 14;

/** Decorative lines shown while a check runs. Not progress: they do not track the real request. */
export const LOADING_LINES = ["> sweeping the pools…", "> reading the mint account…", "> weighing the holders…"] as const;

export const TELEGRAM_ALERTS_URL = "https://t.me/wkalidev_alerts";
export const TELEGRAM_BOT_URL = "https://t.me/wkalidev_tokencheck_bot";
export const REPO_URL = "https://github.com/wkalidev/staysafe-token-check";
/** The README heading that explains the rules (tests/ui/content.test.ts checks it exists). */
export const VERDICT_RULES_URL = `${REPO_URL}#how-verdicts-work`;
export const AUTHOR_SITE_URL = "https://wkalidev.com";
export const CONTACT_EMAIL = "hello@wkalidev.com";
export const COINGECKO_API_URL = "https://www.coingecko.com/en/api";

/** Measured on this site while building it (README, "What we found while testing"). Fixed figures, not live ones. */
export const FAKE_POOLS_CASE = { before: "$56.88B", after: "$297.7M" } as const;
export const FAKE_POOLS_POST_URL =
  "https://dev.to/wkalidev/usdc-showed-5688b-of-liquidity-19-of-its-top-20-pools-were-fake-1dnc";

/** A new GitHub issue for a result that looks wrong, with the mint filled in when there is one. */
export function wrongResultUrl(mint?: string): string {
  const params = new URLSearchParams({
    title: "Wrong result",
    body: `Mint: ${mint ?? ""}\nWhat the page says:\nWhat it should say, and why:\n`,
  });
  return `${REPO_URL}/issues/new?${params}`;
}

/** Shown in the footer, the scout brief and the bot. */
export const DISCLAIMER = "Automated checks, not an audit and not financial advice.";

export type Example = { label: string; mint: string };

/** Label of the chip that checks a token from a fresh pool (picked server-side; its name is never shown). */
export const FRESH_POOL_LABEL = "Fresh pool";

export function exampleMints(): Example[] {
  const examples: Example[] = [
    { label: "Wrapped SOL", mint: "So11111111111111111111111111111111111111112" },
    { label: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
  ];
  return examples;
}

export type CheckIcon = "key" | "snowflake" | "puzzle" | "droplet" | "clock" | "people";

export const WHAT_WE_CHECK: { title: string; term: TermId; line: string; icon: CheckIcon }[] = [
  { title: "Mint authority", term: "mint_authority", line: "Can someone still print more? Then your share can shrink overnight.", icon: "key" },
  { title: "Freeze authority", term: "freeze_authority", line: "Can someone freeze your balance? Then you cannot sell.", icon: "snowflake" },
  {
    title: "Token-2022 extensions",
    term: "token_2022",
    line: "Hidden hands: delegates and hooks that can move or block your tokens.",
    icon: "puzzle",
  },
  { title: "Liquidity", term: "liquidity", line: "How much money sits in the pools, and how hard one sale hits the price.", icon: "droplet" },
  { title: "Pool age", term: "pool", line: "Minutes old or years old. A pool with no history has no track record.", icon: "clock" },
  { title: "Holder concentration", term: "holder_concentration", line: "How much the top 10 wallets hold. A few big hands set the price.", icon: "people" },
];

const SIGNAL_TAG: Record<Severity, string> = { critical: "CRITICAL", warn: "WARN", info: "INFO" };

/** Mono tag text for a signal line, shown as [CRITICAL] / [WARN] / [INFO]. */
export function signalTag(severity: Severity): string {
  return SIGNAL_TAG[severity];
}
