import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGroqClient, validateAnswer } from "@/lib/explain/ai";
import {
  SCOUT_SUMMARY_MAX_CHARS,
  flaggedShare,
  ruleBasedScoutSummary,
  scoutSummaryMessages,
  summarizeScout,
  type ScoutFacts,
} from "@/lib/explain/scout";
import { jsonResponse, mockFetch } from "../helpers";

const TEST_GROQ_KEY = "gsk_test_key_not_real_000";
const FACTS: ScoutFacts = {
  flagged: "most",
  findings: [
    { phrase: "low liquidity", share: "most" },
    { phrase: "concentrated holders", share: "some" },
    { phrase: "creators who can still mint", share: "few" },
  ],
};
const client = () => createGroqClient({ apiKey: TEST_GROQ_KEY, model: "openai/gpt-oss-20b" });

function groqAnswers(...answers: string[]) {
  const bodies: { messages: { role: string; content: string }[] }[] = [];
  let i = 0;
  const fetch = mockFetch((_url, init) => {
    bodies.push(JSON.parse(String(init?.body)) as (typeof bodies)[number]);
    const content = answers[Math.min(i++, answers.length - 1)];
    return jsonResponse({ choices: [{ message: { role: "assistant", content } }] });
  });
  return { fetch, bodies };
}

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("flaggedShare", () => {
  it.each([
    [0, 0, "none"],
    [0, 10, "none"],
    [1, 10, "few"],
    [3, 10, "some"],
    [7, 10, "most"],
    [10, 10, "all"],
  ] as const)("%i of %i flagged is %s", (flagged, total, share) => {
    expect(flaggedShare(flagged, total)).toBe(share);
  });
});

describe("rule-based scout summary", () => {
  it("passes the same validator as AI text, whatever the facts", () => {
    for (const flagged of ["none", "few", "some", "most", "all"] as const) {
      for (const findings of [[], FACTS.findings.slice(0, 1), FACTS.findings]) {
        const text = ruleBasedScoutSummary({ flagged, findings });
        expect(validateAnswer(text), text).toBeNull();
      }
    }
  });

  it("names the two most common findings", () => {
    expect(ruleBasedScoutSummary(FACTS)).toBe(
      "Most of today's checked new tokens raised warnings, most often for low liquidity and concentrated holders.",
    );
  });
});

describe("AI scout summary", () => {
  it("sends only our own words: no token names, symbols or figures", () => {
    const [system, user] = scoutSummaryMessages(FACTS);
    expect(system?.content).toContain("Never name a token");
    expect(system?.content).toContain("No figures at all");
    expect(system?.content).toContain("never widen it");
    expect(user?.content).toContain('"share_of_checked_tokens_flagged": "most"');
    // Each finding carries its own share, so the sentence cannot claim "all" for a "some".
    expect(user?.content).toMatch(/"finding": "concentrated holders",\s*"share_of_checked_tokens": "some"/);
    expect(user?.content).not.toMatch(/\d/);
  });

  it("uses a validated AI sentence", async () => {
    const text = "Most new tokens checked today had thin pools and little history, the usual pattern before a rug.";
    groqAnswers(text);
    expect(await summarizeScout(client(), FACTS)).toEqual({ text, source: "ai" });
  });

  it.each([
    ["a figure", "Most of the twenty tokens had under two thousand dollars of liquidity."],
    ["the word safe", "A few look safe today."],
    ["advice", "You should avoid most of these tokens."],
  ])("falls back to the rule-based line when the answer (and its retry) contains %s", async (_case, bad) => {
    const { fetch } = groqAnswers(bad);
    expect(await summarizeScout(client(), FACTS)).toEqual({ text: ruleBasedScoutSummary(FACTS), source: "rules" });
    expect(fetch).toHaveBeenCalledTimes(2); // one corrective retry, then the fallback
  });

  it("falls back when the sentence is too long for a one-line summary", async () => {
    groqAnswers(`${"Most new tokens checked today had thin pools. ".repeat(8)}`.trim());
    expect((await summarizeScout(client(), FACTS)).source).toBe("rules");
    expect(SCOUT_SUMMARY_MAX_CHARS).toBeLessThan(300);
  });

  it("without a client, uses the rule-based line and makes no request", async () => {
    const { fetch } = groqAnswers("unused");
    expect(await summarizeScout(null, FACTS)).toEqual({ text: ruleBasedScoutSummary(FACTS), source: "rules" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
