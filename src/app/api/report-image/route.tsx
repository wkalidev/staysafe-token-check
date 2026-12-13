import type { NextRequest } from "next/server";
import { NO_STORE, parseCheckQuery } from "@/lib/api/check";
import { feedRateLimitResponse } from "@/lib/api/feed";
import { getFeedRecorder } from "@/lib/feed/store";
import { FALLBACK_IMAGE_CACHE, REPORT_IMAGE_CACHE, reportCard } from "@/lib/ui/report-card";
import { reportImage } from "@/app/_components/report-image";
import { socialCard } from "@/app/_components/social-card";

// The share image for a report link (?mint=). Reads the feed store only: it never runs a check and never calls
// CoinGecko or the RPC, so a crawler or a flood of links costs one store read each, behind the feed's rate limit.
// A token not in the feed gets the generic card. Token text was cleaned when stored and is drawn as text only.

const ALLOW = { Allow: "GET" };

export async function GET(request: NextRequest): Promise<Response> {
  const limited = feedRateLimitResponse(request.headers);
  if (limited) return limited;

  const mint = parseCheckQuery(request.nextUrl.searchParams);
  if (!mint) return Response.json({ error: "Invalid mint address." }, { status: 400, headers: NO_STORE });

  let item;
  try {
    item = (await getFeedRecorder().read()).find((i) => i.mint === mint);
  } catch {
    console.error("[api/report-image] read failed", { kind: "unexpected" });
    return socialCard({ "Cache-Control": FALLBACK_IMAGE_CACHE });
  }
  if (!item) return socialCard({ "Cache-Control": FALLBACK_IMAGE_CACHE });
  return reportImage(reportCard(item), { "Cache-Control": REPORT_IMAGE_CACHE });
}

function methodNotAllowed(): Response {
  return Response.json({ error: "Method not allowed." }, { status: 405, headers: { ...ALLOW, ...NO_STORE } });
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
