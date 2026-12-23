import type { NextRequest } from "next/server";
import { NO_STORE } from "@/lib/api/check";
import { FEED_CACHE_HEADERS, feedRateLimitResponse, parseFeedQuery, toFeedResponse } from "@/lib/api/feed";
import { getFeedRecorder } from "@/lib/feed/store";

// Read-only live feed: recent verdicts from our own checks and the daily scout. No visitor input is stored or shown.
// Each page is cached by the CDN for 60s; errors and rate limits are never stored.

const ALLOW = { Allow: "GET" };

export async function GET(request: NextRequest): Promise<Response> {
  const limited = feedRateLimitResponse(request.headers);
  if (limited) return limited;

  const query = parseFeedQuery(request.nextUrl.searchParams);
  if (!query) return Response.json({ error: "Invalid feed query." }, { status: 400, headers: NO_STORE });

  try {
    const items = await getFeedRecorder().read();
    return Response.json(toFeedResponse(items, query, Date.now()), { headers: FEED_CACHE_HEADERS });
  } catch {
    console.error("[api/feed] read failed", { kind: "unexpected" });
    return Response.json({ error: "Something went wrong. Try again later." }, { status: 500, headers: NO_STORE });
  }
}

function methodNotAllowed(): Response {
  return Response.json({ error: "Method not allowed." }, { status: 405, headers: { ...ALLOW, ...NO_STORE } });
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
