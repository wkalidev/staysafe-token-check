import { describe, expect, it } from "vitest";
import { officialTokenForSymbol } from "@/lib/telegram/symbols";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const WSOL = "So11111111111111111111111111111111111111112";

describe("officialTokenForSymbol", () => {
  it.each([
    ["USDC", USDC],
    ["USDT", USDT],
    ["SOL", WSOL],
    ["wSOL", WSOL],
    ["usdc", USDC],
    [" $USDT\n", USDT],
    ["WSOL", WSOL],
  ])("%j is the official mint", (text, mint) => {
    expect(officialTokenForSymbol(text)?.mint).toBe(mint);
  });

  it.each(["BONK", "JUP", "BTC", "ETH", "USDC2", "USD", "UЅDC", "is USDC ok?", "USDC USDT", "$$USDC", "", "constructor"])(
    "%j is not mapped",
    (text) => {
      expect(officialTokenForSymbol(text)).toBeNull();
    },
  );
});
