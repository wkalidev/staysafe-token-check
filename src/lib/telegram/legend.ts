// One emoji per verdict and per severity, shared by the bot, the daily brief and the share text, so a colour
// always means the same thing. Each emoji always sits next to words: colour is never the only cue.
import type { Severity, Verdict } from "@/lib/score/types";

export const VERDICT_EMOJI: Record<Verdict, string> = {
  high_risk: "🔴",
  caution: "🟡",
  looks_ok: "🟢",
  unknown: "⚪",
};

export const SEVERITY_EMOJI: Record<Severity, string> = { critical: "🔴", warn: "🟡", info: "ℹ️" };

/** Plain text; escape it for MarkdownV2 before sending. */
export const EMOJI_LEGEND = "🔴 high risk · 🟡 caution · 🟢 no major red flags · ⚪ not enough data";
