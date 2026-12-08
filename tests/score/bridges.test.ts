import { address, getProgramDerivedAddress } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { SIGNAL_EXPLANATIONS, explainSignal } from "@/lib/explain/content";
import { KNOWN_ASSETS, WORMHOLE, bridgeOf } from "@/lib/score/known-assets";
import { computeVerdict, evaluateRules, freezeAuthorityRule, mintAuthorityRule } from "@/lib/score/rules";
import { AUTHORITY, MINT, cleanMint } from "./factories";

const WORMHOLE_TOKEN_BRIDGE = "wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb";
const WORMHOLE_WBTC = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
const WORMHOLE_MINTS = KNOWN_ASSETS.flatMap((a) => a.official.filter((o) => o.bridge === WORMHOLE).map((o) => o.mint));
const BRIDGE_TEXT =
  "Mint authority held by the Wormhole bridge, which mints this token against deposits on another chain. You rely on the bridge's security.";

describe("Wormhole bridge authority", () => {
  it("is the Token Bridge's mint_signer PDA, derived here rather than copied", async () => {
    const [pda] = await getProgramDerivedAddress({ programAddress: address(WORMHOLE_TOKEN_BRIDGE), seeds: ["mint_signer"] });
    expect(WORMHOLE.mintAuthority).toBe(pda);
    expect(WORMHOLE.freezeAuthority).toBeNull();
    for (const source of WORMHOLE.sources) expect(source).toMatch(/^https:\/\//);
  });

  it("covers the Wormhole WBTC, WETH and WBNB mints", () => {
    expect(WORMHOLE_MINTS).toEqual([
      WORMHOLE_WBTC,
      "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
      "9gP2kCy3wA1ctvYWQk75guqXuHfrEomqydHLtcTCqiLa",
    ]);
  });
});

describe("mint authority on a bridged mint", () => {
  it("Wormhole WBTC with the bridge's own authority is info, and nothing else fires", () => {
    const mint = cleanMint({ mint: WORMHOLE_WBTC, mintAuthority: WORMHOLE.mintAuthority });
    expect(mintAuthorityRule(mint)).toEqual({
      id: "mint_authority_active",
      severity: "info",
      label: "Mint authority held by the Wormhole bridge",
      detail: BRIDGE_TEXT,
    });
    const signals = evaluateRules({ mint, market: null, holders: null });
    expect(computeVerdict(signals)).toBe("looks_ok");
  });

  it.each(WORMHOLE_MINTS)("%s passes with the bridge's authority", (m) => {
    expect(mintAuthorityRule(cleanMint({ mint: m, mintAuthority: WORMHOLE.mintAuthority }))?.severity).toBe("info");
  });

  it("the same mint with any other authority stays critical", () => {
    const signal = mintAuthorityRule(cleanMint({ mint: WORMHOLE_WBTC, mintAuthority: AUTHORITY }));
    expect(signal).toMatchObject({ severity: "critical", label: "Mint authority is active" });
  });

  it("an unknown token with an active authority stays critical, even when it is the bridge's account", () => {
    for (const authority of [AUTHORITY, WORMHOLE.mintAuthority]) {
      expect(mintAuthorityRule(cleanMint({ mint: MINT, mintAuthority: authority }))?.severity).toBe("critical");
    }
    expect(bridgeOf(MINT)).toBeNull();
  });
});

describe("freeze authority on a bridged mint", () => {
  it("stays critical on a Wormhole mint, because the bridge keeps none", () => {
    for (const authority of [AUTHORITY, WORMHOLE.mintAuthority]) {
      const signal = freezeAuthorityRule(cleanMint({ mint: WORMHOLE_WBTC, freezeAuthority: authority }));
      expect(signal).toMatchObject({ severity: "critical", label: "Freeze authority is active" });
    }
  });
});

describe("bridge explanation", () => {
  it("explains an info signal by the bridge, and keeps the usual text for a critical one", () => {
    const info = mintAuthorityRule(cleanMint({ mint: WORMHOLE_WBTC, mintAuthority: WORMHOLE.mintAuthority }))!;
    const text = explainSignal(info, WORMHOLE_WBTC);
    expect(text).toContain("Wormhole bridge");
    expect(text).toContain("You rely on the bridge's security");
    expect(text).not.toMatch(/\d|safe/i);

    const critical = mintAuthorityRule(cleanMint({ mint: WORMHOLE_WBTC, mintAuthority: AUTHORITY }))!;
    expect(explainSignal(critical, WORMHOLE_WBTC)).toBe(SIGNAL_EXPLANATIONS.mint_authority_active);
  });
});
