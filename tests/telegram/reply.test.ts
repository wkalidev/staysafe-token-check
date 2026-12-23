import { describe, expect, it } from "vitest";
import type { TokenCheck } from "@/lib/score/check";
import { TELEGRAM_MAX_CHARS } from "@/lib/scout/brief";
import { FAKE_POOLS_POST_URL } from "@/lib/ui/content";
import { HONESTY_NOTE } from "@/lib/ui/format";
import {
  ATTRIBUTION_LINE,
  CHECK_USAGE_TEXT,
  ERROR_TEXT,
  FAKE_POOLS_LINE,
  HELP_TEXT,
  INVALID_MINT_TEXT,
  NOT_A_MINT_HINT_TEXT,
  START_TEXT,
  cleanName,
  escapeCode,
  escapeMarkdownV2,
  formatCheckReply,
  formatExplanation,
  formatFollowUp,
  rateLimitedText,
} from "@/lib/telegram/reply";
import { MINT, cleanMint, healthyMarket } from "../score/factories";

const SPECIAL = new Set("_*[]()~`>#+-=|{}.!\\");

/**
 * Minimal MarkdownV2 validator for the subset we emit: outside code spans every special character
 * must be escaped except the * and _ pairs we place ourselves; code spans must close.
 * Returns the unescaped characters found outside code, so a test can assert none came from data.
 */
function lint(text: string): { ok: boolean; bare: string[] } {
  const bare: string[] = [];
  let inCode = false;
  let bold = 0;
  let italic = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? "";
    if (c === "\\") {
      i++;
      continue;
    }
    if (inCode) {
      if (c === "`") inCode = false;
      continue;
    }
    if (c === "`") inCode = true;
    else if (c === "*") bold++;
    else if (c === "_") italic++;
    else if (SPECIAL.has(c)) bare.push(c);
  }
  return { ok: !inCode && bold % 2 === 0 && italic % 2 === 0 && bare.length === 0, bare };
}

function check(overrides: Partial<TokenCheck> = {}, name = "Test Token", symbol = "TEST"): TokenCheck {
  return {
    mint: MINT,
    verdict: "caution",
    signals: [
      { id: "new_pool", severity: "warn", label: "Oldest pool was created less than a day ago", detail: "" },
      { id: "freeze_authority_active", severity: "critical", label: "Freeze authority is still active", detail: "" },
      { id: "low_liquidity", severity: "warn", label: "Total liquidity is $2,465", detail: "" },
      { id: "implausible_pools", severity: "info", label: "1 pool ignored: $742,523 claimed on little trading", detail: "" },
    ],
    data: {
      market: { ...healthyMarket({ totalLiquidityUsd: 2465.4, oldestPoolAgeDays: 0 }), token: { name, symbol } },
      mint: cleanMint(),
      holders: { source: "coingecko", top10Share: 59.18, otherShare: 13.8, ownersChecked: true, holders: [] },
      errors: {},
    },
    checkedAt: "2026-12-08T12:00:00.000Z",
    ...overrides,
  };
}

describe("escaping", () => {
  it("escapes every MarkdownV2 special character", () => {
    expect(escapeMarkdownV2("_*[]()~`>#+-=|{}.!\\")).toBe("\\_\\*\\[\\]\\(\\)\\~\\`\\>\\#\\+\\-\\=\\|\\{\\}\\.\\!\\\\");
    expect(escapeCode("a`b\\c*d")).toBe("a\\`b\\\\c*d");
  });

  it("cleans control and bidi characters, collapses whitespace and caps length", () => {
    expect(cleanName("A\u202Egnp.exe\u0000\nB")).toBe("Agnp.exe B");
    expect([...cleanName("x".repeat(100))]).toHaveLength(40);
  });
});

describe("formatCheckReply", () => {
  it("has the verdict, the top 3 signals by severity, the facts, the link, honesty and attribution", () => {
    const text = formatCheckReply(check());
    const lines = text.split("\n");
    expect(lines[0]).toBe("🟡 *Caution*");
    expect(text).toContain("Token: `Test Token (TEST)`");
    expect(text).toContain(`Mint: \`${MINT}\``);
    const signals = lines.slice(lines.indexOf("Top signals:") + 1, lines.indexOf("Top signals:") + 4);
    expect(signals).toEqual([
      "🔴 Freeze authority is still active",
      "🟡 Oldest pool was created less than a day ago",
      "🟡 Total liquidity is $2,465",
    ]);
    expect(text).toContain("\\+1 more in the full report");
    expect(text).toContain("Liquidity: $2,465");
    expect(text).toContain("Oldest pool age: Less than a day");
    expect(text).toContain("Top 10 holders: 59\\.18% \\(13\\.8% excluding pools and programs\\)");
    expect(text).toContain(`Full report: https://check\\.wkalidev\\.com/?mint\\=${MINT}`);
    expect(text).not.toContain("vercel");
    expect(text).toContain(`_${escapeMarkdownV2(HONESTY_NOTE)}_`);
    expect(lines.at(-1)).toBe(escapeMarkdownV2(ATTRIBUTION_LINE));
    expect(lint(text)).toEqual({ ok: true, bare: [] });
  });

  it("keeps a malicious token name inert: inside a code span, escaped, no links or formatting", () => {
    // Markdown, a link, backticks, a backslash and a mention, plus a right-to-left override.
    const evil = "*x*[a](https://e.vil)`b`\\_@me‮";
    const text = formatCheckReply(check({}, evil, "S`"));
    const tokenLine = text.split("\n").find((l) => l.startsWith("Token: "));
    // The only unescaped backticks on the line are the span's own; the name's backticks and backslash are escaped.
    expect(tokenLine).toBe("Token: `*x*[a](https://e.vil)\\`b\\`\\\\_@me (S\\`)`");
    expect(lint(text)).toEqual({ ok: true, bare: [] });
    // Nothing of the name leaks outside the code span.
    expect(text.replace(tokenLine ?? "", "")).not.toMatch(/e\.vil|@me/);
  });

  it("with no signals, leaves the signal section out: the verdict note already says nothing fired", () => {
    const text = formatCheckReply(check({ verdict: "looks_ok", signals: [] }));
    const lines = text.split("\n");
    expect(lines.slice(0, 2)).toEqual([
      "🟢 *No major red flags found \\(not a guarantee\\)*",
      escapeMarkdownV2("None of our automated checks fired. This is not an audit and does not rule out risk."),
    ]);
    expect(text).not.toContain("Top signals:");
    expect(text.match(/checks fired/g)).toHaveLength(1);
    // The mint line is followed by one blank line, then straight to the facts.
    expect(lines[lines.findIndex((l) => l.startsWith("Mint: ")) + 2]).toBe("Liquidity: $2,465");
    expect(text).not.toMatch(/\n\n\n/);
    expect(lint(text)).toEqual({ ok: true, bare: [] });
  });

  it("names on-chain token accounts and missing data honestly", () => {
    const text = formatCheckReply(
      check({
        verdict: "unknown",
        signals: [],
        data: {
          market: null,
          mint: null,
          holders: { source: "rpc", top10Share: 99.59, otherShare: null, ownersChecked: false, holders: [] },
          errors: { market: "timeout", mint: "rpc" },
        },
      }),
    );
    expect(text).toContain("Top 10 token accounts: 99\\.59%");
    expect(text).toContain("Liquidity: —");
    expect(text).toContain("Market data \\(CoinGecko\\) was unavailable\\.");
    expect(text).not.toContain("Token:");
    expect(lint(text)).toEqual({ ok: true, bare: [] });
  });
});

describe("static texts", () => {
  it("are valid MarkdownV2", () => {
    for (const t of [START_TEXT, HELP_TEXT, CHECK_USAGE_TEXT, INVALID_MINT_TEXT, NOT_A_MINT_HINT_TEXT, ERROR_TEXT, rateLimitedText(1), rateLimitedText(42)]) {
      // The one link we place ourselves is the only unescaped markup.
      expect(lint(t.replace(`[Read how](${FAKE_POOLS_POST_URL})`, ""))).toEqual({ ok: true, bare: [] });
      expect(t.length).toBeLessThanOrEqual(TELEGRAM_MAX_CHARS);
    }
  });

  it("/start and /help show the fake pools case near the top, with its link and the attribution", () => {
    expect(FAKE_POOLS_LINE).toBe(
      "Why we remove fake pools: USDC showed $56\\.88B of liquidity, the real figure was $297\\.7M\\. " +
        "[Read how](https://dev.to/wkalidev/usdc-showed-5688b-of-liquidity-19-of-its-top-20-pools-were-fake-1dnc)",
    );
    for (const t of [START_TEXT, HELP_TEXT]) {
      expect(t.split("\n").indexOf(FAKE_POOLS_LINE)).toBeGreaterThanOrEqual(0);
      expect(t.split("\n").indexOf(FAKE_POOLS_LINE)).toBeLessThanOrEqual(3);
      expect(t).toContain(escapeMarkdownV2(ATTRIBUTION_LINE));
    }
  });

  it("/start carries the read-only promise, the honesty line and the attribution", () => {
    expect(START_TEXT).toContain("never ask for a wallet, a signature or a key");
    expect(START_TEXT).toContain(escapeMarkdownV2(HONESTY_NOTE));
    expect(START_TEXT).toContain(escapeMarkdownV2(ATTRIBUTION_LINE));
    expect(rateLimitedText(1)).toContain("1 second and");
  });
});

describe("CoinGecko attribution on AI and rule-based messages", () => {
  const attribution = escapeMarkdownV2(ATTRIBUTION_LINE);

  it("every message about a check carries it, whoever wrote the text", () => {
    for (const source of ["ai", "rules"] as const) {
      expect(formatExplanation({ text: "Some text.", source }, MINT).split("\n").at(-1)).toBe(attribution);
      expect(formatFollowUp({ text: "Some text.", source }, { aboutCheck: true }).split("\n").at(-1)).toBe(attribution);
    }
  });

  it("a plain glossary definition, which uses no CoinGecko data, does not", () => {
    expect(formatFollowUp({ text: "Rug pull: a definition.", source: "rules" }, { aboutCheck: false })).not.toContain(
      "CoinGecko",
    );
  });
});
