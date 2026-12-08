import { describe, expect, it } from "vitest";
import { parseMintAddress } from "./address";

describe("parseMintAddress", () => {
  it("accepts a real mint (USDC)", () => {
    expect(parseMintAddress("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).toBe(
      "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    );
  });
  it("trims spaces", () => {
    expect(parseMintAddress("  So11111111111111111111111111111111111111112 ")).toBe(
      "So11111111111111111111111111111111111111112",
    );
  });
  it("rejects junk", () => {
    expect(parseMintAddress("hello")).toBeNull();
    expect(parseMintAddress("0xDEAcDe6eC27Fd0cD972c1232C4f0d4171dda2357")).toBeNull();
    expect(parseMintAddress(42)).toBeNull();
    expect(parseMintAddress("<script>alert(1)</script>")).toBeNull();
  });
});
