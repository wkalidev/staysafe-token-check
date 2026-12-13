// Static page copy and examples. Plain facts only: never promise safety (see tests/ui/content.test.ts).
import type { Severity } from "@/lib/score/types";

export const HERO = {
  eyebrow: "STAY SAFE TOKEN CHECK · SOLANA",
  title: "Check any Solana token before you buy",
  subline: "Paste a mint. See what the dev can still do, how thin the liquidity is and who holds the supply.",
} as const;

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
export const LOADING_LINES = ["> fetching pools…", "> reading mint account…", "> scoring…"] as const;

export const TELEGRAM_ALERTS_URL = "https://t.me/wkalidev_alerts";
export const TELEGRAM_BOT_URL = "https://t.me/wkalidev_tokencheck_bot";
export const REPO_URL = "https://github.com/wkalidev/staysafe-token-check";
export const AUTHOR_SITE_URL = "https://wkalidev.com";
export const COINGECKO_API_URL = "https://www.coingecko.com/en/api";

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

export const WHAT_WE_CHECK: { title: string; line: string; icon: CheckIcon }[] = [
  { title: "Mint authority", line: "Whether someone can still create new supply.", icon: "key" },
  { title: "Freeze authority", line: "Whether someone can freeze holders' tokens.", icon: "snowflake" },
  {
    title: "Token-2022 extensions",
    line: "Permanent delegates and transfer hooks that can move or block tokens.",
    icon: "puzzle",
  },
  { title: "Liquidity", line: "Total USD in the top pools, and how easily a sale moves the price.", icon: "droplet" },
  { title: "Pool age", line: "How long the oldest pool has existed.", icon: "clock" },
  { title: "Holder concentration", line: "How much of the supply the top 10 holders own.", icon: "people" },
];

const SIGNAL_TAG: Record<Severity, string> = { critical: "CRITICAL", warn: "WARN", info: "INFO" };

/** Mono tag text for a signal line, shown as [CRITICAL] / [WARN] / [INFO]. */
export function signalTag(severity: Severity): string {
  return SIGNAL_TAG[severity];
}
