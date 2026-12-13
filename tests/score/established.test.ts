import { describe, expect, it } from "vitest";
import { ESTABLISHED_TOKENS, establishedToken } from "@/lib/score/established";
import { computeVerdict, evaluateRules, holderConcentrationRule, mintAuthorityRule, type HolderInput } from "@/lib/score/rules";
import { AUTHORITY, cleanMint, healthyMarket } from "./factories";

const RAY = "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R";
const ORCA = "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE";
const ORCA_TREASURY = "GwH3Hiv5mACLX3ufTw1pFsrhSPon5tdw252DBs4Rx4PV";
const ORCA_STAKING_VAULT = "CSqKhyW1cpdyjheAx5HXx4ibcnYrzpL5JywEMAkZixBK";
const RAY_RESERVES = "8pFhUqCU7Fkxfg2DLytRDf7a9oK4XGtN92PrYwtVQc6G";
const RAY_BUYBACK = "DdHDoz94o2WJmD9myRobHCwtx1bESpHTd4SSPe6VEZaz";
const OTHER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const OTHER_2 = "4qD717qKoj3Sm8YfHMSR7tSKjWn5An817nArA6nGdcUR";

function snapshot(rows: [string, number][], extra: Partial<HolderInput> = {}): HolderInput {
  const share = rows.reduce((sum, [, p]) => sum + p, 0);
  return {
    source: "coingecko",
    top10Share: share,
    otherShare: share,
    ownersChecked: true,
    holders: rows.map(([address, percentage]) => ({ address, percentage, infrastructure: false })),
    ...extra,
  };
}

describe("verified established tokens", () => {
  it("keys every entry by a mint address and gives every documented account a source", () => {
    for (const [mint, token] of Object.entries(ESTABLISHED_TOKENS)) {
      expect(mint).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
      for (const wallet of [...token.wallets, ...(token.mintAuthority ? [token.mintAuthority] : [])]) {
        expect(wallet.address).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
        expect(wallet.source).toMatch(/^https:\/\//);
      }
    }
    expect(establishedToken("constructor")).toBeNull();
    expect(establishedToken("toString")).toBeNull();
  });

  it("reads ORCA's mint authority as info when it is exactly the documented treasury multisig", () => {
    const signal = mintAuthorityRule(cleanMint({ mint: ORCA, mintAuthority: ORCA_TREASURY }));
    expect(signal).toMatchObject({ severity: "info", label: "Mint authority held by the Orca treasury" });
    expect(signal?.detail).toContain("Community ORCA Treasury");
  });

  it("stays critical when ORCA's mint authority moves to any other account", () => {
    expect(mintAuthorityRule(cleanMint({ mint: ORCA, mintAuthority: AUTHORITY }))).toMatchObject({
      severity: "critical",
      label: "Mint authority is active",
    });
  });

  it("stays critical for a token outside the list, even one holding the same authority", () => {
    const lookalike = "So11111111111111111111111111111111111111112";
    expect(mintAuthorityRule(cleanMint({ mint: lookalike, mintAuthority: ORCA_TREASURY }))?.severity).toBe("critical");
  });

  it("explains RAY's concentration as Raydium's own wallets, as info", () => {
    const holders = snapshot([
      [RAY_RESERVES, 50.93],
      [RAY_BUYBACK, 16.09],
      [OTHER_2, 8.14],
      [OTHER, 2.88],
    ]);
    const signal = holderConcentrationRule(holders, RAY);
    expect(signal).toMatchObject({ severity: "info", label: "67.02% of supply sits in documented Raydium wallets" });
    expect(signal?.detail).toContain("The other top holders own 11.02%.");
    expect(
      computeVerdict(evaluateRules({ mint: cleanMint({ mint: RAY }), market: healthyMarket(), holders })),
    ).toBe("looks_ok");
  });

  it("reads RAY and ORCA as clear end to end with their documented holders and authority", () => {
    const orca = evaluateRules({
      mint: cleanMint({ mint: ORCA, mintAuthority: ORCA_TREASURY }),
      market: healthyMarket(),
      holders: snapshot([
        [ORCA_TREASURY, 18.93],
        [ORCA_STAKING_VAULT, 13.98],
        [OTHER, 8.41],
        [OTHER_2, 20.74],
      ]),
    });
    expect(orca.filter((s) => s.severity !== "info")).toEqual([]);
    expect(computeVerdict(orca)).toBe("looks_ok");
  });

  it("still flags concentration when undocumented wallets alone hold too much", () => {
    const signal = holderConcentrationRule(
      snapshot([
        [RAY_RESERVES, 20],
        [OTHER, 45],
        [OTHER_2, 20],
      ]),
      RAY,
    );
    expect(signal).toMatchObject({ severity: "critical", label: expect.stringContaining("Top 10 holders own 85%") });
  });

  it("never applies to a token outside the list, even with the same wallets on top", () => {
    const signal = holderConcentrationRule(
      snapshot([
        [RAY_RESERVES, 60],
        [RAY_BUYBACK, 25],
      ]),
      "So11111111111111111111111111111111111111112",
    );
    expect(signal?.severity).toBe("critical");
  });

  it("does not count an infrastructure row as a project wallet", () => {
    const holders = snapshot([
      [RAY_RESERVES, 30],
      [OTHER, 40],
    ]);
    const marked = { ...holders, holders: holders.holders!.map((h) => ({ ...h, infrastructure: true })) };
    expect(holderConcentrationRule(marked, RAY)?.severity).toBe("warn");
  });
});

describe("explanations for verified established tokens", () => {
  it("explains who holds the power instead of the generic warning", async () => {
    const { explainSignal } = await import("@/lib/explain/content");
    const mintText = explainSignal(
      { id: "mint_authority_active", severity: "info", label: "x", detail: "y" },
      ORCA,
    );
    expect(mintText).toContain("Orca governance");
    const holderText = explainSignal({ id: "holder_concentration", severity: "info", label: "x", detail: "y" }, RAY);
    expect(holderText).toContain("belong to Raydium itself");
    // A critical signal on a listed mint keeps its usual text.
    const critical = explainSignal({ id: "mint_authority_active", severity: "critical", label: "x", detail: "y" }, ORCA);
    expect(critical).not.toContain("Orca");
  });
});
