import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Constant-time comparison of the X-Telegram-Bot-Api-Secret-Token header with our secret.
 * Both sides are hashed first so the comparison takes the same time whatever the lengths.
 */
export function secretTokenMatches(received: string | null, expected: string): boolean {
  if (received === null || expected.length === 0) return false;
  const a = createHash("sha256").update(received, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}
