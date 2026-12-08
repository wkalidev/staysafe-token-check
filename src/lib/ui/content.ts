// Static page copy and examples. Plain facts only: never promise safety (see tests/ui/content.test.ts).
import type { Severity } from "@/lib/score/types";

export const HERO = {
  eyebrow: "STAY SAFE · SOLANA",
  title: "Stay Safe Token Check",
  subline: "Paste a mint. See what the dev can still do, and how thin the liquidity really is. Before you buy.",
} as const;

/** Animated placeholder phrases for the mint input (decorative; the label carries the meaning). */
export const PLACEHOLDER_PHRASES = ["Paste a mint address…", "e.g. So1111…1112", "Check before you ape in"] as const;

/** Decorative lines shown while a check runs. Not progress: they do not track the real request. */
export const LOADING_LINES = ["> fetching pools…", "> reading mint account…", "> scoring…"] as const;

export const TELEGRAM_ALERTS_URL = "https://t.me/wkalidev_alerts";

/**
 * A recent memecoin mint for the "Try one" chips. Set this to a mint address to show the chip;
 * left null, the chip is hidden.
 */
export const RECENT_MEMECOIN_MINT: string | null = null;

export type Example = { label: string; mint: string };

export function exampleMints(memecoin: string | null = RECENT_MEMECOIN_MINT): Example[] {
  const examples: Example[] = [
    { label: "Wrapped SOL", mint: "So11111111111111111111111111111111111111112" },
    { label: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
  ];
  if (memecoin) examples.push({ label: "Recent memecoin", mint: memecoin });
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
