import { describe, expect, it } from "vitest";
import { getTopHolders } from "@/lib/solana/holders";
import type { TokenCheckRpc } from "@/lib/solana/rpc";
import largestAccounts from "../fixtures/solana/largest-accounts.json";
import tokenSupply from "../fixtures/solana/token-supply.json";
import { rpcRequest } from "../helpers";

const MINT = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";

function fakeRpc(largest: unknown, supply: unknown): TokenCheckRpc {
  return {
    getTokenLargestAccounts: () => rpcRequest(largest),
    getTokenSupply: () => rpcRequest(supply),
  } as unknown as TokenCheckRpc;
}

describe("getTopHolders", () => {
  it("returns the top 10 token accounts with their share of supply", async () => {
    const result = await getTopHolders(MINT, fakeRpc(largestAccounts, tokenSupply));

    expect(result.holders).toHaveLength(10);
    expect(result.holders[0]).toEqual({
      tokenAccount: "2FWssNLwAAAGKhKsFXe75e1BgJp4hktZhUkjuZiQ3ixz",
      amount: "400000000000000",
      percentage: 40,
    });
    expect(result.holders.map((h) => h.percentage)).toEqual([40, 10, 5, 4, 3, 2, 1, 0.9, 0.8, 0.7]);
    // 11th account (0.6%) is excluded from the top 10.
    expect(result.top10Share).toBe(67.4);
    expect(result.supply).toBe("1000000000000000");
    expect(result.decimals).toBe(6);
  });

  it("sorts by amount even if the RPC order is not guaranteed", async () => {
    const shuffled = { ...largestAccounts, value: [...largestAccounts.value].reverse() };
    const result = await getTopHolders(MINT, fakeRpc(shuffled, tokenSupply));
    expect(result.holders[0]?.percentage).toBe(40);
    expect(result.top10Share).toBe(67.4);
  });

  it("keeps precision on supplies larger than 2^53", async () => {
    const supply = { context: { slot: 1 }, value: { amount: "30000000000000000000", decimals: 9 } };
    const largest = {
      context: { slot: 1 },
      value: [{ address: "2FWssNLwAAAGKhKsFXe75e1BgJp4hktZhUkjuZiQ3ixz", amount: "10000000000000000000" }],
    };
    const result = await getTopHolders(MINT, fakeRpc(largest, supply));
    expect(result.holders[0]?.percentage).toBe(33.3333);
  });

  it("returns a null share when supply is zero", async () => {
    const supply = { context: { slot: 1 }, value: { amount: "0", decimals: 6 } };
    const result = await getTopHolders(MINT, fakeRpc({ context: { slot: 1 }, value: [] }, supply));
    expect(result.holders).toEqual([]);
    expect(result.top10Share).toBeNull();
  });

  it("rejects malformed amounts", async () => {
    const bad = {
      context: { slot: 1 },
      value: [{ address: "2FWssNLwAAAGKhKsFXe75e1BgJp4hktZhUkjuZiQ3ixz", amount: "12.5" }],
    };
    await expect(getTopHolders(MINT, fakeRpc(bad, tokenSupply))).rejects.toMatchObject({
      kind: "invalid_response",
    });
  });
});
