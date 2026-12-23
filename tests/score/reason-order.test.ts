import { describe, expect, it } from "vitest";
import { feedItemFromCheck, parseStoredFeed } from "@/lib/feed/item";
import { reportCard } from "@/lib/ui/report-card";
import type { TokenCheck } from "@/lib/score/check";
import {
  COPYCAT_LABEL,
  IMPERSONATION_LABEL,
  MIXED_SCRIPT_LABEL,
  isImpersonationReason,
  prioritizeReasons,
} from "@/lib/score/reason-order";
import type { Signal } from "@/lib/score/types";
import { formatBrief } from "@/lib/scout/brief";
import { formatCheckReply } from "@/lib/telegram/reply";
import { ruleBasedSummary, topReasons } from "@/lib/ui/report";
import { ruleBasedExplanation } from "@/lib/explain/content";
import { MINT, cleanMint, healthyMarket } from "./factories";

const sig = (id: Signal["id"], severity: Signal["severity"], label: string = id): Signal => ({ id, severity, label, detail: "d" });

// "Bill Gates": thin liquidity (critical) used to lead; the borrowed name must.
const LIQUIDITY = sig("low_liquidity", "critical", "Total liquidity is $1,281");
const HOLDERS = sig("holder_concentration", "critical", "Top 10 token accounts hold 88% of supply");
const MINTABLE = sig("mint_authority_active", "critical", "Mint authority is active");
const NEW_POOL = sig("new_pool", "warn", "Oldest pool was created less than a day ago");
const IMPERSONATION = sig("impersonation", "warn", IMPERSONATION_LABEL);
const INFO = sig("not_listed", "info", "Info line");
const SIGNALS = [LIQUIDITY, HOLDERS, NEW_POOL, MINTABLE, INFO, IMPERSONATION];

function check(signals: Signal[] = SIGNALS): TokenCheck {
  return {
    mint: MINT,
    verdict: "high_risk",
    signals,
    data: { market: healthyMarket({ token: { name: "Bill Gates", symbol: "GATES" } }), mint: cleanMint(), holders: null, errors: {} },
    checkedAt: "2026-12-13T10:00:00.000Z",
  };
}

describe("prioritizeReasons", () => {
  it("puts the impersonation reason first, then the rest by severity, stable within a severity", () => {
    expect(prioritizeReasons(SIGNALS).map((s) => s.label)).toEqual([
      IMPERSONATION_LABEL,
      LIQUIDITY.label,
      HOLDERS.label,
      MINTABLE.label,
      NEW_POOL.label,
      INFO.label,
    ]);
  });
  it("treats copycat names and mixed-alphabet names as impersonation too", () => {
    const copycat = sig("copycat_name", "warn", COPYCAT_LABEL);
    expect(prioritizeReasons([LIQUIDITY, copycat])[0]).toBe(copycat);
    expect(isImpersonationReason({ label: MIXED_SCRIPT_LABEL })).toBe(true);
  });
  it("recognizes stored reasons by label when they carry no id", () => {
    const stored = [{ severity: "critical" as const, label: LIQUIDITY.label }, { severity: "warn" as const, label: IMPERSONATION_LABEL }];
    expect(prioritizeReasons(stored)[0]!.label).toBe(IMPERSONATION_LABEL);
  });
  it("is plain severity order when nothing impersonates", () => {
    expect(prioritizeReasons([NEW_POOL, INFO, LIQUIDITY]).map((s) => s.id)).toEqual(["low_liquidity", "new_pool", "not_listed"]);
  });
  it("does not change the signals it is given", () => {
    const copy = [...SIGNALS];
    prioritizeReasons(SIGNALS);
    expect(SIGNALS).toEqual(copy);
  });
});

describe("impersonation leads every short list of reasons", () => {
  it("watch report top reasons and its rule-based summary", () => {
    expect(topReasons(SIGNALS)[0]).toBe(IMPERSONATION);
    expect(topReasons(SIGNALS).map((s) => s.severity)).toEqual(["warn", "critical", "critical"]);
  });
  it("logbook lines and the riskiest-tokens rail, even with three critical reasons", () => {
    const item = feedItemFromCheck(check(), "scout")!;
    expect(item.reasons[0]!.label).toBe(IMPERSONATION_LABEL);
    expect(item.reasons).toHaveLength(3);
  });
  it("records stored before this change are reordered when read", () => {
    const old = { ...feedItemFromCheck(check(), "scout")! };
    old.reasons = [
      { severity: "critical", label: LIQUIDITY.label },
      { severity: "critical", label: HOLDERS.label },
      { severity: "warn", label: IMPERSONATION_LABEL },
    ];
    const [read] = parseStoredFeed([old]);
    expect(read!.reasons.map((r) => r.label)).toEqual([IMPERSONATION_LABEL, LIQUIDITY.label, HOLDERS.label]);
  });
  it("the OG report image", () => {
    const [stored] = parseStoredFeed([feedItemFromCheck(check(), "scout")]);
    expect(reportCard(stored!).reasons[0]).toBe(IMPERSONATION_LABEL);
  });
  it("the bot's reply and the daily scout brief", () => {
    const reply = formatCheckReply(check());
    const firstSignal = reply.split("Top signals:\n")[1]!.split("\n")[0]!;
    // MarkdownV2 escapes the hyphen; drop the escapes before comparing.
    const plain = (line: string | undefined) => (line ?? "").replace(/\\/g, "");
    expect(plain(firstSignal)).toContain(IMPERSONATION_LABEL);
    const brief = formatBrief({ day: "2026-12-13", candidates: 1, checks: [check()], failed: 0, summary: { text: "x", source: "rules" } });
    const bullets = brief.split("\n").filter((l) => l.trimStart().startsWith("•"));
    expect(plain(bullets[0])).toContain(IMPERSONATION_LABEL);
  });
  it("the rule-based explanations start with the borrowed name", () => {
    expect(ruleBasedExplanation(check())).toBe(ruleBasedExplanation(check([IMPERSONATION, LIQUIDITY, HOLDERS])));
    expect(ruleBasedSummary(SIGNALS, MINT)).toBe(ruleBasedSummary([IMPERSONATION, LIQUIDITY, HOLDERS], MINT));
  });
});
