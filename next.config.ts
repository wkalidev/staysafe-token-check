import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/lib/security/headers";

// Security: no cacheComponents / partial prerendering. The page carries a per-request CSP nonce (src/proxy.ts),
// which a prerendered shell cannot have, so pages render per request. See AUDIT.md, "Trade-offs".
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Production source maps stay private (they are not needed to run the app).
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: "/:path*", headers: [...SECURITY_HEADERS] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
