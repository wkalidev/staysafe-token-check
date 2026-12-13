import { describe, expect, it, vi } from "vitest";
import { VERDICT_GLOW, getHeroState, setHeroState, subscribeHero } from "@/lib/ui/hero-signal";
import { REPORT_TONE } from "@/lib/ui/report-card";

describe("VERDICT_GLOW", () => {
  it("maps each verdict to its color: red, amber, green, gray", () => {
    expect(VERDICT_GLOW).toEqual({ high_risk: "#ff7a5c", caution: "#f2a93b", looks_ok: "#b8f400", unknown: "#a9a294" });
  });
  it("matches the stamp colors used on the share image", () => {
    expect(VERDICT_GLOW).toEqual(REPORT_TONE);
  });
});

describe("hero state", () => {
  it("notifies on change only, and stops after unsubscribe", () => {
    const listener = vi.fn();
    const off = subscribeHero(listener);
    setHeroState({ phase: "scanning" });
    setHeroState({ phase: "scanning" });
    expect(listener).toHaveBeenCalledTimes(1);
    setHeroState({ phase: "result", verdict: "caution" });
    setHeroState({ phase: "result", verdict: "caution" });
    setHeroState({ phase: "result", verdict: "high_risk" });
    expect(listener).toHaveBeenCalledTimes(3);
    expect(getHeroState()).toEqual({ phase: "result", verdict: "high_risk" });
    off();
    setHeroState({ phase: "idle" });
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
