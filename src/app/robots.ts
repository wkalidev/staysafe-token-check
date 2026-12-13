import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Crawlers may index the page but never call the API: a crawler rendering shared ?mint= links would
// otherwise spend the CoinGecko and RPC quotas. The one exception is the report share image, which only reads the
// feed store; link previews (X follows robots.txt) need it. The longer, more specific rule wins.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/api/report-image"], disallow: "/api/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
