import { isAddress } from "@solana/kit";

// Accepts only a valid base58 Solana address (32 bytes). Everything else is rejected.
export function parseMintAddress(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (value.length < 32 || value.length > 44) return null;
  return isAddress(value) ? value : null;
}
