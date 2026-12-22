import type { NextRequest } from "next/server";
import type { Update } from "grammy/types";
import { z } from "zod";
import { errorKind } from "@/lib/api/check";
import { getEnv } from "@/lib/env";
import { reportError } from "@/lib/observability/spans";
import { getBot, handleUpdateSafely } from "@/lib/telegram/bot";
import { MAX_UPDATE_BYTES } from "@/lib/telegram/limits";
import { secretTokenMatches } from "@/lib/telegram/secret";

// Telegram webhook. Telegram sends every update as a POST carrying the secret we registered with
// setWebhook (scripts/set-webhook.ts) in X-Telegram-Bot-Api-Secret-Token; anything else is refused.
// Without the bot variables the route answers 404 and the rest of the app is unaffected.

const SECRET_HEADER = "x-telegram-bot-api-secret-token";
const ALLOW = { Allow: "POST" };

// Only the envelope is checked here; grammY reads the fields it needs and ignores unknown updates.
const UpdateSchema = z.looseObject({ update_id: z.number().int().nonnegative() });

export async function POST(request: NextRequest): Promise<Response> {
  const env = getEnv();
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  if (!secretTokenMatches(request.headers.get(SECRET_HEADER), env.TELEGRAM_WEBHOOK_SECRET)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPDATE_BYTES) {
    return Response.json({ error: "Update too large." }, { status: 413 });
  }
  let body: unknown;
  try {
    // The declared length can be missing or wrong: the body itself is measured too.
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_UPDATE_BYTES) {
      return Response.json({ error: "Update too large." }, { status: 413 });
    }
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid update." }, { status: 400 });
  }
  const parsed = UpdateSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid update." }, { status: 400 });

  const ready = getBot();
  if (!ready) return Response.json({ error: "Not found." }, { status: 404 });
  try {
    await handleUpdateSafely(await ready, parsed.data as unknown as Update);
  } catch (err) {
    // Bot start-up (getMe) failed. Kind only: never the token or URLs.
    console.error("[api/telegram] bot unavailable", { kind: errorKind(err) });
    reportError("telegram.start", errorKind(err));
    // 500 makes Telegram retry this update later.
    return Response.json({ error: "Unavailable." }, { status: 500 });
  }
  // Handled, or failed and logged: either way Telegram must not resend it.
  return Response.json({ ok: true });
}

function methodNotAllowed(): Response {
  return Response.json({ error: "Method not allowed." }, { status: 405, headers: ALLOW });
}

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
