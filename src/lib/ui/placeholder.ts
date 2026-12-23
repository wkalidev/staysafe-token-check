// Which placeholder set the mint input shows. The field's width depends on the layout around it, not only on the
// viewport, so a CSS breakpoint alone let the long set be cut mid-word ("Paste a mint addres") at some desktop
// widths. The field measures its free width and the monospace character width, and shows the longest set whose
// longest phrase fits whole; when neither fits, nothing, rather than a cut word.
import { PLACEHOLDER_PHRASES, PLACEHOLDER_PHRASES_SHORT } from "./content";

export type PlaceholderSet = "long" | "short" | "none";

const longest = (phrases: readonly string[]) => Math.max(...phrases.map((p) => [...p].length));
export const LONG_PLACEHOLDER_CHARS = longest(PLACEHOLDER_PHRASES);
export const SHORT_PLACEHOLDER_CHARS = longest(PLACEHOLDER_PHRASES_SHORT);

/** The set to show in `slotPx` of free width, at `charPx` per character (the field's font is monospace). */
export function pickPlaceholderSet(slotPx: number, charPx: number): PlaceholderSet {
  if (!(slotPx > 0) || !(charPx > 0)) return "none";
  const columns = Math.floor(slotPx / charPx + 0.01); // a hair of tolerance for sub-pixel rounding
  if (columns >= LONG_PLACEHOLDER_CHARS) return "long";
  if (columns >= SHORT_PLACEHOLDER_CHARS) return "short";
  return "none";
}
