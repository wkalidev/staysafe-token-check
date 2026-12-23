import { describe, expect, it } from "vitest";
import { NO_SIGNALS_EXPLANATION, SIGNAL_EXPLANATIONS } from "@/lib/explain/content";
import {
  holderBars,
  holderSourceNote,
  meterStep,
  ruleBasedSummary,
  shareLinks,
  shareText,
  signalCounts,
  whyItMatters,
} from "@/lib/ui/report";

const MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const sig = (id: string, severity: "critical" | "warn" | "info") => ({ id, severity, label: id, detail: `detail of ${id}` });

describe("signalCounts and meterStep", () => {
  it("counts by severity", () => {
    expect(signalCounts([sig("a", "critical"), sig("b", "warn"), sig("c", "warn"), sig("d", "info")])).toEqual({
      critical: 1,
      warn: 2,
      info: 1,
    });
  });

  it("places each verdict in its band, and gives no position without enough data", () => {
    const none = { critical: 0, warn: 0, info: 0 };
    expect(meterStep("looks_ok", none)).toBe(0);
    expect(meterStep("caution", { ...none, warn: 1 })).toBe(1);
    expect(meterStep("caution", { ...none, warn: 3 })).toBe(2);
    expect(meterStep("high_risk", { ...none, critical: 1 })).toBe(3);
    expect(meterStep("unknown", none)).toBeNull();
  });
});

describe("whyItMatters and ruleBasedSummary", () => {
  it("explains known signals with the rule-based text", () => {
    expect(whyItMatters(sig("mint_authority_active", "critical"), "x".repeat(43))).toBe(
      SIGNAL_EXPLANATIONS.mint_authority_active,
    );
  });

  it("falls back to the signal's own detail for an id the client does not know", () => {
    expect(whyItMatters(sig("something_new", "warn"), MINT)).toBe("detail of something_new");
    // Prototype keys are not signal ids.
    expect(whyItMatters(sig("toString", "warn"), MINT)).toBe("detail of toString");
  });

  it("summarizes the top three, most severe first, without repeats", () => {
    const text = ruleBasedSummary(
      [sig("low_liquidity", "warn"), sig("mint_authority_active", "critical"), sig("low_liquidity", "warn")],
      "x".repeat(43),
    );
    expect(text).toBe(`${SIGNAL_EXPLANATIONS.mint_authority_active} ${SIGNAL_EXPLANATIONS.low_liquidity}`);
    expect(ruleBasedSummary([], MINT)).toBe(NO_SIGNALS_EXPLANATION);
  });
});

describe("holderBars", () => {
  it("labels known holders, shortens the rest, sorts and adds 'Everyone else' to reach 100%", () => {
    const bars = holderBars([
      { address: "A".repeat(44), label: null, percentage: 10, infrastructure: false },
      { address: "B".repeat(44), label: "Raydium pool", percentage: 30, infrastructure: true },
    ]);
    expect(bars.map((b) => [b.label, b.percentage])).toEqual([
      ["Raydium pool", 30],
      ["AAAA…AAAA", 10],
      ["Everyone else", 60],
    ]);
  });

  it("clamps bad percentages and caps the count", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({
      address: `${i}`.padStart(44, "C"),
      label: null,
      percentage: i === 0 ? 250 : Number.NaN,
      infrastructure: false,
    }));
    const bars = holderBars(many);
    expect(bars).toHaveLength(10);
    expect(bars.every((b) => b.percentage >= 0 && b.percentage <= 100)).toBe(true);
    expect(holderBars([])).toEqual([]);
  });
});

describe("share links", () => {
  it("never include the token name, only the verdict, a short mint and the report link", () => {
    expect(shareText("caution", MINT)).toBe("🟡 Caution for Solana token EPjF…Dt1v. Checked with StaySafe Token Check:");
    expect(shareText("looks_ok", MINT)).toContain("(not a guarantee)");
    const links = shareLinks("high_risk", MINT);
    expect(links.url).toBe(`https://check.wkalidev.com/?mint=${MINT}`);
    expect(new URL(links.x).hostname).toBe("x.com");
    expect(new URL(links.x).searchParams.get("url")).toBe(links.url);
    expect(new URL(links.telegram).hostname).toBe("t.me");
    expect(new URL(links.telegram).searchParams.get("text")).toBe(shareText("high_risk", MINT));
  });
});

describe("holderSourceNote", () => {
  const pool = { infrastructure: true };
  const person = { infrastructure: false };

  it("credits CoinGecko for its holder list, and the RPC only for the owner check it did", () => {
    expect(holderSourceNote({ source: "coingecko", ownersChecked: true, holders: [pool, person] })).toBe(
      "Pools and programs (marked “pool”) hold tokens for trading, not for one person. Holder data by CoinGecko API. Pool and program owners checked on the Solana RPC.",
    );
    expect(holderSourceNote({ source: "coingecko", ownersChecked: false, holders: [person] })).toBe(
      "Holder data by CoinGecko API.",
    );
  });

  it("never credits CoinGecko for holders read from the Solana RPC", () => {
    const note = holderSourceNote({ source: "rpc", ownersChecked: false, holders: [person, person] });
    expect(note).toContain("read directly from the Solana RPC");
    expect(note).not.toContain("by CoinGecko");
    expect(note).not.toContain("“pool”");
  });
});

describe("watch report helpers", () => {
  it("dates the report in UTC", async () => {
    const { reportDate } = await import("@/lib/ui/report");
    expect(reportDate("2026-12-13T14:02:09.000Z")).toBe("Dec 13, 2026 · 14:02 UTC");
    expect(reportDate("2026-12-13T00:05:00.000Z")).toBe("Dec 13, 2026 · 00:05 UTC");
    expect(reportDate("not a date")).toBe("");
  });

  it("lists the most serious reasons first, info only when nothing serious fired", async () => {
    const { topReasons } = await import("@/lib/ui/report");
    const s = (severity: "critical" | "warn" | "info", label: string) => ({ severity, label });
    expect(topReasons([s("info", "i"), s("warn", "w1"), s("critical", "c"), s("warn", "w2"), s("warn", "w3")]).map((r) => r.label)).toEqual([
      "c",
      "w1",
      "w2",
    ]);
    expect(topReasons([s("info", "a"), s("info", "b")]).map((r) => r.label)).toEqual(["a", "b"]);
    expect(topReasons([])).toEqual([]);
  });
});
