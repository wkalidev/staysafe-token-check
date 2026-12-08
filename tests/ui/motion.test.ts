import { describe, expect, it } from "vitest";
import { COUNT_UP_MS, countUpValue, typewriterStep, type TypewriterState } from "@/lib/ui/motion";

describe("countUpValue", () => {
  it("starts at 0", () => {
    expect(countUpValue(250_000, 0)).toBe(0);
  });

  it("rises monotonically and stays below the target mid-way", () => {
    const samples = [50, 150, 300, 450, 590].map((t) => countUpValue(1000, t));
    for (let i = 1; i < samples.length; i++) expect(samples[i]).toBeGreaterThan(samples[i - 1] ?? 0);
    expect(Math.max(...samples)).toBeLessThan(1000);
  });

  it.each([11_576_444_464.623299, 59.01, 0.004, 0, 1234.5])("ends exactly on %s", (target) => {
    expect(countUpValue(target, COUNT_UP_MS)).toBe(target);
    expect(countUpValue(target, COUNT_UP_MS + 1000)).toBe(target);
  });

  it("is instant when motion is reduced", () => {
    expect(countUpValue(59.01, 0, { reducedMotion: true })).toBe(59.01);
    expect(countUpValue(59.01, 10, { reducedMotion: true })).toBe(59.01);
  });

  it("is instant for a zero duration and passes non-finite targets through", () => {
    expect(countUpValue(42, 0, { durationMs: 0 })).toBe(42);
    expect(countUpValue(Number.NaN, 100)).toBeNaN();
  });
});

describe("typewriterStep", () => {
  const phrases = ["ab", "c"];
  const run = (start: TypewriterState, n: number) => {
    let s = start;
    const seen: string[] = [];
    for (let i = 0; i < n; i++) {
      s = typewriterStep(s, phrases).next;
      seen.push((phrases[s.phrase] ?? "").slice(0, s.chars));
    }
    return seen;
  };

  it("types, holds, erases and moves to the next phrase, then wraps", () => {
    expect(run({ phrase: 0, chars: 0, deleting: false }, 10)).toEqual(["a", "ab", "ab", "a", "", "", "c", "c", "", ""]);
    expect(typewriterStep({ phrase: 1, chars: 0, deleting: true }, phrases).next).toEqual({
      phrase: 0,
      chars: 0,
      deleting: false,
    });
  });

  it("holds a full phrase longer than it types a character", () => {
    const typing = typewriterStep({ phrase: 0, chars: 0, deleting: false }, phrases).delayMs;
    const hold = typewriterStep({ phrase: 0, chars: 2, deleting: false }, phrases).delayMs;
    expect(hold).toBeGreaterThan(typing * 10);
  });
});
