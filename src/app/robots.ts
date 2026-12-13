import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Crawlers may index the page but never call the API: a crawler rendering shared ?mint= links would
// otherwise spend the CoinGecko and RPC quotas.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
