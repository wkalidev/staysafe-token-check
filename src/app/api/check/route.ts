import { after, type NextRequest } from "next/server";
import { NO_STORE, checkCacheHeaders, errorKind, parseCheckQuery, rateLimitResponse, toCheckResponse } from "@/lib/api/check";
import { feedItemFromCheck } from "@/lib/feed/item";
import { getFeedRecorder } from "@/lib/feed/store";
import { checkToken } from "@/lib/score/check";

// The handler runs on the default Node.js runtime and is dynamic because it reads the request.
// A finished check is cached by the CDN per URL (per mint) for as long as checkToken's own 60s/15s cache;
// errors and rate limits are never stored.

const ALLOW = { Allow: "GET" };

export async function GET(request: NextRequest): Promise<Response> {
  const limited = rateLimitResponse(request.headers);
  if (limited) return limited;

  const mint = parseCheckQuery(request.nextUrl.searchParams);
  if (!mint) {
    return Response.json({ error: "Invalid or missing mint address." }, { status: 400, headers: NO_STORE });
  }

  try {
    const check = await checkToken(mint);
    // After the response: the live feed records the verdict (mint, name, verdict, reasons; never who asked).
    const item = feedItemFromCheck(check, "check");
    if (item) after(() => getFeedRecorder().record([item]));
    return Response.json(toCheckResponse(check), { headers: checkCacheHeaders(check) });
  } catch (err) {
    // Kind only: messages can quote the RPC URL, which may embed a provider key.
    console.error("[api/check] check failed", { kind: errorKind(err) });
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
