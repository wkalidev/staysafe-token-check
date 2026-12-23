import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMintAddress } from "@/lib/address";
import {
  DISCLAIMER,
  FAKE_POOLS_CASE,
  FRESH_POOL_LABEL,
  HERO,
  TELEGRAM_ALERTS_URL,
  TELEGRAM_BOT_URL,
  VERDICT_RULES_URL,
  WHAT_WE_CHECK,
  exampleMints,
  signalTag,
  wrongResultUrl,
} from "@/lib/ui/content";
import { BRIEF_FOOTER } from "@/lib/scout/brief";

// Same spirit as the rule wording test: copy states what we look at, never that a token is fine.
const HYPE = /\b(safe(ty)?|secure|guarantee[sd]?|trust(ed|worthy)?|legit|scam[- ]?free|risk[- ]?free|100%|best|instantly)\b/i;

describe("hero copy", () => {
  it("matches the agreed text", () => {
    expect(HERO).toEqual({
      kicker: "Stay Safe · a token check for Solana",
      title: "Spot the trap before it springs.",
      titleLines: ["Spot the trap", "before it springs."],
      titleMark: "trap",
      subline: "Paste a Solana mint. We read the chain and tell you who can still print it, freeze it or dump it on you.",
    });
  });
});

describe("hero headline lines", () => {
  it("say exactly the title, and the marked word closes the first line", () => {
    expect(HERO.titleLines.join(" ")).toBe(HERO.title);
    expect(HERO.titleLines[0].endsWith(` ${HERO.titleMark}`)).toBe(true);
  });
});

describe("example mints", () => {
  it("are valid mint addresses", () => {
    for (const { mint } of exampleMints()) {
      expect(parseMintAddress(mint)).toBe(mint);
    }
  });
  it("are fixed well-known tokens; no memecoin is hardcoded (the Fresh pool chip picks one live)", () => {
    expect(exampleMints().map((e) => e.label)).toEqual(["Wrapped SOL", "USDC"]);
    expect(FRESH_POOL_LABEL).toBe("Fresh pool");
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
  it("uses one disclaimer on the site and in the daily brief", () => {
    expect(DISCLAIMER).toBe("Automated checks, not an audit and not financial advice.");
    expect(BRIEF_FOOTER).toBe(DISCLAIMER);
  });

  it("points the Telegram links at the channel and the bot", () => {
    expect(TELEGRAM_BOT_URL).toBe("https://t.me/wkalidev_tokencheck_bot");
    expect(TELEGRAM_ALERTS_URL).toBe("https://t.me/wkalidev_alerts");
  });
});

describe("fake pools case", () => {
  it("shows the figures the README documents", () => {
    const readme = readFileSync("README.md", "utf8");
    expect(readme).toContain(`USDC showed ${FAKE_POOLS_CASE.before} of liquidity`);
    expect(readme).toContain(`USDC showed ${FAKE_POOLS_CASE.after}`);
  });
});

describe("verdict rules link", () => {
  it("points at a heading that exists in the README", () => {
    const anchor = new URL(VERDICT_RULES_URL).hash.slice(1);
    const headings = [...readFileSync("README.md", "utf8").matchAll(/^#+ (.+)$/gm)].map((m) => m[1]!.toLowerCase().replaceAll(" ", "-"));
    expect(headings).toContain(anchor);
  });
});

describe("wrong result link", () => {
  it("opens a new GitHub issue, with the mint filled in on a report", () => {
    const mint = exampleMints()[1]!.mint;
    const url = new URL(wrongResultUrl(mint));
    expect(url.origin + url.pathname).toBe("https://github.com/wkalidev/staysafe-token-check/issues/new");
    expect(url.searchParams.get("body")).toContain(`Mint: ${mint}\n`);
    expect(new URL(wrongResultUrl()).searchParams.get("body")).toMatch(/^Mint: \n/);
  });
});

describe("input placeholder", () => {
  it("fits the field on every width: a short set below 640px, a longer one above", async () => {
    const c = await import("@/lib/ui/content");
    for (const phrase of c.PLACEHOLDER_PHRASES) expect([...phrase].length).toBeLessThanOrEqual(c.PLACEHOLDER_MAX_CHARS);
    for (const phrase of c.PLACEHOLDER_PHRASES_SHORT) {
      expect([...phrase].length).toBeLessThanOrEqual(c.PLACEHOLDER_SHORT_MAX_CHARS);
    }
  });
});
