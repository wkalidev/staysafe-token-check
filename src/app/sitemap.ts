import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Per-token report links are not listed: they change by the minute and are for sharing, not search.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
