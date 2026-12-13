// The daily new-pool scout brief: which of today's new tokens were flagged and why, which passed, as one
// MarkdownV2 message. Every figure in it comes from a check (signal labels are written by our rules from
// the data), never from the model. Token names are attacker-controlled: cleaned and shown only inside an
// inline code span, as in the bot's reports.
import type { Explanation } from "@/lib/explain/ai";
import { EMOJI_LEGEND, VERDICT_EMOJI } from "@/lib/telegram/legend";
import { flaggedShare, type ScoutFacts } from "@/lib/explain/scout";
import type { TokenCheck } from "@/lib/score/check";
import type { Signal, SignalId } from "@/lib/score/types";
import { reportUrl } from "@/lib/site";
import { ATTRIBUTION_LINE, cleanName, escapeCode, escapeMarkdownV2 } from "@/lib/telegram/reply";
import { prioritizeReasons } from "@/lib/score/reason-order";
import { truncateAddress } from "@/lib/ui/format";

/** At most this many flagged tokens and passed tokens are listed. */
export const BRIEF_LIMITS = { flagged: 5, passed: 3, reasonsPerToken: 2 } as const;
type BriefLimits = { flagged: number; passed: number; reasonsPerToken: number };

/** Telegram's limit for one message, in UTF-16 code units after entity parsing; kept with a margin. */
export const TELEGRAM_MAX_CHARS = 4096;
const BRIEF_MAX_CHARS = 4000;

/** Stand-in for the summary when even the smallest brief does not fit with it. */
const SHORT_SUMMARY = "Today's new Solana tokens, checked. Details for each are in the full check.";

/** Shown under an AI summary, so it is never mistaken for the checks. */
export const SCOUT_AI_NOTE = "Summary written by AI from the checks below. It can be wrong: each check is the source.";

export const BRIEF_FOOTER = "Automated checks, not an audit and not financial advice.";

/** Plain-text title of the brief for a UTC day; also how a retry recognizes today's post. */
export function briefMarker(day: string): string {
  return `New-pool scout · ${day}`;
}

/** UTC date of `now` as YYYY-MM-DD. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

// Our own short phrases for the summary's facts. Only warning and critical findings count.
const FINDING_PHRASE: Partial<Record<SignalId, string>> = {
  mint_authority_active: "creators who can still mint",
  freeze_authority_active: "freeze powers left on",
  permanent_delegate: "permanent delegates",
  transfer_hook: "transfer hooks",
  transfer_fee: "transfer fees",
  transfer_fee_authority: "changeable transfer fees",
  default_frozen: "accounts that start frozen",
  non_transferable: "tokens that cannot be transferred",
  pausable: "pausable transfers",
  confidential_transfers: "hidden balances",
  ui_amount_authority: "changeable displayed balances",
  unknown_extension: "unchecked Token-2022 extensions",
  low_liquidity: "low liquidity",
  high_volume_to_liquidity: "trading far above liquidity",
  holder_concentration: "concentrated holders",
  holders_unchecked: "holders that could not be checked",
  copycat_name: "names copied from well-known assets",
  impersonation: "names borrowed from famous people or brands",
};

// Every candidate comes from a pool created in the last 24 hours, as the brief says: "the oldest pool is under
// a day old" would take a reason slot on nearly every token and tell the reader nothing.
const IMPLIED_BY_THE_SCOUT = new Set<SignalId>(["new_pool"]);

const isFlagged = (c: TokenCheck) => c.verdict === "high_risk" || c.verdict === "caution";
const reasons = (c: TokenCheck): Signal[] =>
  prioritizeReasons(c.signals).filter((s) => s.severity !== "info" && !IMPLIED_BY_THE_SCOUT.has(s.id));
const liquidity = (c: TokenCheck) => (c.data.market?.status === "listed" ? c.data.market.totalLiquidityUsd : 0);
const count = (c: TokenCheck, severity: Signal["severity"]) => c.signals.filter((s) => s.severity === severity).length;

/** Flagged tokens, worst first: high risk before caution, then more critical, then more warning signals, then thinner liquidity. */
export function rankFlagged(checks: readonly TokenCheck[]): TokenCheck[] {
  return checks
    .filter(isFlagged)
    .sort(
      (a, b) =>
        (a.verdict === "high_risk" ? 0 : 1) - (b.verdict === "high_risk" ? 0 : 1) ||
        count(b, "critical") - count(a, "critical") ||
        count(b, "warn") - count(a, "warn") ||
        liquidity(a) - liquidity(b),
    );
}

/** Tokens where nothing fired, deepest liquidity first. */
export function rankPassed(checks: readonly TokenCheck[]): TokenCheck[] {
  return checks.filter((c) => c.verdict === "looks_ok").sort((a, b) => liquidity(b) - liquidity(a));
}

/** The summary's facts: share flagged and the most common findings, each with its share of the checked tokens in words. */
export function scoutFacts(checks: readonly TokenCheck[]): ScoutFacts {
  const flagged = checks.filter(isFlagged);
  const passed = checks.filter((c) => c.verdict === "looks_ok");
  const tally = new Map<SignalId, number>();
  for (const c of flagged) {
    for (const id of new Set(reasons(c).map((s) => s.id))) tally.set(id, (tally.get(id) ?? 0) + 1);
  }
  const checked = flagged.length + passed.length;
  const findings = [...tally.entries()]
    .sort((a, b) => b[1] - a[1]) // stable: ties keep reason order (reasons() is sorted)
    .flatMap(([id, n]) => {
      const phrase = FINDING_PHRASE[id];
      return phrase ? [{ phrase, share: flaggedShare(n, checked) }] : [];
    });
  return { flagged: flaggedShare(flagged.length, checked), findings };
}

function tokenName(c: TokenCheck): string {
  const token = c.data.market?.status === "listed" ? c.data.market.token : null;
  return token ? cleanName(`${token.name} (${token.symbol})`) : "";
}

/** A MarkdownV2 inline link: inside (...) only ) and \ need escaping. */
function link(text: string, url: string): string {
  return `[${escapeMarkdownV2(text)}](${url.replace(/[)\\]/g, (ch) => `\\${ch}`)})`;
}

// The short mint tells apart tokens with the same name (copycats often launch several at once).
function tokenLine(c: TokenCheck, emoji: string): string {
  const name = tokenName(c);
  const short = `\`${truncateAddress(c.mint)}\``;
  return `${emoji} ${name ? `\`${escapeCode(name)}\` ${short}` : short} · ${link("full check", reportUrl(c.mint))}`;
}

export type BriefInput = {
  day: string;
  /** Candidates found, including the ones that could not be checked. */
  candidates: number;
  checks: readonly TokenCheck[];
  /** Candidates whose check failed outright. */
  failed: number;
  summary: Explanation;
};

/**
 * The brief, made smaller step by step until it fits one Telegram message: fewer passed tokens, fewer reasons,
 * fewer flagged tokens, then a short fixed summary. Never cut mid-text, which could break a MarkdownV2 escape.
 */
export function formatBrief(input: BriefInput): string {
  const steps: [BriefLimits, boolean][] = [
    [BRIEF_LIMITS, false],
    [{ ...BRIEF_LIMITS, passed: 1 }, false],
    [{ ...BRIEF_LIMITS, passed: 1, reasonsPerToken: 1 }, false],
    [{ flagged: 3, passed: 0, reasonsPerToken: 1 }, false],
    [{ flagged: 3, passed: 0, reasonsPerToken: 1 }, true],
    [{ flagged: 1, passed: 0, reasonsPerToken: 0 }, true],
  ];
  let text = "";
  for (const [limits, shortSummary] of steps) {
    text = render(input, limits, shortSummary);
    if (text.length <= BRIEF_MAX_CHARS) return text;
  }
  return text;
}

function render(
  { day, candidates, checks, failed, summary }: BriefInput,
  limits: BriefLimits,
  shortSummary: boolean,
): string {
  const flagged = rankFlagged(checks);
  const passed = rankPassed(checks);
  const unchecked = failed + checks.filter((c) => c.verdict === "unknown").length;
  const lines: string[] = [`*${escapeMarkdownV2(briefMarker(day))}*`];

  if (candidates === 0) {
    lines.push(escapeMarkdownV2("No Solana pool created in the last 24 hours had enough liquidity and volume to check today."));
  } else {
    lines.push(escapeMarkdownV2(shortSummary ? SHORT_SUMMARY : summary.text));
    if (summary.source === "ai" && !shortSummary) lines.push(`_${escapeMarkdownV2(SCOUT_AI_NOTE)}_`);
    lines.push(
      "",
      escapeMarkdownV2(
        `Checked ${candidates} new tokens from Solana pools created in the last 24 hours: ${flagged.length} flagged, ${passed.length} with no major red flags, ${unchecked} not fully checked.`,
      ),
    );
  }

  if (flagged.length > 0) {
    lines.push("", "*Flagged*");
    for (const c of flagged.slice(0, limits.flagged)) {
      lines.push(tokenLine(c, VERDICT_EMOJI[c.verdict]));
      for (const s of reasons(c).slice(0, limits.reasonsPerToken)) lines.push(escapeMarkdownV2(`   • ${s.label}`));
    }
    if (flagged.length > limits.flagged) {
      lines.push(escapeMarkdownV2(`+${flagged.length - limits.flagged} more flagged`));
    }
  }

  if (passed.length > 0 && limits.passed > 0) {
    lines.push("", `*${escapeMarkdownV2("No major red flags found (not a guarantee)")}*`);
    for (const c of passed.slice(0, limits.passed)) lines.push(tokenLine(c, VERDICT_EMOJI.looks_ok));
  }

  lines.push("", escapeMarkdownV2(EMOJI_LEGEND), `_${escapeMarkdownV2(BRIEF_FOOTER)}_`, escapeMarkdownV2(ATTRIBUTION_LINE));
  return lines.join("\n");
}
