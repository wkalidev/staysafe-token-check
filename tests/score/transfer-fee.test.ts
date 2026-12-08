import { describe, expect, it } from "vitest";
import {
  computeVerdict,
  evaluateRules,
  transferFeeAuthorityRule,
  transferFeeRule,
} from "@/lib/score/rules";
import type { MintSecurity, TransferFee } from "@/lib/solana/mint";
import { formatTransferFee } from "@/lib/ui/format";
import { AUTHORITY, cleanMint, healthyMarket } from "./factories";

const PYUSD = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
const SUPPLY = "1000000000000000"; // 1e15 base units

function fee(overrides: Partial<TransferFee> = {}): TransferFee {
  return {
    olderBps: 0,
    newerBps: 0,
    newerEpoch: 700,
    olderMaximumFee: "1000000",
    newerMaximumFee: "1000000",
    configAuthority: null,
    ...overrides,
  };
}

function token2022(
  transferFee: TransferFee | null,
  overrides: Partial<MintSecurity> = {},
): MintSecurity {
  return cleanMint({
    tokenProgram: "spl-token-2022",
    isToken2022: true,
    supply: SUPPLY,
    extensions: transferFee ? ["transferFeeConfig"] : [],
    transferFee,
    ...overrides,
  });
}

describe("transferFeeRule", () => {
  it("is silent without the extension", () => {
    expect(transferFeeRule(token2022(null))).toBeNull();
    expect(transferFeeAuthorityRule(token2022(null))).toBeNull();
  });

  it("is silent for a 0% fee with no authority", () => {
    expect(transferFeeRule(token2022(fee()))).toBeNull();
    expect(transferFeeAuthorityRule(token2022(fee()))).toBeNull();
  });

  it("warns on a 1% fee", () => {
    expect(
      transferFeeRule(token2022(fee({ olderBps: 100, newerBps: 100 }))),
    ).toMatchObject({
      severity: "warn",
      label: "Transfer fee: 1% on every transfer",
    });
  });

  it("is critical at 10% (threshold 5%)", () => {
    expect(
      transferFeeRule(token2022(fee({ olderBps: 1000, newerBps: 1000 })))
        ?.severity,
    ).toBe("critical");
    expect(
      transferFeeRule(token2022(fee({ olderBps: 500, newerBps: 500 })))
        ?.severity,
    ).toBe("critical");
    expect(
      transferFeeRule(token2022(fee({ olderBps: 499, newerBps: 499 })))
        ?.severity,
    ).toBe("warn");
  });

  it("is critical when a higher fee is scheduled, even from 0%", () => {
    expect(
      transferFeeRule(
        token2022(fee({ olderBps: 0, newerBps: 100, newerEpoch: 812 })),
      ),
    ).toMatchObject({
      severity: "critical",
      label: "Transfer fee: rising from 0% to 1% (from epoch 812)",
    });
  });

  it("warns on a scheduled decrease using the higher fee", () => {
    expect(
      transferFeeRule(token2022(fee({ olderBps: 200, newerBps: 100 })))
        ?.severity,
    ).toBe("warn");
  });
});

describe("transferFeeAuthorityRule", () => {
  it("warns while a fee authority is set, naming it", () => {
    expect(
      transferFeeAuthorityRule(token2022(fee({ configAuthority: AUTHORITY }))),
    ).toMatchObject({
      severity: "warn",
      label: `The fee can still be changed by ${AUTHORITY}`,
    });
  });

  it("is critical when the max fee per transfer is at least 10% of supply", () => {
    const tenPct = fee({
      configAuthority: AUTHORITY,
      newerMaximumFee: "100000000000000",
    }); // 1e14 = 10% of 1e15
    expect(transferFeeAuthorityRule(token2022(tenPct))?.severity).toBe(
      "critical",
    );
    const u64Max = fee({
      configAuthority: AUTHORITY,
      olderMaximumFee: "18446744073709551615",
    });
    expect(transferFeeAuthorityRule(token2022(u64Max))?.severity).toBe(
      "critical",
    );
    const justBelow = fee({
      configAuthority: AUTHORITY,
      newerMaximumFee: "99999999999999",
    });
    expect(transferFeeAuthorityRule(token2022(justBelow))?.severity).toBe(
      "warn",
    );
  });

  it("feeds the verdict: authority + uncapped fee makes an otherwise clean token high risk", () => {
    const mint = token2022(
      fee({
        configAuthority: AUTHORITY,
        newerMaximumFee: "18446744073709551615",
      }),
    );
    expect(
      computeVerdict(
        evaluateRules({ mint, market: healthyMarket(), holders: null }),
      ),
    ).toBe("high_risk");
  });
});

describe("allowlisted regulated issuer (PYUSD)", () => {
  it("reports the same facts as info, naming Paxos", () => {
    const mint = token2022(
      fee({
        olderBps: 0,
        newerBps: 50,
        configAuthority: AUTHORITY,
        newerMaximumFee: "18446744073709551615",
      }),
      { mint: PYUSD },
    );
    expect(transferFeeRule(mint)).toMatchObject({
      severity: "info",
      label: "Transfer fee: rising from 0% to 0.5% (from epoch 700)",
    });
    expect(transferFeeRule(mint)?.detail).toContain("Paxos (regulated issuer)");
    expect(transferFeeAuthorityRule(mint)).toMatchObject({
      severity: "info",
      label: "The fee can still be changed by Paxos (regulated issuer)",
    });
  });

  it("live PYUSD config (0%, authority set) gives a single info signal", () => {
    const mint = token2022(
      fee({
        configAuthority: AUTHORITY,
        olderMaximumFee: "0",
        newerMaximumFee: "0",
      }),
      { mint: PYUSD },
    );
    expect(transferFeeRule(mint)).toBeNull();
    expect(transferFeeAuthorityRule(mint)?.severity).toBe("info");
  });
});

describe("formatTransferFee", () => {
  it.each([
    [fee(), "0%"],
    [fee({ olderBps: 100, newerBps: 100 }), "1%"],
    [fee({ olderBps: 100, newerBps: 250 }), "1% → 2.5%"],
    [
      fee({ olderBps: 50, newerBps: 50, configAuthority: AUTHORITY }),
      "0.5% (changeable)",
    ],
  ])("%j -> %s", (input, expected) => {
    expect(formatTransferFee(input)).toBe(expected);
  });
});
