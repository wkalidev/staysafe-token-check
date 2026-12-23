import "server-only";
import { glossaryAnswer } from "@/lib/explain/content";

// Which token a question is about when it is not a Telegram reply: the one this chat just got a report on.

/** How long after a report a plain question is still taken to be about it. */
export const RECENT_REPORT_MS = 10 * 60_000;

const QUESTION_START = /^(why|what|how|is|can|should)\b/i;

/** Reads as a question. A single glossary word ("liquidity?") does not: it gets its definition. */
export function looksLikeQuestion(text: string): boolean {
  const t = text.trim();
  if (!/\s/.test(t) && glossaryAnswer(t)) return false;
  return t.endsWith("?") || QUESTION_START.test(t);
}

export type RecentReports = {
  remember(chatId: number, mint: string, now?: number): void;
  /** The mint of the chat's last report, or null when there is none or it is too old. */
  get(chatId: number, now?: number): string | null;
};

/**
 * The last reported mint per chat. In memory only and best effort, like the rate limiter: a cold start or
 * another server instance does not know it, and the question is then answered as before.
 */
export function createRecentReports(maxChats = 10_000): RecentReports {
  const last = new Map<number, { mint: string; at: number }>();
  return {
    remember(chatId, mint, now = Date.now()) {
      last.delete(chatId); // re-inserted at the end, so the map stays ordered oldest first
      for (const [id, report] of last) {
        if (last.size < maxChats && now - report.at <= RECENT_REPORT_MS) break;
        last.delete(id);
      }
      last.set(chatId, { mint, at: now });
    },
    get(chatId, now = Date.now()) {
      const report = last.get(chatId);
      return report && now - report.at <= RECENT_REPORT_MS ? report.mint : null;
    },
  };
}
