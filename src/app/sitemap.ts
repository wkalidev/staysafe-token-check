import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// One page. Per-token report links are not listed: they change by the minute and are for sharing, not search.
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL, changeFrequency: "weekly", priority: 1 }];
}
