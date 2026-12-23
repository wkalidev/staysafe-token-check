import { describe, expect, it } from "vitest";
import { EMOJI_LEGEND, SEVERITY_EMOJI, VERDICT_EMOJI } from "@/lib/telegram/legend";
import { HELP_TEXT, START_TEXT, escapeMarkdownV2 } from "@/lib/telegram/reply";

describe("emoji legend", () => {
  it("uses one emoji per verdict, the same for matching severities, and lists each in the legend", () => {
    expect(new Set(Object.values(VERDICT_EMOJI)).size).toBe(4);
    expect(SEVERITY_EMOJI.critical).toBe(VERDICT_EMOJI.high_risk);
    expect(SEVERITY_EMOJI.warn).toBe(VERDICT_EMOJI.caution);
    for (const emoji of Object.values(VERDICT_EMOJI)) expect(EMOJI_LEGEND).toContain(emoji);
  });

  it("is shown in /start and /help", () => {
    expect(START_TEXT).toContain(escapeMarkdownV2(EMOJI_LEGEND));
    expect(HELP_TEXT).toContain(escapeMarkdownV2(EMOJI_LEGEND));
  });
});
