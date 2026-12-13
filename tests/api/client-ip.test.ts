import { describe, expect, it } from "vitest";
import { clientIp } from "@/lib/api/check";

// Red-team finding: the per-IP limit keyed on the first X-Forwarded-For entry, which a client can choose
// on hosts that pass the header through. The headers Vercel sets itself now come first.
describe("clientIp", () => {
  const h = (init: Record<string, string>) => new Headers(init);

  it("prefers the platform's own header over a client-sent X-Forwarded-For", () => {
    expect(
      clientIp(h({ "x-forwarded-for": "10.0.0.1, 203.0.113.5", "x-vercel-forwarded-for": "203.0.113.5" })),
    ).toBe("203.0.113.5");
    expect(clientIp(h({ "x-forwarded-for": "10.0.0.1", "x-real-ip": "203.0.113.6" }))).toBe("203.0.113.6");
  });

  it("falls back to the first X-Forwarded-For entry, then to one shared bucket", () => {
    expect(clientIp(h({ "x-forwarded-for": " 198.51.100.7 , 10.0.0.1" }))).toBe("198.51.100.7");
    expect(clientIp(h({}))).toBe("unknown");
  });
});
