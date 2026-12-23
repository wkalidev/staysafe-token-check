import "server-only";
import type { ExhaustiveDataCollection, NodeOptions } from "@sentry/nextjs";
import { getSentryEnv, secretValues } from "@/lib/env";

// Sentry settings, shared by the Node.js and edge runtimes. Server only: there is no browser SDK, so the site's
// JavaScript and Content-Security-Policy are unchanged.
//
// Everything the SDK can collect on its own is off, and no default integration is installed: automatic HTTP spans
// would record outgoing URLs (the Telegram API path contains the bot token, the RPC URL can contain a provider key)
// and incoming bodies (what Telegram users write). What is sent is what ./spans.ts sets, plus Next.js's own
// request spans. redact() is a second barrier in case a secret or a full URL ever ends up in a string.

const URL_WITH_PATH = /\b(https?:\/\/)(?:[^\s/@"'<>]*@)?([^\s/?#"'<>)]+)[^\s"'<>)]*/gi;
const BOT_TOKEN = /\b\d{6,}:[A-Za-z0-9_-]{20,}/g;
const BEARER = /\bBearer\s+\S+/gi;

export type Redact = (text: string) => string;

/** Removes known secret values, bot tokens and bearer headers, and cuts every URL down to its host. */
export function createRedactor(secrets: readonly string[]): Redact {
  return (text) => {
    let out = text;
    for (const secret of secrets) out = out.replaceAll(secret, "[redacted]");
    return out.replace(BOT_TOKEN, "[redacted]").replace(BEARER, "Bearer [redacted]").replace(URL_WITH_PATH, "$1$2");
  };
}

/** Attributes that hold a request target: visitors' query strings are never kept. */
const isUrlAttribute = (key: string) => key.startsWith("url.") || key === "http.url" || key === "http.target";

function redactRecord<T extends Record<string, unknown>>(record: T, redact: Redact): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === "url.query") continue;
    if (typeof value !== "string") out[key] = value;
    else out[key] = redact(isUrlAttribute(key) ? (value.split("?")[0] ?? "") : value);
  }
  return out as T;
}

/** Next.js bookkeeping: many tiny spans, some of them traces of their own, that say nothing about the app. */
const NEXT_INTERNAL_SPANS =
  /^(load route module|resolve page components|prepare route module|start response|load instrumentation module|register instrumentation)$/;

type SentryOptions = Pick<
  NodeOptions,
  | "dsn"
  | "environment"
  | "tracesSampleRate"
  | "dataCollection"
  | "defaultIntegrations"
  | "enableRuntimeChannelInjection"
  | "ignoreSpans"
  | "tracePropagationTargets"
  | "maxBreadcrumbs"
  | "beforeSendSpan"
  | "beforeSend"
>;

/** Options for Sentry.init, or null when SENTRY_DSN is not set: Sentry is then never initialized. */
export function sentryOptions(source: Record<string, string | undefined> = process.env): SentryOptions | null {
  const env = getSentryEnv(source);
  if (!env) return null;
  const redact = createRedactor(secretValues(source));
  return {
    dsn: env.dsn,
    environment: env.environment,
    tracesSampleRate: 1.0,
    // SDK 11 replaced `sendDefaultPii: false` with this list, and collects most of it unless told not to.
    // `satisfies`: an SDK update that adds a category fails the type check until it is decided here.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: false, response: false },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    } satisfies ExhaustiveDataCollection,
    defaultIntegrations: false,
    // No hooks into other modules as they load: only the automatic integrations need them.
    enableRuntimeChannelInjection: false,
    ignoreSpans: [NEXT_INTERNAL_SPANS],
    // Never add trace headers to requests to CoinGecko, the RPC, Groq or Telegram.
    tracePropagationTargets: [],
    maxBreadcrumbs: 0,
    beforeSendSpan(span) {
      span.name = redact(span.name.split("?")[0] ?? "");
      span.attributes = redactRecord(span.attributes, redact);
      return span;
    },
    beforeSend(event) {
      delete event.request;
      delete event.user;
      delete event.breadcrumbs;
      delete event.extra;
      if (event.message) event.message = redact(event.message);
      if (event.transaction) event.transaction = redact(event.transaction);
      for (const exception of event.exception?.values ?? []) {
        if (exception.value) exception.value = redact(exception.value);
      }
      if (event.contexts?.nextjs) event.contexts.nextjs = redactRecord(event.contexts.nextjs, redact);
      return event;
    },
  };
}
