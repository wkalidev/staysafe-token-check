import { vi } from "vitest";

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

type Handler = (url: URL, init: RequestInit | undefined) => Response | Promise<Response>;

/** Replaces global fetch for the current test. Unstubbed automatically (unstubGlobals). */
export function mockFetch(handler: Handler) {
  const fn = vi.fn((input: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(handler(new URL(input instanceof Request ? input.url : String(input)), init)),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

/** Fake RPC request: `{ send }` resolving to `result`, or rejecting when given an Error. */
export function rpcRequest(result: unknown) {
  return {
    send: () => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)),
  };
}
