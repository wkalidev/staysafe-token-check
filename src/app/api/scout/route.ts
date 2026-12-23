import type { NextRequest } from "next/server";
import { getEnv } from "@/lib/env";
import { reportError } from "@/lib/observability/spans";
import { getScout, scoutErrorKind } from "@/lib/scout";
import { secretTokenMatches } from "@/lib/telegram/secret";

// Daily new-pool scout. Never public: Vercel Cron calls it with GET and "Authorization: Bearer
// <CRON_SECRET>" (vercel.json), and a manual run is a POST with the same header. Anything else is
// refused before any work is done. Without CRON_SECRET the route does not exist (404).
// A run is idempotent per UTC day (see src/lib/scout/run.ts): calling it again only reports
// "already_posted".

/** Up to twenty token checks, three at a time, plus one post: well under this. */
export const maxDuration = 120;

const ALLOW = { Allow: "GET, POST" };

function bearer(request: NextRequest): string | null {
  const header = request.headers.get("authorization");
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
}

async function run(request: NextRequest): Promise<Response> {
  const env = getEnv();
  if (!env.CRON_SECRET) return Response.json({ error: "Not found." }, { status: 404 });
  if (!secretTokenMatches(bearer(request), env.CRON_SECRET)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  const scout = getScout();
  if (!scout) return Response.json({ error: "Scout not configured." }, { status: 503 });
  try {
    return Response.json(await scout.run());
  } catch (err) {
    // Kind only: messages can quote the RPC URL or the bot API URL, which carry keys.
    console.error("[api/scout] run failed", { kind: scoutErrorKind(err) });
    reportError("scout.run", scoutErrorKind(err));
    return Response.json({ error: "Scout run failed." }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;

function methodNotAllowed(): Response {
  return Response.json({ error: "Method not allowed." }, { status: 405, headers: ALLOW });
}

export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
