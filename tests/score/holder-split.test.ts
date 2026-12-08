// Holder concentration on real CoinGecko top holders (captured 2026-12-08), with the on-chain owners
// observed on mainnet the same day. Only CoinGecko's "LP" label and accounts owned by an allowlisted
// DEX/perps program count as infrastructure; wallets and unknown programs always count.
// wSOL owners: #2 Jupiter Perps (allowlisted), #5 and #9 unknown programs, #10 Orca Whirlpool (allowlisted).
// PYUSD owners: #10 an unknown program.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CoinGeckoTopHolders } from "@/lib/coingecko/market";
import { getTokenMarket } from "@/lib/coingecko/market";
import { checkToken, clearTokenCheckCache } from "@/lib/score/check";
import { getMintSecurity } from "@/lib/solana/mint";
import { getOwnerKinds, type OwnerKind } from "@/lib/solana/owners";
import { SolanaDataError } from "@/lib/solana/rpc";
import { holderShareSuffix } from "@/lib/ui/format";
import pyusdHolders from "../fixtures/coingecko/pyusd-top-holders.json";
import wsolHolders from "../fixtures/coingecko/wsol-top-holders.json";
import { cleanMint, healthyMarket } from "./factories";

vi.mock("@/lib/coingecko/market", () => ({ getTokenMarket: vi.fn() }));
vi.mock("@/lib/solana/mint", () => ({ getMintSecurity: vi.fn() }));
vi.mock("@/lib/solana/holders", () => ({ getTopHolders: vi.fn() }));
vi.mock("@/lib/solana/owners", () => ({ getOwnerKinds: vi.fn() }));

const WSOL = "So11111111111111111111111111111111111111112";
const PYUSD = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
const SCAM = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";

type Fixture = { data: { attributes: { holders: { rank: number; address: string; label: string | null; percentage: string }[] } } };

/** Same shaping as getTokenMarket's top holders step. */
function topHolders(f: Fixture): CoinGeckoTopHolders {
  const holders = f.data.attributes.holders.map((h) => ({ rank: h.rank, address: h.address, label: h.label, percentage: Number(h.percentage) }));
  const total = holders.reduce((acc, h) => acc + h.percentage, 0);
  return { holders, top10Share: Math.round(total * 10_000) / 10_000, lastUpdatedAt: null };
}

/** Owner kinds as getOwnerKinds reports them: the listed ranks are infrastructure, everyone else counts. */
function owners(f: Fixture, infrastructureRanks: number[]): Map<string, OwnerKind> {
  return new Map(
    f.data.attributes.holders.map((h) => [h.address, infrastructureRanks.includes(h.rank) ? "infrastructure" : "wallet"]),
  );
}

function setup(mint: string, holders: CoinGeckoTopHolders) {
  vi.mocked(getTokenMarket).mockResolvedValue(healthyMarket({ topHolders: holders }));
  vi.mocked(getMintSecurity).mockResolvedValue(cleanMint({ mint }));
}

beforeEach(() => {
  clearTokenCheckCache();
  vi.clearAllMocks();
});

describe("Wrapped SOL (2 LP labels, Jupiter Perps and Orca owners, 2 unknown programs)", () => {
  it("leaves out pools and known programs only: 59.18% total, 18% for other holders, no signal", async () => {
    setup(WSOL, topHolders(wsolHolders));
    vi.mocked(getOwnerKinds).mockResolvedValue(owners(wsolHolders, [2, 10]));
    const r = await checkToken(WSOL);

    expect(r.data.holders).toMatchObject({ source: "coingecko", top10Share: 59.1759, otherShare: 18.0037, ownersChecked: true });
    expect(r.data.holders?.holders.filter((h) => h.infrastructure).map((h) => h.label)).toEqual(["LP", null, "LP"]);
    expect(r.signals.find((s) => s.id === "holder_concentration")).toBeUndefined();
    expect(holderShareSuffix(r.data.holders!)).toBe(" (18% excluding pools and programs)");
  });

  it("falls back to the LP labels alone when the owner lookup times out, and says so", async () => {
    setup(WSOL, topHolders(wsolHolders));
    vi.mocked(getOwnerKinds).mockRejectedValue(new SolanaDataError("timeout", "Solana RPC getMultipleAccounts: timed out"));
    const r = await checkToken(WSOL);

    expect(r.data.holders).toMatchObject({ otherShare: 27.2235, ownersChecked: false });
    expect(holderShareSuffix(r.data.holders!)).toBe(" (27.22% excluding labelled pools)");
  });
});

describe("PYUSD (no labels, its one program-owned holder is not an allowlisted DEX)", () => {
  it("is capped at warn as a regulated issuer, without claiming who holds the wallets", async () => {
    setup(PYUSD, topHolders(pyusdHolders));
    vi.mocked(getOwnerKinds).mockResolvedValue(owners(pyusdHolders, []));
    const r = await checkToken(PYUSD);

    expect(r.data.holders).toMatchObject({ top10Share: 84.6542, otherShare: 84.6542 });
    const s = r.signals.find((x) => x.id === "holder_concentration");
    expect(s).toMatchObject({ severity: "warn", label: "Top wallets hold 84.65% of supply" });
    expect(s?.detail).toBe(
      "Top wallets hold 84.65%. For a regulated stablecoin this is often the issuer's treasury, but we can't verify who holds these wallets.",
    );
    expect(s?.detail).not.toMatch(/belongs to|owned by Paxos|Paxos/);
  });

  it("the same holders on a token that is not allowlisted stay critical", async () => {
    setup(SCAM, topHolders(pyusdHolders));
    vi.mocked(getOwnerKinds).mockResolvedValue(owners(pyusdHolders, []));
    const r = await checkToken(SCAM);
    expect(r.signals.find((x) => x.id === "holder_concentration")?.severity).toBe("critical");
    expect(r.verdict).toBe("high_risk");
  });
});

describe("scam-like token: one unlabelled dev wallet holds 60%", () => {
  const holders: CoinGeckoTopHolders = {
    holders: [
      { rank: 1, address: "DevWa11et111111111111111111111111111111111111", label: null, percentage: 60 },
      { rank: 2, address: "Poo1Vau1t11111111111111111111111111111111111", label: "LP", percentage: 15 },
      { rank: 3, address: "Ho1der3111111111111111111111111111111111111", label: null, percentage: 12 },
      { rank: 4, address: "Ho1der4111111111111111111111111111111111111", label: null, percentage: 10 },
    ],
    top10Share: 97,
    lastUpdatedAt: null,
  };

  it("stays critical: unlabelled wallets always count", async () => {
    setup(SCAM, holders);
    vi.mocked(getOwnerKinds).mockResolvedValue(new Map(holders.holders.map((h) => [h.address, "wallet" as const])));
    const r = await checkToken(SCAM);
    expect(r.data.holders?.otherShare).toBe(82);
    expect(r.signals.find((s) => s.id === "holder_concentration")).toMatchObject({
      severity: "critical",
      label: "Top 10 holders own 82% of supply, excluding pools and programs",
    });
    expect(r.verdict).toBe("high_risk");
  });

  it("stays critical when the dev parks the 60% in an account owned by an unknown program", async () => {
    // getOwnerKinds reports unknown program owners as "wallet" (see tests/solana/owners.test.ts).
    setup(SCAM, holders);
    vi.mocked(getOwnerKinds).mockResolvedValue(new Map(holders.holders.map((h) => [h.address, "wallet" as const])));
    const r = await checkToken(SCAM);
    expect(r.signals.find((s) => s.id === "holder_concentration")?.severity).toBe("critical");
  });

  it("stays critical when the owner lookup fails", async () => {
    setup(SCAM, holders);
    vi.mocked(getOwnerKinds).mockRejectedValue(new SolanaDataError("rpc", "Solana RPC getMultipleAccounts: request failed"));
    const r = await checkToken(SCAM);
    const s = r.signals.find((x) => x.id === "holder_concentration");
    expect(s?.severity).toBe("critical");
    expect(s?.detail).toMatch(/On-chain ownership could not be checked/);
  });
});
