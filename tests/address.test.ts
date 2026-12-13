import { isAddress } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { parseMintAddress } from "@/lib/address";

const VALID = [
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "11111111111111111111111111111111", // the system program: 32 zero bytes
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
];

describe("parseMintAddress", () => {
  it("accepts valid addresses, trimmed", () => {
    for (const a of VALID) expect(parseMintAddress(` ${a}\n`)).toBe(a);
  });

  it.each([
    ["too short", "So1111111111111111111111111111"],
    ["too long", "So11111111111111111111111111111111111111112222"],
    ["0, O, I and l are not base58", "So1111111111111111111111111111111111111111O"],
    ["decodes to 33 bytes", "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"],
    ["decodes to 31 bytes", "1111111111111111111111111111111"],
    ["html", "<script>alert(1)</script>xxxxxxxxxxxxxxxxxx"],
    ["not a string", 42],
  ])("rejects %s", (_case, input) => {
    expect(parseMintAddress(input)).toBeNull();
  });

  it("agrees with @solana/kit's isAddress on random strings", () => {
    const chars = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0OIl";
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let i = 0; i < 3000; i++) {
      const length = 32 + rand(13);
      const s = Array.from({ length }, () => chars[rand(rand(4) === 0 ? chars.length : 58)]).join("");
      expect(parseMintAddress(s) !== null, s).toBe(isAddress(s));
    }
  });
});
