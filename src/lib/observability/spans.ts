import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import * as Sentry from "@sentry/nextjs";

// The spans behind Sentry's agent monitoring, following its manual instrumentation conventions
// (gen_ai.invoke_agent > gen_ai.chat, gen_ai.execute_tool). Metadata only: names, counts, durations, error kinds.
// Prompts, answers, tool arguments and results, Telegram ids, usernames and message text are never set.
// Without SENTRY_DSN every call here just runs its callback.
//
// Our own attributes start with "staysafe.".

type Attributes = Record<string, string | number | boolean | undefined>;
type ErrorKind = (err: unknown) => string;

const SPAN_ERROR = 2; // OpenTelemetry's ERROR status code

type Agent = { name: string; span: Sentry.Span; modelCalls: number };
const currentAgent = new AsyncLocalStorage<Agent>();

/** Runs `fn` in a span. A failure is marked with its kind only (messages can quote a URL or key) and rethrown. */
function traced<T>(
  op: string,
  name: string,
  attributes: Attributes,
  kindOf: ErrorKind,
  fn: (span: Sentry.Span) => Promise<T>,
): Promise<T> {
  return Sentry.startSpan({ op, name, attributes }, async (span) => {
    try {
      return await fn(span);
    } catch (err) {
      const kind = kindOf(err);
      span.setAttribute("error.type", kind);
      span.setStatus({ code: SPAN_ERROR, message: kind });
      throw err;
    }
  });
}

const agentName = (): Attributes => ({ "gen_ai.agent.name": currentAgent.getStore()?.name });

/** One agent run. Spans created inside it carry the agent's name; annotateAgent() adds to it. */
export function agentSpan<T>(name: string, attributes: Attributes, kindOf: ErrorKind, fn: () => Promise<T>): Promise<T> {
  const all = { "gen_ai.operation.name": "invoke_agent", "gen_ai.agent.name": name, ...attributes };
  return traced("gen_ai.invoke_agent", `invoke_agent ${name}`, all, kindOf, (span) =>
    currentAgent.run({ name, span, modelCalls: 0 }, fn),
  );
}

/** Without undefined values: Sentry would delete an attribute set earlier. */
function defined(attributes: Attributes): Attributes {
  return Object.fromEntries(Object.entries(attributes).filter(([, value]) => value !== undefined));
}

/** Adds attributes to the current agent run's span. Ignored outside a run. */
export function annotateAgent(attributes: Attributes): void {
  currentAgent.getStore()?.span.setAttributes(defined(attributes));
}

/** Adds attributes to whichever span is running now. Ignored when there is none. */
export function annotateSpan(attributes: Attributes): void {
  Sentry.getActiveSpan()?.setAttributes(defined(attributes));
}

const toolAttributes = (name: string, attributes: Attributes): Attributes => ({
  "gen_ai.operation.name": "execute_tool",
  "gen_ai.tool.name": name,
  ...agentName(),
  ...attributes,
});

/** One step of an agent run that is not a model call. */
export function toolSpan<T>(name: string, attributes: Attributes, kindOf: ErrorKind, fn: () => Promise<T>): Promise<T> {
  return traced("gen_ai.execute_tool", `execute_tool ${name}`, toolAttributes(name, attributes), kindOf, fn);
}

/** toolSpan for a synchronous step that cannot fail; `describe` turns its result into attributes. */
export function toolSpanSync<T>(name: string, fn: () => T, describe: (result: T) => Attributes = () => ({})): T {
  return Sentry.startSpan(
    { op: "gen_ai.execute_tool", name: `execute_tool ${name}`, attributes: toolAttributes(name, {}) },
    (span) => {
      const result = fn();
      span.setAttributes(describe(result));
      return result;
    },
  );
}

/** One request to a data provider. `name` must not contain an address, a query or a host. */
export function requestSpan<T>(name: string, attributes: Attributes, kindOf: ErrorKind, fn: () => Promise<T>): Promise<T> {
  return traced("http.client", name, attributes, kindOf, fn);
}

export type ModelRequest = { provider: string; model: string; temperature: number; maxTokens: number; reasoning?: string };

/** The provider's own rate limits, as reported in its response headers. */
export type RateLimitInfo = {
  limitRequests?: number;
  remainingRequests?: number;
  resetRequests?: string;
  limitTokens?: number;
  remainingTokens?: number;
  resetTokens?: string;
  retryAfterSeconds?: number;
  /** Which limit was hit, e.g. "requests_per_day". Only on a refused request. */
  hit?: string;
};

export type ModelResponse = {
  status?: number;
  rateLimit?: RateLimitInfo;
  id?: string;
  model?: string;
  finishReason?: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cachedTokens?: number;
  reasoningTokens?: number;
};

/** One model request. `fn` reports what came back through `record`: metadata, never the text. */
export function modelSpan<T>(
  request: ModelRequest,
  attributes: Attributes,
  kindOf: ErrorKind,
  fn: (record: (response: ModelResponse) => void) => Promise<T>,
): Promise<T> {
  const agent = currentAgent.getStore();
  const attempt = agent ? ++agent.modelCalls : 1;
  const all: Attributes = {
    "gen_ai.operation.name": "chat",
    "gen_ai.provider.name": request.provider,
    "gen_ai.request.model": request.model,
    "gen_ai.request.temperature": request.temperature,
    "gen_ai.request.max_tokens": request.maxTokens,
    "gen_ai.request.reasoning.level": request.reasoning,
    // Required by the conventions; replaced by the exact model once the provider names it.
    "gen_ai.response.model": request.model,
    ...agentName(),
    "staysafe.llm.attempt": attempt,
    ...attributes,
  };
  return traced("gen_ai.chat", `chat ${request.model}`, all, kindOf, (span) =>
    fn((r) =>
      span.setAttributes(defined({
        "http.response.status_code": r.status,
        "staysafe.ratelimit.limit_requests": r.rateLimit?.limitRequests,
        "staysafe.ratelimit.remaining_requests": r.rateLimit?.remainingRequests,
        "staysafe.ratelimit.reset_requests": r.rateLimit?.resetRequests,
        "staysafe.ratelimit.limit_tokens": r.rateLimit?.limitTokens,
        "staysafe.ratelimit.remaining_tokens": r.rateLimit?.remainingTokens,
        "staysafe.ratelimit.reset_tokens": r.rateLimit?.resetTokens,
        "staysafe.ratelimit.retry_after": r.rateLimit?.retryAfterSeconds,
        "staysafe.ratelimit.hit": r.rateLimit?.hit,
        "gen_ai.response.id": r.id,
        "gen_ai.response.model": r.model ?? request.model,
        "gen_ai.response.finish_reasons": r.finishReason === undefined ? undefined : JSON.stringify([r.finishReason]),
        "gen_ai.usage.input_tokens": r.inputTokens,
        "gen_ai.usage.output_tokens": r.outputTokens,
        "gen_ai.usage.total_tokens": r.totalTokens,
        "gen_ai.usage.cache_read.input_tokens": r.cachedTokens,
        "gen_ai.usage.reasoning.output_tokens": r.reasoningTokens,
      })),
    ),
  );
}

/**
 * Reports a failure as a Sentry issue. The original error is never sent, only where it happened and its kind:
 * messages can quote the RPC URL or the bot API URL, which carry keys.
 */
export function reportError(where: string, kind: string, level: "error" | "warning" = "error"): void {
  const error = new Error(`${where}: ${kind}`);
  error.name = "StaySafeError";
  const agent = currentAgent.getStore()?.name;
  Sentry.captureException(error, {
    level,
    fingerprint: [where, kind],
    tags: { where, error_kind: kind, ...(agent ? { agent } : {}) },
  });
}
