import "server-only";
import { KNOWN_ASSETS } from "@/lib/score/known-assets";

// People send "USDC" instead of a mint. Anyone can create a token with any symbol, so a symbol is only ever turned
// into a mint for these four, and only into the official mint already listed, with its source, in known-assets.ts.

/** What a user may type (any case, "$" allowed), and how we write it back. */
const SYMBOLS = ["USDC", "USDT", "SOL", "wSOL"] as const;

export type OfficialToken = { symbol: (typeof SYMBOLS)[number]; label: string; mint: string };

const OFFICIAL: ReadonlyMap<string, OfficialToken> = new Map(
  SYMBOLS.flatMap((symbol) => {
    const key = symbol.toUpperCase();
    const official = KNOWN_ASSETS.find((a) => a.symbols.includes(key))?.official[0];
    return official ? [[key, { symbol, label: official.label, mint: official.mint }] as const] : [];
  }),
);

/** The official token when the whole message is one of the four symbols, else null. */
export function officialTokenForSymbol(text: string): OfficialToken | null {
  return OFFICIAL.get(text.trim().replace(/^\$/, "").toUpperCase()) ?? null;
}
