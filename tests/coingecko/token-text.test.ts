import { describe, expect, it } from "vitest";
import { getTokenMarket } from "@/lib/coingecko/market";
import { TOKEN_TEXT_LIMITS, cleanTokenText, decodeHtmlEntities } from "@/lib/coingecko/token-text";
import pools from "../fixtures/coingecko/pools.json";
import tokenInfo from "../fixtures/coingecko/token.json";
import { jsonResponse, mockFetch } from "../helpers";

// Security F6: token names, symbols and pool names are attacker-chosen. They are cleaned once, at ingest.

describe("cleanTokenText", () => {
  it.each([
    ["Tru‮mp", "Trump", "right-to-left override"],
    ["Clau​de‍", "Claude", "zero-width space and joiner"],
    ["﻿BOM name", "BOM name", "byte order mark"],
    ["line\nbreak\r\nand\ttab", "line break and tab", "controls become spaces"],
    ["  lots   of    space  ", "lots of space", "whitespace collapsed"],
    ["⁦isolate⁩", "isolate", "bidi isolates"],
  ])("%j -> %j (%s)", (input, expected) => {
    expect(cleanTokenText(input, 64)).toBe(expected);
  });

  it("keeps markup as plain text: escaping is the renderer's job", () => {
    expect(cleanTokenText('<img src=x onerror="alert(1)">', 64)).toBe('<img src=x onerror="alert(1)">');
  });

  it("caps the length in characters, never splitting an emoji", () => {
    const out = cleanTokenText("🚀".repeat(100), 10);
    expect([...out]).toHaveLength(10);
    expect(out.endsWith("…")).toBe(true);
    expect(out.replace("…", "")).toBe("🚀".repeat(9));
  });
});

describe("getTokenMarket cleans hostile metadata before anyone sees it", () => {
  const MINT = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";

  it("name, symbol and pool names", async () => {
    const hostileToken = structuredClone(tokenInfo);
    hostileToken.data.attributes.name = `Tru‮mp ${"A".repeat(500)}`;
    hostileToken.data.attributes.symbol = "S​OL\n<script>";
    const hostilePools = structuredClone(pools);
    hostilePools.data[0]!.attributes.name = `X‮ / SOL ${"B".repeat(500)}`;
    mockFetch((url) => {
      const last = url.pathname.split("/").pop();
      if (last === MINT) return jsonResponse(hostileToken);
      if (last === "pools") return jsonResponse(hostilePools);
      return jsonResponse({}, 404);
    });

    const market = await getTokenMarket(MINT, { now: new Date("2026-12-08T00:00:00Z") });
    if (market.status !== "listed") throw new Error("expected listed");
    expect(market.token?.name.startsWith("Trump AAAA")).toBe(true);
    expect([...(market.token?.name ?? "")]).toHaveLength(TOKEN_TEXT_LIMITS.name);
    expect(market.token?.symbol).toBe("SOL <script>");
    expect(market.pools[0]?.name.startsWith("X / SOL BBB")).toBe(true);
    expect([...(market.pools[0]?.name ?? "")]).toHaveLength(TOKEN_TEXT_LIMITS.poolName);
    expect(JSON.stringify(market)).not.toMatch(/[‮​]/);
  });
});

describe("HTML entities from CoinGecko", () => {
  it("decodes them once at ingest, so names read as written", () => {
    expect(cleanTokenText("J&amp;L", 64)).toBe("J&L");
    expect(cleanTokenText("Tom &#38; Jerry &#x26; Co", 64)).toBe("Tom & Jerry & Co");
    expect(cleanTokenText("&quot;Moon&quot; it&#39;s", 64)).toBe(`"Moon" it's`);
  });

  it("decodes only once: an escaped entity stays an entity", () => {
    expect(decodeHtmlEntities("&amp;amp;")).toBe("&amp;");
    expect(decodeHtmlEntities("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
  });

  it("leaves markup as plain text and unknown or invalid entities as written", () => {
    // A decoded "<b>" is still text: every renderer escapes it (React, Telegram HTML, OG images).
    expect(cleanTokenText("&lt;b&gt;Scam&lt;/b&gt;", 64)).toBe("<b>Scam</b>");
    expect(decodeHtmlEntities("&bogus; &#0; &#xD800; &#1114112;")).toBe("&bogus; &#0; &#xD800; &#1114112;");
  });

  it("still strips controls and bidi tricks hidden in entities", () => {
    expect(cleanTokenText("Safe&#x202E;Coin&#10;X", 64)).toBe("SafeCoin X");
  });
});
