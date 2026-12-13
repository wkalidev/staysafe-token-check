import { describe, expect, it, vi } from "vitest";
import {
  BEAM_PASS_MIN_MS,
  HEADLINE_BEAM_ANGLE,
  VERDICT_GLOW,
  VERDICT_TONE_VAR,
  emitBeamPass,
  getHeroState,
  setHeroState,
  shouldPassHeadline,
  subscribeBeamPass,
  subscribeHero,
} from "@/lib/ui/hero-signal";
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

describe("VERDICT_TONE_VAR", () => {
  it("uses the stamp tone of each verdict, so the flash follows the theme", () => {
    expect(VERDICT_TONE_VAR).toEqual({
      high_risk: "var(--danger)",
      caution: "var(--warning)",
      looks_ok: "var(--ok)",
      unknown: "var(--neutral)",
    });
  });
});

describe("shouldPassHeadline", () => {
  it("fires when the beam faces the headline, at any turn of the beam", () => {
    expect(shouldPassHeadline(HEADLINE_BEAM_ANGLE, -Infinity, 0)).toBe(true);
    expect(shouldPassHeadline(HEADLINE_BEAM_ANGLE + 4 * Math.PI + 0.05, -Infinity, 0)).toBe(true);
  });
  it("stays quiet when the beam points elsewhere", () => {
    expect(shouldPassHeadline(0, -Infinity, 0)).toBe(false);
    expect(shouldPassHeadline(Math.PI / 2, -Infinity, 0)).toBe(false);
  });
  it("passes at most once every eight seconds", () => {
    expect(shouldPassHeadline(HEADLINE_BEAM_ANGLE, 1000, 1000 + BEAM_PASS_MIN_MS - 1)).toBe(false);
    expect(shouldPassHeadline(HEADLINE_BEAM_ANGLE, 1000, 1000 + BEAM_PASS_MIN_MS)).toBe(true);
  });
});

describe("beam pass signal", () => {
  it("reaches subscribers until they leave", () => {
    const listener = vi.fn();
    const leave = subscribeBeamPass(listener);
    emitBeamPass();
    leave();
    emitBeamPass();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
