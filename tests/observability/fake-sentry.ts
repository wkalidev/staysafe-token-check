import { vi } from "vitest";

// Stand-in for @sentry/nextjs: records spans (with their parent) and captured errors, sends nothing.

export type FakeSpan = {
  op?: string;
  name: string;
  parent: FakeSpan | null;
  attributes: Record<string, unknown>;
  status?: { code: number; message?: string };
};

type StartOptions = { op?: string; name: string; attributes?: Record<string, unknown> };

export async function createFakeSentry() {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  const active = new AsyncLocalStorage<FakeSpan & { handle: unknown }>();
  const spans: FakeSpan[] = [];

  function startSpan<T>(options: StartOptions, fn: (span: unknown) => T): T {
    const span: FakeSpan = { op: options.op, name: options.name, parent: active.getStore() ?? null, attributes: {} };
    const setAttributes = (attributes: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(attributes)) {
        // Like the real SDK: undefined removes an attribute.
        if (value === undefined) delete span.attributes[key];
        else span.attributes[key] = value;
      }
    };
    setAttributes(options.attributes ?? {});
    const handle = {
      setAttributes,
      setAttribute: (key: string, value: unknown) => setAttributes({ [key]: value }),
      setStatus: (status: FakeSpan["status"]) => {
        span.status = status;
      },
    };
    spans.push(span);
    // The stored object is the span itself, so a child's `parent` can be compared by identity.
    return active.run(Object.assign(span, { handle }), () => fn(handle));
  }

  return {
    spans,
    startSpan: vi.fn(startSpan),
    getActiveSpan: () => active.getStore()?.handle,
    captureException: vi.fn(),
    captureRequestError: vi.fn(),
    init: vi.fn(),
  };
}

export type FakeSentry = Awaited<ReturnType<typeof createFakeSentry>>;
