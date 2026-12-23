// Telegram reply text, as MarkdownV2. Every dynamic value is escaped here; nothing else may build replies.
// Token names come from CoinGecko and are attacker-controlled: they are cleaned and shown only inside an
// inline code span, where Telegram applies no formatting and does not auto-link URLs or @mentions.
import type { Explanation } from "@/lib/explain/ai";
import { EMOJI_LEGEND, SEVERITY_EMOJI, VERDICT_EMOJI } from "./legend";
import type { TokenCheck } from "@/lib/score/check";
import { VERDICT_TEXT } from "@/lib/score/types";
import {
  HONESTY_NOTE,
  formatAge,
  formatPercent,
  formatUsd,
  holderShareSuffix,
  liquidityTerm,
  poolAgeTerm,
  sourceDownMessages,
} from "@/lib/ui/format";

import { parseMintAddress } from "@/lib/address";
import { prioritizeReasons } from "@/lib/score/reason-order";
import { reportUrl } from "@/lib/site";
import { FAKE_POOLS_CASE, FAKE_POOLS_POST_URL } from "@/lib/ui/content";
import type { OfficialToken } from "./symbols";

export { SITE_URL, reportUrl } from "@/lib/site";
export const ATTRIBUTION_LINE = "Data by CoinGecko API";
/** Same honesty line as the website. */
export const HONESTY_LINE = HONESTY_NOTE;

const MAX_NAME_LENGTH = 40;

/** Escapes text for MarkdownV2 outside of code spans (Telegram Bot API, "Formatting options"). */
export function escapeMarkdownV2(text: string): string {
  return text.replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, (c) => `\\${c}`);
}

/** Escapes text for inside an inline code span: only ` and \ are special there. */
export function escapeCode(text: string): string {
  return text.replace(/[`\\]/g, (c) => `\\${c}`);
}

/**
 * Makes an untrusted name safe to show: drops control and bidirectional-override characters (which can
 * reverse or hide text), collapses whitespace and caps the length.
 */
export function cleanName(name: string): string {
  const cleaned = name
    .replace(/\s+/g, " ")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim();
  const chars = [...cleaned];
  return chars.length > MAX_NAME_LENGTH ? `${chars.slice(0, MAX_NAME_LENGTH - 1).join("")}…` : cleaned;
}



/**
 * The reply to a check: verdict, top 3 signals, key facts, report link, honesty line and attribution. `from`: the
 * user sent a symbol, so the report starts by saying which official mint was checked for it.
 */
export function formatCheckReply(check: TokenCheck, from?: OfficialToken): string {
  const { market, holders, errors } = check.data;
  const verdict = VERDICT_TEXT[check.verdict];
  const listed = market?.status === "listed" ? market : null;
  const lines: string[] = [];

  if (from) {
    lines.push(
      `${escapeMarkdownV2(`You sent ${from.symbol}, so I checked its official mint, ${from.label}:`)} \`${escapeCode(from.mint)}\``,
      "",
    );
  }
  lines.push(`${VERDICT_EMOJI[check.verdict]} *${escapeMarkdownV2(verdict.title)}*`);
  lines.push(escapeMarkdownV2(verdict.note), "");

  if (listed?.token) {
    const name = cleanName(`${listed.token.name} (${listed.token.symbol})`);
    if (name) lines.push(`Token: \`${escapeCode(name)}\``);
  }
  lines.push(`Mint: \`${escapeCode(check.mint)}\``, "");

  // No signals: no section. The verdict note above already says nothing fired.
  const top = prioritizeReasons(check.signals).slice(0, 3);
  if (top.length > 0) {
    lines.push("Top signals:");
    for (const s of top) lines.push(`${SEVERITY_EMOJI[s.severity]} ${escapeMarkdownV2(s.label)}`);
    if (check.signals.length > top.length) {
      lines.push(escapeMarkdownV2(`+${check.signals.length - top.length} more in the full report`));
    }
    lines.push("");
  }

  const holderTerm = holders?.source === "rpc" ? "Top 10 token accounts" : "Top 10 holders";
  const holderValue = holders ? formatPercent(holders.top10Share) + holderShareSuffix(holders) : formatPercent(null);
  const facts = [
    `${listed ? liquidityTerm(listed.liquidityScope) : "Liquidity"}: ${formatUsd(listed?.totalLiquidityUsd)}`,
    `${listed ? poolAgeTerm(listed.allPoolsSeen) : "Pool age"}: ${formatAge(listed?.oldestPoolAgeDays)}`,
    `${holderTerm}: ${holderValue}`,
  ];
  for (const f of facts) lines.push(escapeMarkdownV2(f));
  for (const m of sourceDownMessages(errors)) lines.push(escapeMarkdownV2(m));
  lines.push("");

  lines.push(escapeMarkdownV2(`Full report: ${reportUrl(check.mint)}`));
  lines.push(`_${escapeMarkdownV2(HONESTY_LINE)}_`);
  lines.push(escapeMarkdownV2(ATTRIBUTION_LINE));
  return lines.join("\n");
}

/** The same before and after as on the home page, for /start and /help. The post's URL has nothing to escape in a link. */
export const FAKE_POOLS_LINE =
  escapeMarkdownV2(
    `Why we remove fake pools: USDC showed ${FAKE_POOLS_CASE.before} of liquidity, the real figure was ${FAKE_POOLS_CASE.after}. `,
  ) + `[Read how](${FAKE_POOLS_POST_URL})`;

export const START_TEXT = [
  "*Stay Safe Token Check*",
  escapeMarkdownV2(
    "Send me a Solana token mint address and I check what the dev can still do (mint, freeze, Token-2022 extensions), how deep the liquidity is, how old the pools are and how concentrated the holders are.",
  ),
  "",
  FAKE_POOLS_LINE,
  "",
  escapeMarkdownV2("Read-only: I never ask for a wallet, a signature or a key."),
  escapeMarkdownV2(EMOJI_LEGEND),
  `_${escapeMarkdownV2(HONESTY_LINE)}_`,
  escapeMarkdownV2(ATTRIBUTION_LINE),
].join("\n");

export const HELP_TEXT = [
  FAKE_POOLS_LINE,
  "",
  "*How to use*",
  escapeMarkdownV2("/check <mint>: check a token by its mint address"),
  escapeMarkdownV2("Or paste a mint address on its own."),
  escapeMarkdownV2("USDC, USDT, SOL and wSOL also work by name: I check their official mint."),
  escapeMarkdownV2("Ask a question right after a check, or reply to an older one to ask about it."),
  escapeMarkdownV2("/help: this message"),
  "",
  escapeMarkdownV2("Use the token's mint address, not a wallet or pool address."),
  escapeMarkdownV2(EMOJI_LEGEND),
  `_${escapeMarkdownV2(HONESTY_LINE)}_`,
  escapeMarkdownV2(ATTRIBUTION_LINE),
].join("\n");

export const CHECK_USAGE_TEXT = escapeMarkdownV2("Send /check followed by a mint address, e.g. /check So11111111111111111111111111111111111111112");
export const INVALID_MINT_TEXT = escapeMarkdownV2(
  "That is not a valid Solana mint address. Check that you copied the whole address.",
);
export const NOT_A_MINT_HINT_TEXT = escapeMarkdownV2("Send a token mint address, or /help to see what I can do.");
export const ERROR_TEXT = escapeMarkdownV2("Something went wrong on our side. Try again in a moment.");

export function rateLimitedText(retryAfterSeconds: number): string {
  return escapeMarkdownV2(
    `You are checking quickly. Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"} and try again.`,
  );
}

/** Shown under AI-written text, so it is never mistaken for the check itself. */
export const AI_NOTE = "Written by AI from the check above. It can be wrong: the report is the source.";

/**
 * The "What this means" message sent after each check report. It carries the "Mint:" line of the report,
 * so a reply to either message says which token the question is about, and the CoinGecko attribution,
 * since it explains a check built on CoinGecko data.
 */
export function formatExplanation(explanation: Explanation, mint: string): string {
  const lines = ["*What this means*", escapeMarkdownV2(explanation.text)];
  if (explanation.source === "ai") lines.push(`_${escapeMarkdownV2(AI_NOTE)}_`);
  lines.push(`Mint: \`${escapeCode(mint)}\``);
  lines.push(escapeMarkdownV2(ATTRIBUTION_LINE));
  return lines.join("\n");
}

/**
 * An answer to a question. `aboutCheck`: the answer is about a token's check (CoinGecko data), so it
 * carries the attribution. A plain glossary definition uses no CoinGecko data and does not.
 */
export function formatFollowUp(answer: Explanation, { aboutCheck }: { aboutCheck: boolean }): string {
  const lines = [escapeMarkdownV2(answer.text)];
  if (answer.source === "ai") lines.push(`_${escapeMarkdownV2(AI_NOTE)}_`);
  if (aboutCheck) lines.push(escapeMarkdownV2(ATTRIBUTION_LINE));
  return lines.join("\n");
}

export const FOLLOW_UP_NEEDS_MINT_TEXT = escapeMarkdownV2(
  "I can't tell which token you mean. Reply to a check report (or its \"What this means\" message), or send the mint address to check it.",
);

// A whole line "Mint: <address>", as Telegram returns our report and explanation in reply_to_message.text
// (plain text, formatting removed). Anchored to a line on purpose: a token name is shown on its own
// "Token: ..." line with whitespace collapsed, so it can never start a line of its own.
const MINT_LINE = /^Mint: ([1-9A-HJ-NP-Za-km-z]{32,44})$/gm;

/** The mint a replied-to message of ours is about, or null when it names none or more than one. */
export function mintFromRepliedText(text: string): string | null {
  const found = new Set([...text.matchAll(MINT_LINE)].map((m) => m[1] ?? ""));
  if (found.size !== 1) return null;
  return parseMintAddress([...found][0] ?? "");
}
