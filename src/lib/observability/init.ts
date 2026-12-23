import "server-only";
import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./options";

/** Starts Sentry when SENTRY_DSN is set. Without it, every Sentry call in the app is a no-op. */
export function initSentry(source: Record<string, string | undefined> = process.env): boolean {
  const options = sentryOptions(source);
  if (!options) return false;
  try {
    Sentry.init(options);
    return true;
  } catch {
    // Observability must never stop the server from starting.
    console.error("[sentry] could not start");
    return false;
  }
}
