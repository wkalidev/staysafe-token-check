import { Api } from "grammy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Explanation } from "@/lib/explain/ai";
import { ruleBasedScoutSummary } from "@/lib/explain/scout";
import type { TokenCheck } from "@/lib/score/check";
import type { Signal } from "@/lib/score/types";
import {
  BRIEF_FOOTER,
  BRIEF_LIMITS,
  SCOUT_AI_NOTE,
  TELEGRAM_MAX_CHARS,
  briefMarker,
  formatBrief,
  rankFlagged,
  scoutFacts,
} from "@/lib/scout/brief";
import { SCOUT_CONCURRENCY, createScout, type ScoutChannel } from "@/lib/scout/run";
import { createTelegramChannel } from "@/lib/scout/telegram";
import { ATTRIBUTION_LINE, escapeMarkdownV2 } from "@/lib/telegram/reply";
import { cleanMint, healthyMarket } from "../score/factories";

const DAY = "2026-12-09";
const NOW = () => new Date(`${DAY}T12:00:05Z`);
const mints = Array.from({ length: 8 }, (_, i) => `${"So1111111111111111111111111111111111111111"}${"ABCDEFGH"[i]}`);

const sig = (id: Signal["id"], severity: Signal["severity"], label: string): Signal => ({ id, severity, label, detail: "" });
const MINTING = sig("mint_authority_active", "critical", "Mint authority is active");
const THIN = sig("low_liquidity", "warn", "Total liquidity is $4,662");
const YOUNG = sig("new_pool", "warn", "Oldest pool was created less than a day ago");
const HOLDERS = sig("holder_concentration", "warn", "Top 10 token accounts hold 88.18% of supply");
const IGNORED = sig("implausible_pools", "info", "1 pool ignored: $869,628,248 claimed on little trading");

function tokenCheck(mint: string, verdict: TokenCheck["verdict"], signals: Signal[], name = "Test Token", liquidity = 50_000): TokenCheck {
  return {
    mint,
    verdict,
    signals,
    data: {
      market: healthyMarket({ token: { name, symbol: "TST" }, totalLiquidityUsd: liquidity }),
      mint: cleanMint({ mint }),
      holders: null,
      errors: {},
    },
    checkedAt: `${DAY}T12:00:00.000Z`,
  };
}

const RULES: Explanation = { text: "Most of today's checked new tokens raised warnings.", source: "rules" };
const text = (s: string) => s.replace(/\\(.)/g, "$1"); // MarkdownV2 escapes resolved

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("ranking and facts", () => {
  const checks = [
    tokenCheck(mints[0]!, "caution", [THIN, YOUNG], "Caution thin", 3_000),
    tokenCheck(mints[1]!, "high_risk", [MINTING, THIN], "High risk"),
    tokenCheck(mints[2]!, "caution", [THIN, YOUNG, HOLDERS], "Caution three warnings"),
    tokenCheck(mints[3]!, "looks_ok", [IGNORED], "Passed"),
    tokenCheck(mints[4]!, "caution", [THIN, YOUNG], "Caution deeper", 9_000),
  ];

  it("lists high risk first, then more warnings, then thinner liquidity", () => {
    expect(rankFlagged(checks).map((c) => c.data.market?.status === "listed" && c.data.market.token?.name)).toEqual([
      "High risk",
      "Caution three warnings",
      "Caution thin",
      "Caution deeper",
    ]);
  });

  it("summarizes with words and our own phrases, each finding with its own share, never names or figures", () => {
    const facts = scoutFacts(checks);
    expect(facts).toEqual({
      flagged: "most",
      findings: [
        { phrase: "low liquidity", share: "most" },
        { phrase: "creators who can still mint", share: "few" },
        { phrase: "concentrated holders", share: "few" },
      ],
    });
    expect(JSON.stringify(facts)).not.toMatch(/\d|Caution|High risk|Passed/);
  });
});

describe("formatBrief", () => {
  const evil = "SAFE 100x](https://evil.example) *buy*";
  const checks = [
    tokenCheck(mints[0]!, "high_risk", [MINTING, YOUNG, THIN, HOLDERS], evil),
    tokenCheck(mints[1]!, "caution", [HOLDERS, IGNORED]),
    tokenCheck(mints[2]!, "looks_ok", [], "Deep pool", 900_000),
    tokenCheck(mints[3]!, "unknown", []),
  ];
  const brief = formatBrief({ day: DAY, candidates: 5, checks, failed: 1, summary: RULES });

  it("titles the brief with the day, as the marker a retry looks for", () => {
    expect(text(brief.split("\n")[0] ?? "")).toBe(`*${briefMarker(DAY)}*`);
  });

  it("gives each flagged token its top reasons, taken word for word from the check", () => {
    expect(brief).toContain(escapeMarkdownV2(`   • ${MINTING.label}`));
    expect(brief).toContain(escapeMarkdownV2(`   • ${THIN.label}`));
    // Only the top reasons: the first token's holder finding is left out, the second token's is shown.
    expect(brief.split(escapeMarkdownV2(HOLDERS.label))).toHaveLength(2);
    // Every candidate's pool is under a day old, as the brief says: not a reason of its own.
    expect(brief).not.toContain(escapeMarkdownV2(YOUNG.label));
    expect(brief).not.toContain(escapeMarkdownV2(IGNORED.label)); // info is not a reason
    expect(text(brief)).toContain("Checked 5 new tokens from Solana pools created in the last 24 hours: 2 flagged, 1 with no major red flags, 2 not fully checked.");
  });

  it("lists the passed tokens as no major red flags, not an audit", () => {
    expect(text(brief)).toContain("*No major red flags found (not a guarantee)*");
    expect(text(brief)).toContain("🟢 `Deep pool (TST)`");
  });

  it("links every token to its full check on the site", () => {
    for (const m of mints.slice(0, 3)) expect(brief).toContain(`[full check](https://check.wkalidev.com/?mint=${m})`);
  });

  it("shows a hostile token name only inside a code span, where it cannot format or link", () => {
    const line = brief.split("\n").find((l) => l.startsWith("🔴")) ?? "";
    expect(line).toMatch(/^🔴 `SAFE 100x\]\(https:\/\/evil\.example\) [^`]*` `So11…111A` · \[full check\]\(https:\/\/check\.wkalidev\.com\//);
    // Outside code spans, only our three "full check" links are links.
    const outsideCode = brief.replace(/`[^`]*`/g, "");
    expect(outsideCode.match(/\]\(https?:/g)).toHaveLength(3);
    expect(outsideCode).not.toContain("evil.example");
  });

  it("ends with the disclaimer and the attribution, and never calls a token safe", () => {
    const lines = brief.split("\n");
    expect(lines.at(-2)).toBe(`_${escapeMarkdownV2(BRIEF_FOOTER)}_`);
    expect(lines.at(-1)).toBe(escapeMarkdownV2(ATTRIBUTION_LINE));
    // Only a token's own name, inside its code span, may contain the word.
    expect(brief.replace(/`[^`]*`/g, "")).not.toMatch(/safe/i);
  });

  it("marks an AI summary as such", () => {
    const ai = formatBrief({ day: DAY, candidates: 1, checks, failed: 0, summary: { text: "A short line.", source: "ai" } });
    expect(ai).toContain(`_${escapeMarkdownV2(SCOUT_AI_NOTE)}_`);
    expect(brief).not.toContain(escapeMarkdownV2(SCOUT_AI_NOTE));
  });

  it("shows a short mint next to each name, so tokens with the same name are told apart", () => {
    const twins = [
      tokenCheck("5rMsN4ndKBjfpid5cd3K5UMZWPNFq8wYras5bKua51Yk", "high_risk", [MINTING], "XMR"),
      tokenCheck("4kHFyxj9zXRVz3wNVVBnFvYLpfJEpZEAUwrSAm214RW2", "high_risk", [MINTING], "XMR"),
    ];
    const lines = formatBrief({ day: DAY, candidates: 2, checks: twins, failed: 0, summary: RULES })
      .split("\n")
      .filter((l) => l.startsWith("🔴"));
    expect(lines[0]).toMatch(/^🔴 `XMR \(TST\)` `5rMs…51Yk` · \[full check\]/);
    expect(lines[1]).toMatch(/^🔴 `XMR \(TST\)` `4kHF…4RW2` · \[full check\]/);
  });

  it("shows the short mint once for a token with no name", () => {
    const unnamed = tokenCheck(mints[0]!, "high_risk", [MINTING]);
    unnamed.data.market = healthyMarket({ token: null });
    const brief = formatBrief({ day: DAY, candidates: 1, checks: [unnamed], failed: 0, summary: RULES });
    expect(brief.split("\n").find((l) => l.startsWith("🔴"))).toMatch(/^🔴 `So11…111A` · \[full check\]/);
  });

  it("caps the flagged list", () => {
    const many = mints.map((m) => tokenCheck(m, "caution", [THIN]));
    const capped = formatBrief({ day: DAY, candidates: many.length, checks: many, failed: 0, summary: RULES });
    expect(capped.split("\n").filter((l) => l.startsWith("🟡"))).toHaveLength(BRIEF_LIMITS.flagged);
    expect(text(capped)).toContain(`+${mints.length - BRIEF_LIMITS.flagged} more flagged`);
  });

  it("security F11: hostile names and a long summary never push the brief past Telegram's limit", () => {
    // Worst case: every name at its 64-character cap, full of characters MarkdownV2 escapes, and an answer at
    // the AI's character cap made only of escaped characters.
    const hostile = "`\\".repeat(32);
    const many = mints.map((m, i) =>
      tokenCheck(m, i < 6 ? "high_risk" : "looks_ok", i < 6 ? [MINTING, THIN, HOLDERS] : [], hostile),
    );
    const summary: Explanation = { text: "_*[]()~>#+-=|{}.!".repeat(70).slice(0, 1_200), source: "ai" };
    const brief = formatBrief({ day: DAY, candidates: many.length, checks: many, failed: 0, summary });
    expect(brief.length).toBeLessThanOrEqual(TELEGRAM_MAX_CHARS);
    // Still a useful brief: the title, at least one flagged token, the footer and the attribution.
    expect(brief).toContain(escapeMarkdownV2(briefMarker(DAY)));
    expect(brief.split("\n").some((l) => l.startsWith("🔴"))).toBe(true);
    expect(text(brief)).toContain(BRIEF_FOOTER);
    expect(brief).toContain(escapeMarkdownV2(ATTRIBUTION_LINE));
  });

  it("an ordinary brief is not shortened", () => {
    const checks = mints.slice(0, 4).map((m) => tokenCheck(m, "caution", [THIN, HOLDERS]));
    const brief = formatBrief({ day: DAY, candidates: 4, checks, failed: 0, summary: RULES });
    expect(text(brief)).toContain(RULES.text);
    expect(brief.split("\n").filter((l) => l.includes("• "))).toHaveLength(8);
  });

  it("says so when nothing qualified today", () => {
    const empty = formatBrief({ day: DAY, candidates: 0, checks: [], failed: 0, summary: RULES });
    expect(text(empty)).toContain("No Solana pool created in the last 24 hours");
    expect(empty).not.toContain("Flagged");
  });
});

describe("createScout", () => {
  function fakeChannel(posted: string[] = []) {
    const channel: ScoutChannel & { posts: string[] } = {
      posts: posted,
      alreadyPosted: vi.fn(async (marker: string) => posted.some((p) => text(p).includes(marker))),
      post: vi.fn(async (t: string) => {
        posted.push(t);
      }),
    };
    return channel;
  }

  function scout(overrides: Partial<Parameters<typeof createScout>[0]> = {}) {
    const channel = fakeChannel();
    const check = vi.fn(async (mint: string) => tokenCheck(mint, mint.endsWith("A") ? "high_risk" : "looks_ok", mint.endsWith("A") ? [MINTING] : []));
    const summarize = vi.fn(async (facts: Parameters<typeof ruleBasedScoutSummary>[0]) => ({ text: ruleBasedScoutSummary(facts), source: "rules" as const }));
    const deps = {
      candidates: vi.fn(async () => ({ source: "megafilter" as const, mints: mints.slice(0, 4) })),
      check,
      summarize,
      channel,
      errorKind: () => "timeout",
      now: NOW,
      ...overrides,
    };
    return { s: createScout(deps), deps, channel, check };
  }

  it("checks every candidate and posts one brief", async () => {
    const { s, channel, check } = scout();
    expect(await s.run()).toEqual({
      status: "posted",
      day: DAY,
      source: "megafilter",
      candidates: 4,
      flagged: 1,
      passed: 3,
      failed: 0,
      summary: "rules",
    });
    expect(check.mock.calls.map((c) => c[0])).toEqual(mints.slice(0, 4));
    expect(channel.posts).toHaveLength(1);
    expect(text(channel.posts[0] ?? "")).toContain(briefMarker(DAY));
  });

  it("is idempotent per day: a retry on the same instance, or on another one, posts nothing", async () => {
    const { s, channel, deps } = scout();
    await s.run();
    expect(await s.run()).toEqual({ status: "already_posted", day: DAY });
    // Another instance: no memory, but the channel already has today's brief.
    const other = createScout({ ...deps, channel });
    expect(await other.run()).toEqual({ status: "already_posted", day: DAY });
    expect(channel.posts).toHaveLength(1);
    expect(deps.candidates).toHaveBeenCalledTimes(1); // no API calls spent on a retry
  });

  it("posts again on the next day", async () => {
    let day = DAY;
    const { s, channel } = scout({ now: () => new Date(`${day}T12:00:00Z`) });
    await s.run();
    day = "2026-12-10";
    expect((await s.run()).status).toBe("posted");
    expect(channel.posts).toHaveLength(2);
  });

  it("concurrent triggers share one run", async () => {
    const { s, channel } = scout();
    const [a, b] = await Promise.all([s.run(), s.run()]);
    expect(a).toBe(b);
    expect(channel.posts).toHaveLength(1);
  });

  it(`runs at most ${SCOUT_CONCURRENCY} checks at a time`, async () => {
    let running = 0;
    let peak = 0;
    const { s } = scout({
      candidates: async () => ({ source: "new_pools", mints }),
      check: async (mint) => {
        peak = Math.max(peak, ++running);
        await new Promise((r) => setTimeout(r, 5));
        running--;
        return tokenCheck(mint, "looks_ok", []);
      },
    });
    await s.run();
    expect(peak).toBe(SCOUT_CONCURRENCY);
  });

  it("a failed check is counted and logged by kind; the brief still goes out", async () => {
    const { s, channel } = scout({
      check: async (mint) => {
        if (mint.endsWith("B")) throw new Error("https://rpc.example/?api-key=secret");
        return tokenCheck(mint, "looks_ok", []);
      },
    });
    expect(await s.run()).toMatchObject({ status: "posted", failed: 1, passed: 3 });
    expect(logged).toHaveBeenCalledWith("[scout] check failed", { kind: "timeout" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("secret");
    expect(channel.posts).toHaveLength(1);
  });

  it("when every check fails, says so instead of a misleading summary", async () => {
    const { s, channel, deps } = scout({ check: async () => Promise.reject(new Error("down")) });
    await s.run();
    expect(deps.summarize).not.toHaveBeenCalled();
    expect(text(channel.posts[0] ?? "")).toContain("None of today's new tokens could be checked.");
  });

  it("a failed post is not remembered, so a retry can post", async () => {
    const channel = fakeChannel();
    channel.post = vi.fn().mockRejectedValueOnce(new Error("telegram down")).mockResolvedValue(undefined);
    const { s } = scout({ channel });
    await expect(s.run()).rejects.toThrow();
    expect((await s.run()).status).toBe("posted");
  });
});

describe("Telegram channel", () => {
  type Call = { method: string; payload: Record<string, unknown> };

  function api(pinnedText: string | null, failPin = false) {
    const calls: Call[] = [];
    const a = new Api("test-bot-token-not-real");
    a.config.use((_prev, method, payload) => {
      calls.push({ method, payload: payload as Record<string, unknown> });
      if (method === "getChat") {
        const chat = { id: -100123, type: "channel", title: "Scout" } as Record<string, unknown>;
        if (pinnedText !== null) chat.pinned_message = { message_id: 9, date: 1, chat, text: pinnedText };
        return Promise.resolve({ ok: true, result: chat as never });
      }
      if (method === "pinChatMessage" && failPin) {
        return Promise.resolve({ ok: false, error_code: 400, description: "not enough rights" } as never);
      }
      if (method === "sendMessage") return Promise.resolve({ ok: true, result: { message_id: 42 } as never });
      return Promise.resolve({ ok: true, result: true as never });
    });
    return { a, calls };
  }

  it("reads today's marker from the pinned message", async () => {
    const marker = briefMarker(DAY);
    expect(await createTelegramChannel(api(`${marker}\nMost of…`).a, "@scout").alreadyPosted(marker)).toBe(true);
    expect(await createTelegramChannel(api(`${briefMarker("2026-12-08")}\n…`).a, "@scout").alreadyPosted(marker)).toBe(false);
    expect(await createTelegramChannel(api(null).a, "@scout").alreadyPosted(marker)).toBe(false);
  });

  it("posts as MarkdownV2 without link previews, then pins silently", async () => {
    const { a, calls } = api(null);
    await createTelegramChannel(a, "@scout").post("*hi*");
    expect(calls.map((c) => c.method)).toEqual(["sendMessage", "pinChatMessage"]);
    expect(calls[0]?.payload).toMatchObject({ chat_id: "@scout", text: "*hi*", parse_mode: "MarkdownV2", link_preview_options: { is_disabled: true } });
    expect(calls[1]?.payload).toMatchObject({ chat_id: "@scout", message_id: 42, disable_notification: true });
  });

  it("a missing pin right is logged by kind and does not fail the post", async () => {
    const { a } = api(null, true);
    await expect(createTelegramChannel(a, "@scout").post("x")).resolves.toBeUndefined();
    expect(logged).toHaveBeenCalledWith("[scout] could not pin the brief", { kind: "telegram_400" });
  });

  it("only ever reads the chat, sends and pins", async () => {
    const { a, calls } = api(null);
    const c = createTelegramChannel(a, "@scout");
    await c.alreadyPosted("x");
    await c.post("y");
    expect(new Set(calls.map((x) => x.method))).toEqual(new Set(["getChat", "sendMessage", "pinChatMessage"]));
  });
});
