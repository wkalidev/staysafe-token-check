// HTTP security headers. Pure and dependency-free: used by next.config.ts (static headers on every response)
// and by src/proxy.ts (the per-request Content-Security-Policy with its nonce).

/**
 * Content-Security-Policy for HTML pages. Scripts run only with this request's nonce ('strict-dynamic' lets
 * Next.js load its own chunks from them): no 'unsafe-inline' and no 'unsafe-eval' in production. Development
 * adds what React's dev tooling and hot reload need.
 *
 * style-src-attr 'unsafe-inline' allows style="" attributes only (React sets CSS variables through them for
 * staggered animations); they cannot run script. <style> and stylesheet elements still need the nonce or 'self'.
 */
export function buildCsp(nonce: string, { dev = false }: { dev?: boolean } = {}): string {
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    ["script-src", "'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    ["style-src", "'self'", ...(dev ? ["'unsafe-inline'"] : [`'nonce-${nonce}'`])],
    ["style-src-attr", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:"],
    ["font-src", "'self'"],
    // The browser only ever talks to this site's own API.
    ["connect-src", "'self'", ...(dev ? ["ws:"] : [])],
    ["manifest-src", "'self'"],
    ["worker-src", "'self'"],
    ["media-src", "'none'"],
    ["frame-src", "'none'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
    ...(dev ? [] : [["upgrade-insecure-requests"] as [string]]),
  ];
  return directives.map((d) => d.join(" ")).join("; ");
}

/** A fresh, unguessable nonce for one response (128 random bits, base64). */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/** Sent on every response, pages and API alike (next.config.ts headers()). */
export const SECURITY_HEADERS: readonly { key: string; value: string }[] = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  {
    key: "Permissions-Policy",
    // Only long-standing features: an unrecognised one logs a console warning on every page.
    value: [
      "accelerometer=()",
      "autoplay=()",
      "camera=()",
      "display-capture=()",
      "geolocation=()",
      "gyroscope=()",
      "magnetometer=()",
      "microphone=()",
      "midi=()",
      "payment=()",
      "publickey-credentials-get=()",
      "usb=()",
      "xr-spatial-tracking=()",
      // The "copy" buttons write to the clipboard from a click on this page only.
      "clipboard-write=(self)",
    ].join(", "),
  },
];
