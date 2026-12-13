import type { NextRequest } from "next/server";
import { ATTRIBUTION, NO_STORE, errorKind, rateLimitResponse } from "@/lib/api/check";
import { getFreshPoolMints, pickFreshMint } from "@/lib/coingecko/new-pools";

// Returns the base token mint of a recent Solana pool with some liquidity and volume, for the
// "Fresh pool" chip; the client then runs the normal /api/check on it. Shares /api/check's per-IP
// rate limit. The new-pools list itself is cached for 60s (getFreshPoolMints).

const ALLOW = { Allow: "GET" };

export async function GET(request: NextRequest): Promise<Response> {
  const limited = rateLimitResponse(request.headers);
  if (limited) return limited;

  // A random pick per request: never stored by a browser or the CDN.
  try {
    const mint = pickFreshMint(await getFreshPoolMints());
    if (!mint) return Response.json({ error: "No fresh pool right now." }, { status: 404, headers: NO_STORE });
    return Response.json({ mint, attribution: ATTRIBUTION }, { headers: NO_STORE });
  } catch (err) {
    // Kind only, as in /api/check.
    console.error("[api/fresh-pool] lookup failed", { kind: errorKind(err) });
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
