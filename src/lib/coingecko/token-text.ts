// Token names, symbols and pool names are chosen by whoever created the token: they are hostile input.
// Cleaned once, here, at ingest, so the web UI, the API, the bot, the scout and the AI prompt all receive the
// same safe text. Escaping for each output format still happens where the text is rendered.

export const TOKEN_TEXT_LIMITS = { name: 64, symbol: 24, poolName: 80 } as const;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/**
 * CoinGecko sends some names HTML-escaped ("J&amp;L"). Decodes the common named entities and numeric ones, once:
 * "&amp;amp;" becomes "&amp;", never "&". The result is still plain text, escaped again wherever it is rendered.
 * Invalid code points (surrogates, beyond U+10FFFF, NUL) are left as written.
 */
export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6});/gi, (whole, body: string) => {
    if (body[0] !== "#") return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
    const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    const valid = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    return valid ? String.fromCodePoint(code) : whole;
  });
}

/**
 * Decodes HTML entities once (see decodeHtmlEntities), then removes control and format characters (bidi overrides such as U+202E, zero-width spaces and joiners, BOMs),
 * collapses whitespace and caps the length in characters (not UTF-16 units, so emoji are never split).
 */
export function cleanTokenText(text: string, maxChars: number): string {
  const cleaned = decodeHtmlEntities(text)
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ") // newlines, tabs and other controls: a space
    .replace(/\p{Cf}/gu, "") // invisible format characters: gone, so they cannot hide inside a word
    .replace(/\s+/g, " ")
    .trim();
  const chars = [...cleaned];
  return chars.length > maxChars ? `${chars.slice(0, maxChars - 1).join("")}…` : cleaned;
}
