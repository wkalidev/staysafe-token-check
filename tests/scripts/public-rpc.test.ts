import { describe, expect, it } from "vitest";
import { isPublicSolanaRpc } from "../../scripts/public-rpc.mjs";

describe("isPublicSolanaRpc", () => {
  it("accepts the public mainnet endpoint", () => {
    expect(isPublicSolanaRpc("https://api.mainnet-beta.solana.com")).toBe(true);
    expect(isPublicSolanaRpc("https://api.mainnet-beta.solana.com/")).toBe(true);
    expect(isPublicSolanaRpc("https://API.Mainnet-Beta.Solana.com/")).toBe(true);
  });

  it("rejects bypass attempts, so their value is still scanned as a secret", () => {
    for (const value of [
      "https://api.mainnet-beta.solana.com.attacker.io/?api-key=secret",
      "https://attacker.io/?api.mainnet-beta.solana.com",
      "https://attacker.io/api.mainnet-beta.solana.com",
      "https://api.mainnet-beta.solana.com@attacker.io/",
      "https://user:pass@api.mainnet-beta.solana.com/",
      "https://evil-api.mainnet-beta.solana.com/",
      "https://api.mainnet-beta.solana.com.example.com.attacker.io",
      "https://api.mainnet-beta.solana.com:8443/",
      "https://api.mainnet-beta.solana.com/?api-key=secret",
      "http://api.mainnet-beta.solana.com/",
      "https://mainnet.helius-rpc.com/?api-key=secret",
      "api.mainnet-beta.solana.com",
      "not a url",
    ]) {
      expect(isPublicSolanaRpc(value), value).toBe(false);
    }
  });
});
