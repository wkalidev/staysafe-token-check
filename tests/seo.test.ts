import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { config } from "@/proxy";

describe("robots and sitemap", () => {
  it("lets crawlers index the page but keeps them off the API, except the report share image", () => {
    expect(robots()).toEqual({
      rules: { userAgent: "*", allow: ["/", "/api/report-image"], disallow: "/api/" },
      sitemap: "https://check.wkalidev.com/sitemap.xml",
      host: "https://check.wkalidev.com",
    });
  });

  it("lists the canonical home page and the privacy page", () => {
    expect(sitemap().map((e) => e.url)).toEqual(["https://check.wkalidev.com", "https://check.wkalidev.com/privacy"]);
  });

  it("serves both files without the CSP proxy", () => {
    const re = new RegExp(`^${config.matcher[0]!.source}$`);
    expect(re.test("/robots.txt")).toBe(false);
    expect(re.test("/sitemap.xml")).toBe(false);
  });
});
