import { describe, expect, it } from "vitest";
import { parseMintAddress } from "@/lib/address";
import { HERO, TELEGRAM_ALERTS_URL, WHAT_WE_CHECK, exampleMints, signalTag } from "@/lib/ui/content";

// Same spirit as the rule wording test: copy states what we look at, never that a token is fine.
const HYPE = /\b(safe(ty)?|secure|guarantee[sd]?|trust(ed|worthy)?|legit|scam[- ]?free|risk[- ]?free|100%|best|instantly)\b/i;

describe("hero copy", () => {
  it("matches the agreed text", () => {
    expect(HERO).toEqual({
      eyebrow: "STAY SAFE · SOLANA",
      title: "Stay Safe Token Check",
      subline: "Paste a mint. See what the dev can still do, and how thin the liquidity really is. Before you buy.",
    });
  });
});

describe("example mints", () => {
  it("are valid mint addresses", () => {
    for (const { mint } of exampleMints("BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi")) {
      expect(parseMintAddress(mint)).toBe(mint);
    }
  });
  it("hide the memecoin chip until a mint is set", () => {
    expect(exampleMints(null).map((e) => e.label)).toEqual(["Wrapped SOL", "USDC"]);
    expect(exampleMints("BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi").map((e) => e.label)).toEqual([
      "Wrapped SOL",
      "USDC",
      "Recent memecoin",
    ]);
  });
});

describe("what we check", () => {
  it("lists the six checks in order", () => {
    expect(WHAT_WE_CHECK.map((c) => c.title)).toEqual([
      "Mint authority",
      "Freeze authority",
      "Token-2022 extensions",
      "Liquidity",
      "Pool age",
      "Holder concentration",
    ]);
  });
  it("gives each card its own icon", () => {
    expect(WHAT_WE_CHECK.map((c) => c.icon)).toEqual(["key", "snowflake", "puzzle", "droplet", "clock", "people"]);
  });
  it("keeps each line short and free of hype", () => {
    for (const { line } of WHAT_WE_CHECK) {
      expect(line.length).toBeLessThanOrEqual(80);
      expect(line).not.toMatch(HYPE);
    }
  });
});

describe("signalTag", () => {
  it("maps severities to scan tags", () => {
    expect([signalTag("critical"), signalTag("warn"), signalTag("info")]).toEqual(["CRITICAL", "WARN", "INFO"]);
  });
});

describe("links", () => {
  it("points the Telegram alerts link at the channel", () => {
    expect(TELEGRAM_ALERTS_URL).toBe("https://t.me/wkalidev_alerts");
  });
});
