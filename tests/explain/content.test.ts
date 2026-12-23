import { describe, expect, it } from "vitest";
import {
  GLOSSARY,
  NO_SIGNALS_EXPLANATION,
  REGULATED_FREEZE_EXPLANATION,
  REGULATED_ISSUER_EXPLANATION,
  REGULATED_MINT_EXPLANATION,
  SIGNAL_EXPLANATIONS,
  explainSignal,
  ruleBasedExplanation,
  glossaryAnswer,
  ruleBasedFollowUp,
} from "@/lib/explain/content";
import type { TokenCheck } from "@/lib/score/check";
import type { Signal } from "@/lib/score/types";
import { MINT, cleanMint, healthyMarket } from "../score/factories";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const PROMISE = /\b(safe(ly|ty|r|st)?|secure|guarantee[sd]?|legit|risk[- ]?free)\b/i;
const ADVICE = /\b(should (buy|sell)|buy now|sell now|good (buy|investment)|price (will|target))\b/i;

function signal(id: Signal["id"], severity: Signal["severity"] = "warn"): Signal {
  return { id, severity, label: id, detail: "" };
}

function check(signals: Signal[], mint = MINT): TokenCheck {
  return {
    mint,
    verdict: "caution",
    signals,
    data: { market: healthyMarket(), mint: cleanMint({ mint }), holders: null, errors: {} },
    checkedAt: "2026-12-08T12:00:00.000Z",
  };
}

const allTexts = [
  ...Object.values(SIGNAL_EXPLANATIONS),
  REGULATED_ISSUER_EXPLANATION,
  NO_SIGNALS_EXPLANATION,
  ...GLOSSARY.map((g) => g.definition),
];

describe("rule-based wording", () => {
  it("never promises safety and never advises buying or selling", () => {
    for (const t of allTexts) {
      expect(t, t).not.toMatch(PROMISE);
      expect(t, t).not.toMatch(ADVICE);
    }
  });

  it("explanations state no numbers: the check reply shows the real figures", () => {
    for (const t of [
      ...Object.values(SIGNAL_EXPLANATIONS),
      REGULATED_ISSUER_EXPLANATION,
      REGULATED_MINT_EXPLANATION,
      REGULATED_FREEZE_EXPLANATION,
      NO_SIGNALS_EXPLANATION,
    ]) {
      expect(t, t).not.toMatch(/\d/);
    }
  });

  it("covers the signals named in the brief", () => {
    for (const id of [
      "mint_authority_active",
      "freeze_authority_active",
      "transfer_fee",
      "transfer_fee_authority",
      "permanent_delegate",
      "transfer_hook",
      "low_liquidity",
      "implausible_pools",
      "new_pool",
      "holder_concentration",
      "holders_unchecked",
    ] as const) {
      expect(SIGNAL_EXPLANATIONS[id].length).toBeGreaterThan(40);
    }
  });
});

describe("ruleBasedExplanation", () => {
  it("explains the top three signals, most severe first", () => {
    const text = ruleBasedExplanation(
      check([signal("new_pool"), signal("low_liquidity", "critical"), signal("holder_concentration"), signal("transfer_fee")]),
    );
    expect(text.startsWith(SIGNAL_EXPLANATIONS.low_liquidity)).toBe(true);
    expect(text).toContain(SIGNAL_EXPLANATIONS.new_pool);
    expect(text).toContain(SIGNAL_EXPLANATIONS.holder_concentration);
    expect(text).not.toContain(SIGNAL_EXPLANATIONS.transfer_fee);
  });

  it("uses the regulated issuer texts for an allowlisted stablecoin's info signals only, one per power", () => {
    expect(explainSignal(signal("mint_authority_active", "info"), USDC)).toBe(REGULATED_MINT_EXPLANATION);
    expect(explainSignal(signal("freeze_authority_active", "info"), USDC)).toBe(REGULATED_FREEZE_EXPLANATION);
    expect(explainSignal(signal("transfer_hook", "info"), USDC)).toBe(REGULATED_ISSUER_EXPLANATION);
    expect(explainSignal(signal("freeze_authority_active", "critical"), MINT)).toBe(SIGNAL_EXPLANATIONS.freeze_authority_active);
    expect(REGULATED_MINT_EXPLANATION).not.toBe(REGULATED_FREEZE_EXPLANATION);
    const text = ruleBasedExplanation(
      check([signal("mint_authority_active", "info"), signal("freeze_authority_active", "info")], USDC),
    );
    expect(text).toBe(`${REGULATED_MINT_EXPLANATION} ${REGULATED_FREEZE_EXPLANATION}`);
  });

  it("says plainly when nothing fired", () => {
    expect(ruleBasedExplanation(check([]))).toBe(NO_SIGNALS_EXPLANATION);
  });
});

describe("ruleBasedFollowUp", () => {
  it("answers from the glossary when the question names a term", () => {
    expect(ruleBasedFollowUp("what is a freeze authority?", check([]))).toContain("Freeze authority:");
    expect(ruleBasedFollowUp("Is this a RUG pull?", check([]))).toContain("Rug pull:");
  });

  it("answers a question about fake pools with the ignored-pool finding, not the definition of liquidity", () => {
    const c = check([signal("implausible_pools", "info")]);
    const answer = ruleBasedFollowUp("why are so many pools fake?", c);
    expect(answer).toContain(SIGNAL_EXPLANATIONS.implausible_pools);
    expect(answer).not.toContain("Liquidity: the money");
    expect(ruleBasedFollowUp("what is a pool?", c)).toContain("Liquidity:");
  });

  it("otherwise re-explains the check it replies to", () => {
    const c = check([signal("low_liquidity")]);
    expect(ruleBasedFollowUp("hmm?", c)).toBe(`${SIGNAL_EXPLANATIONS.low_liquidity} Open the full report for every detail.`);
  });

  it("treats regex characters in questions as text", () => {
    expect(() => ruleBasedFollowUp("(((", check([]))).not.toThrow();
  });

  it("glossary answers need no check, and return null when no term matches", () => {
    expect(glossaryAnswer("what does freeze mean?")).toContain("Freeze authority:");
    expect(glossaryAnswer("is liquidity low?")).toContain("Liquidity:");
    expect(glossaryAnswer("hello there")).toBeNull();
  });
});
