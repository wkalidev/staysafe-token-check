import { describe, expect, it } from "vitest";
import { extensionRules } from "@/lib/score/extensions";
import { computeVerdict, evaluateRules } from "@/lib/score/rules";
import type { MintSecurity } from "@/lib/solana/mint";
import { cgHolders, cleanMint, healthyMarket } from "./factories";

// Security F3: Token-2022 extensions a creator can turn against holders. Every one of these used to read
// "No major red flags" when the rest of the token looked healthy.

const t22 = (overrides: Partial<MintSecurity>): MintSecurity =>
  cleanMint({ tokenProgram: "spl-token-2022", isToken2022: true, ...overrides });

const verdictFor = (mint: MintSecurity) =>
  computeVerdict(evaluateRules({ mint, market: healthyMarket(), holders: cgHolders(20) }));

describe("extensionRules", () => {
  it("ignores SPL Token mints and harmless Token-2022 extensions", () => {
    expect(extensionRules(cleanMint({ extensions: ["nonTransferable"] }))).toEqual([]);
    expect(extensionRules(t22({ extensions: ["metadataPointer", "tokenMetadata", "groupPointer"] }))).toEqual([]);
    expect(verdictFor(t22({ extensions: ["metadataPointer", "tokenMetadata"] }))).toBe("looks_ok");
  });

  it.each<[string, Partial<MintSecurity>, string]>([
    ["default state frozen", { extensions: ["defaultAccountState"], defaultAccountState: "frozen" }, "default_frozen"],
    ["default state unreadable", { extensions: ["defaultAccountState"], defaultAccountState: "unreadable" }, "default_frozen"],
    ["non-transferable", { extensions: ["nonTransferable"] }, "non_transferable"],
    ["pausable", { extensions: ["pausableConfig"], paused: false }, "pausable"],
    ["paused right now", { extensions: ["pausableConfig"], paused: true }, "pausable"],
  ])("%s is critical, so high risk even on an otherwise healthy token", (_, overrides, id) => {
    const mint = t22(overrides);
    expect(extensionRules(mint)).toEqual([expect.objectContaining({ id, severity: "critical" })]);
    expect(verdictFor(mint)).toBe("high_risk");
  });

  it("a default state of 'initialized' is not flagged", () => {
    expect(extensionRules(t22({ extensions: ["defaultAccountState"], defaultAccountState: "initialized" }))).toEqual([]);
  });

  it("says when transfers are paused right now", () => {
    const [signal] = extensionRules(t22({ extensions: ["pausableConfig"], paused: true }));
    expect(signal?.label).toBe("Transfers are paused right now");
  });

  it.each([
    ["confidentialTransferMint", "confidential_transfers"],
    ["interestBearingConfig", "ui_amount_authority"],
    ["scaledUiAmountConfig", "ui_amount_authority"],
  ])("%s is a warning", (extension, id) => {
    expect(extensionRules(t22({ extensions: [extension] }))).toEqual([expect.objectContaining({ id, severity: "warn" })]);
  });

  it("mint close authority is info only", () => {
    expect(extensionRules(t22({ extensions: ["mintCloseAuthority"] }))).toEqual([
      expect.objectContaining({ id: "mint_close_authority", severity: "info" }),
    ]);
  });

  it("an extension we do not know keeps the verdict off green on its own (fail closed)", () => {
    const mint = t22({ extensions: ["someFutureExtension", "unparseableExtension"] });
    const signals = extensionRules(mint);
    expect(signals).toEqual([expect.objectContaining({ id: "unknown_extension", severity: "warn" })]);
    expect(signals[0]?.label).toContain("someFutureExtension");
    expect(verdictFor(mint)).toBe("caution");
  });

  it("a regulated issuer's extensions are reported as info", () => {
    const pyusd = t22({
      mint: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
      extensions: ["confidentialTransferMint", "pausableConfig"],
    });
    const signals = extensionRules(pyusd);
    expect(signals.map((s) => s.severity)).toEqual(["info", "info"]);
    expect(signals[0]?.detail).toContain("Paxos (regulated issuer)");
  });
});
