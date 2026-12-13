import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every text file under the given roots, skipping binaries. */
function files(root: string): string[] {
  return readdirSync(root).flatMap((name) => {
    const path = join(root, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx|md|mjs|css)$/.test(name) ? [path] : [];
  });
}

describe("brand spelling", () => {
  it('writes the sponsor as "CoinGecko" everywhere (UI, Telegram, OG images, docs)', () => {
    const offenders = [...files("src"), ...files("docs"), "README.md", "AUDIT.md", "SECURITY.md"].filter((f) =>
      /\bCoingecko\b|\bCOINGecko\b|\bCoin Gecko\b/.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});

describe("American English", () => {
  it("uses American spelling in the UI, the bot and the docs", () => {
    // aria-labelledby is the HTML attribute's own spelling and stays.
    const british =
      /\b(colours?|behaviours?|favourites?|honour\w*|centre[sd]?|labelled|labelling|unlabelled|cancelled|analys(e|ed|ing)|recognis\w+|summaris\w+|normalis\w+|initialis\w+|organis\w+|prioritis\w+|serialis\w+|customis\w+|optimis\w+|catalogue|licence|defence|grey|judgement)\b/i;
    const offenders = [...files("src"), ...files("docs"), "README.md", "AUDIT.md", "SECURITY.md"].flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .filter((line) => british.test(line.replace(/aria-labelledby|labelledby/g, "")))
        .map((line) => `${f}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});
