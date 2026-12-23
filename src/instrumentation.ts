import type { Instrumentation } from "next";

// Runs once when a server instance starts. Starts Sentry (server only, and only when SENTRY_DSN is set), then
// checks the environment and logs what is wrong, by field name only, never a value. It never throws: a bad
// variable must not take the whole site down, and each route already fails safely on its own when the config it
// needs is missing.

export async function register(): Promise<void> {
  if (process.env.SENTRY_DSN) {
    const { initSentry } = await import("@/lib/observability/init");
    initSentry();
  }
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkEnv } = await import("@/lib/env");
  const { errors, warnings } = checkEnv(process.env);
  for (const message of errors) console.error(`[env] ${message}`);
  for (const message of warnings) console.warn(`[env] ${message}`);
}

/** Errors Next.js catches while rendering a page or running a route. A no-op without SENTRY_DSN. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!process.env.SENTRY_DSN) return;
  const { captureRequestError } = await import("@sentry/nextjs");
  captureRequestError(error, request, context);
};
