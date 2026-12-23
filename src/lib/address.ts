// Accepts only a valid base58 Solana address (exactly 32 bytes). Everything else is rejected.
// Dependency-free on purpose: this runs in the browser, and importing @solana/kit for one check added a large
// chunk to the page. tests/address.test.ts compares it with @solana/kit's isAddress.

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const INDEX = new Map([...ALPHABET].map((c, i) => [c, i]));

/** Number of bytes `value` decodes to as base58, or null if it holds a character outside the alphabet. */
function base58ByteLength(value: string): number | null {
  const bytes: number[] = [];
  for (const char of value) {
    const digit = INDEX.get(char);
    if (digit === undefined) return null;
    let carry = digit;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i]! * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let leadingZeros = 0;
  while (leadingZeros < value.length && value[leadingZeros] === "1") leadingZeros++;
  return bytes.length + leadingZeros;
}

export function parseMintAddress(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (value.length < 32 || value.length > 44) return null;
  return base58ByteLength(value) === 32 ? value : null;
}
