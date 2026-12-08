import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SITE_URL, reportUrl } from "@/lib/site";
import { reportUrl as botReportUrl, SITE_URL as BOT_SITE_URL } from "@/lib/telegram/reply";

describe("site URL", () => {
  it("is the custom domain, used by the bot too", () => {
    expect(SITE_URL).toBe("https://check.wkalidev.com");
    expect(BOT_SITE_URL).toBe(SITE_URL);
    expect(botReportUrl).toBe(reportUrl);
  });

  it("builds report links on the custom domain, with the mint encoded", () => {
    expect(reportUrl("So11111111111111111111111111111111111111112")).toBe(
      "https://check.wkalidev.com/?mint=So11111111111111111111111111111111111111112",
    );
    expect(reportUrl("a&b=c")).toBe("https://check.wkalidev.com/?mint=a%26b%3Dc");
  });

  it("is written in one place only", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    walk("src");
    const withUrl = files.filter((f) => /check\.wkalidev\.com|staysafe-token-check\.vercel\.app/.test(readFileSync(f, "utf8")));
    expect(withUrl.map((f) => f.replace(/\\/g, "/"))).toEqual(["src/lib/site.ts"]);
  });
});
