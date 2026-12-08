import type { NextRequest } from "next/server";
import { checkRateLimiter, clientIp, errorKind, parseCheckQuery, toCheckResponse } from "@/lib/api/check";
import { checkToken } from "@/lib/score/check";

// No `runtime` or `dynamic` export: with cacheComponents enabled, Next 16 rejects both.
// The handler runs on the default Node.js runtime and is dynamic because it reads the request.
// Responses get no extra caching headers; checkToken's 60s/15s per-mint cache is the only cache.

const ALLOW = { Allow: "GET" };

export async function GET(request: NextRequest): Promise<Response> {
  const limited = checkRateLimiter.check(clientIp(request.headers));
  if (!limited.ok) {
    return Response.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } },
    );
  }

  const mint = parseCheckQuery(request.nextUrl.searchParams);
  if (!mint) {
    return Response.json({ error: "Invalid or missing mint address." }, { status: 400 });
  }

  try {
    const check = await checkToken(mint);
    return Response.json(toCheckResponse(check));
  } catch (err) {
    // Kind only: messages can quote the RPC URL, which may embed a provider key.
    console.error("[api/check] check failed", { kind: errorKind(err) });
    return Response.json({ error: "Something went wrong. Try again later." }, { status: 500 });
  }
}

function methodNotAllowed(): Response {
  return Response.json({ error: "Method not allowed." }, { status: 405, headers: ALLOW });
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
