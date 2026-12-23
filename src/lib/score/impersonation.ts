// Name and symbol impersonation: a token whose name or symbol borrows a famous person, brand, major token or
// exchange is a common scam pattern, whatever the rest of its on-chain data says. Pure, no I/O.
//
// Matching runs on a normalized form so tricks do not slip through: Unicode NFKC (fullwidth and "math bold"
// letters), accents removed, invisible characters removed, Cyrillic/Greek look-alike letters mapped to Latin,
// camelCase split into words, and basic leetspeak (0→o, 1→i/l, 3→e, 4→a, 5→s, 7→t, $→s, @→a).
import { KNOWN_ASSETS } from "./known-assets";
import {
  ALLOWED_WORDS,
  CANONICAL_MINTS,
  IMPERSONATION_TERMS,
  type ImpersonationTerm,
  type TermCategory,
} from "./impersonation-terms";

// Look-alike letters (Unicode confusables) for the scripts scam names mix with Latin. Lowercase only: input is
// lowercased first.
const CONFUSABLES: Readonly<Record<string, string>> = {
  // Cyrillic
  а: "a", б: "b", в: "b", г: "r", д: "d", е: "e", ё: "e", з: "3", и: "u", й: "u", к: "k", л: "n", м: "m",
  н: "h", о: "o", п: "n", р: "p", с: "c", т: "t", у: "y", х: "x", ц: "u", ч: "4", ш: "w", щ: "w", ъ: "b",
  ы: "bi", ь: "b", э: "e", ю: "io", я: "r", і: "i", ї: "i", ј: "j", ѕ: "s", ԁ: "d", ԛ: "q", ԝ: "w", һ: "h",
  ӏ: "l", ү: "y", ғ: "f",
  // Greek
  α: "a", β: "b", γ: "y", δ: "d", ε: "e", ζ: "z", η: "n", θ: "o", ι: "i", κ: "k", λ: "a", μ: "u", ν: "v",
  ξ: "e", ο: "o", π: "n", ρ: "p", σ: "o", ς: "c", τ: "t", υ: "u", φ: "o", χ: "x", ψ: "w", ω: "w",
  // Latin look-alikes outside a-z
  ı: "i", ł: "l", ø: "o", đ: "d", ħ: "h", ŀ: "l", ɑ: "a", ɡ: "g", ɩ: "i", ʀ: "r", ꞵ: "b",
};

const LEET_BASE: Readonly<Record<string, string>> = { "0": "o", "3": "e", "4": "a", "5": "s", "7": "t", $: "s", "@": "a" };

/** Lowercase, NFKC, accents and invisible characters removed, look-alikes mapped. Word separators kept. */
export function foldText(text: string): string {
  const nfkc = text
    .normalize("NFKC")
    // camelCase and "ELONmusk": a word break before an upper-case letter that follows a lower-case one
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // combining accents
    .replace(/[\p{Cc}\p{Cf}]/gu, ""); // zero-width, bidi overrides, control characters
  return [...nfkc].map((ch) => CONFUSABLES[ch] ?? ch).join("");
}

/** The folded text's words, in up to three leetspeak readings ("1" as "i" or "l"), without allowed words. */
function readings(text: string): string[][] {
  const folded = foldText(text);
  const variants = new Set([folded]);
  for (const one of ["i", "l"]) {
    variants.add([...folded].map((ch) => (ch === "1" ? one : (LEET_BASE[ch] ?? ch))).join(""));
  }
  return [...variants].map((v) =>
    v
      .split(/[^a-z0-9]+/)
      .filter((w) => w !== "" && !ALLOWED_WORDS.has(w)),
  );
}

function matches(term: ImpersonationTerm, words: string[]): boolean {
  switch (term.match) {
    case "substring":
      return words.some((w) => w.includes(term.term)) || words.join("").includes(term.term);
    case "word":
      return words.includes(term.term);
    case "exact":
      return words.join("") === term.term;
  }
}

/** The first term the text borrows, in config order, or null. */
export function borrowedTerm(text: string): ImpersonationTerm | null {
  const forms = readings(text);
  for (const term of IMPERSONATION_TERMS) {
    if (forms.some((words) => matches(term, words))) return term;
  }
  return null;
}

// Scripts whose letters look like Latin ones. A single word mixing Latin with one of these is a spoofing trick.
const LOOKALIKE_SCRIPT = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}]/u;
const LATIN = /\p{Script=Latin}/u;

/** True when one word mixes Latin letters with look-alike letters from another script ("Сlaude"). */
export function mixesScripts(text: string): boolean {
  return text
    .normalize("NFKC")
    .split(/[\s\p{P}\p{S}]+/u)
    .some((word) => LATIN.test(word) && LOOKALIKE_SCRIPT.test(word));
}

const EXEMPT: ReadonlySet<string> = new Set([
  ...KNOWN_ASSETS.flatMap((a) => a.official.map((o) => o.mint)),
  ...CANONICAL_MINTS.map((c) => c.mint),
]);

export type Impersonation =
  | { kind: "term"; term: ImpersonationTerm; lookalike: boolean }
  | { kind: "mixed_script" };

/**
 * What a token's name or symbol impersonates, or null. Genuine canonical mints, listed by address, are
 * never flagged.
 */
export function detectImpersonation(mint: string, token: { name: string; symbol: string }): Impersonation | null {
  if (EXEMPT.has(mint)) return null;
  const lookalike = mixesScripts(token.name) || mixesScripts(token.symbol);
  for (const field of [token.name, token.symbol]) {
    const term = borrowedTerm(field);
    if (term) return { kind: "term", term, lookalike };
  }
  return lookalike ? { kind: "mixed_script" } : null;
}

export const CATEGORY_TEXT: Record<TermCategory, string> = {
  person: "a well-known person",
  ai_tech: "a well-known AI or tech brand",
  brand: "a well-known brand",
  token: "a major token",
  exchange: "a well-known exchange or wallet",
};
