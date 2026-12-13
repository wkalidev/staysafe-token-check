// Token names, symbols and pool names are chosen by whoever created the token: they are hostile input.
// Cleaned once, here, at ingest, so the web UI, the API, the bot, the scout and the AI prompt all receive the
// same safe text. Escaping for each output format still happens where the text is rendered.

export const TOKEN_TEXT_LIMITS = { name: 64, symbol: 24, poolName: 80 } as const;

/**
 * Removes control and format characters (bidi overrides such as U+202E, zero-width spaces and joiners, BOMs),
 * collapses whitespace and caps the length in characters (not UTF-16 units, so emoji are never split).
 */
export function cleanTokenText(text: string, maxChars: number): string {
  const cleaned = text
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ") // newlines, tabs and other controls: a space
    .replace(/\p{Cf}/gu, "") // invisible format characters: gone, so they cannot hide inside a word
    .replace(/\s+/g, " ")
    .trim();
  const chars = [...cleaned];
  return chars.length > maxChars ? `${chars.slice(0, maxChars - 1).join("")}…` : cleaned;
}
