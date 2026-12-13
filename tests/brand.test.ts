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
