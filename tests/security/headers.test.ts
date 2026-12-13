import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { config, proxy } from "@/proxy";
import { SECURITY_HEADERS, buildCsp, createNonce } from "@/lib/security/headers";

// Security F5: HTTP security headers and a nonce-based Content-Security-Policy.

const directive = (csp: string, name: string) =>
  csp
    .split("; ")
    .find((d) => d.split(" ")[0] === name)
    ?.split(" ")
    .slice(1) ?? null;

describe("buildCsp (production)", () => {
  const csp = buildCsp("abc123==");

  it("scripts run only with the nonce: no unsafe-inline, no unsafe-eval", () => {
    expect(directive(csp, "script-src")).toEqual(["'self'", "'nonce-abc123=='", "'strict-dynamic'"]);
    expect(csp).not.toContain("unsafe-eval");
    expect(directive(csp, "script-src")).not.toContain("'unsafe-inline'");
    expect(directive(csp, "style-src")).toEqual(["'self'", "'nonce-abc123=='"]);
  });

  it.each([
    ["default-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
    ["form-action", ["'self'"]],
    ["connect-src", ["'self'"]],
    ["upgrade-insecure-requests", []],
  ])("%s is %j", (name, values) => {
    expect(directive(csp, name)).toEqual(values);
  });

  it("development adds only what dev tooling needs", () => {
    const dev = buildCsp("n", { dev: true });
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev, "connect-src")).toContain("ws:");
  });
});

describe("createNonce", () => {
  it("is 128 random bits, different every time", () => {
    const nonces = new Set(Array.from({ length: 50 }, createNonce));
    expect(nonces.size).toBe(50);
    for (const n of nonces) expect(atob(n)).toHaveLength(16);
  });
});

describe("proxy", () => {
  it("sets a fresh CSP nonce on every page response and passes it to rendering", () => {
    const a = proxy(new NextRequest("https://check.test/"));
    const b = proxy(new NextRequest("https://check.test/"));
    const cspA = a.headers.get("Content-Security-Policy") ?? "";
    expect(cspA).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]{24}' 'strict-dynamic'/);
    expect(cspA).not.toBe(b.headers.get("Content-Security-Policy"));
    // NextResponse.next({ request: { headers } }) forwards overridden request headers this way.
    expect(a.headers.get("x-middleware-request-x-nonce")).toBe(/'nonce-([^']+)'/.exec(cspA)?.[1]);
  });

  it("does not run on API routes or static files", () => {
    const re = new RegExp(`^${config.matcher[0]!.source}$`);
    expect(re.test("/")).toBe(true);
    for (const path of ["/api/check", "/_next/static/x.js", "/brand/solana.svg", "/opengraph-image"]) {
      expect(re.test(path), path).toBe(false);
    }
  });
});

describe("static security headers on every response", () => {
  const byKey = Object.fromEntries(SECURITY_HEADERS.map((h) => [h.key, h.value]));

  it("has the expected values", () => {
    expect(byKey["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains; preload");
    expect(byKey["X-Content-Type-Options"]).toBe("nosniff");
    expect(byKey["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(byKey["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(byKey["X-Frame-Options"]).toBe("DENY");
    expect(byKey["Permissions-Policy"]).toMatch(/camera=\(\).*geolocation=\(\).*microphone=\(\).*payment=\(\)/);
  });

  it("next.config applies them to every path and hides the framework banner", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toEqual([{ source: "/:path*", headers: [...SECURITY_HEADERS] }]);
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
