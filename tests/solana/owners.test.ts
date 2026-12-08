import { describe, expect, it, vi } from "vitest";
import { SYSTEM_PROGRAM_ID, getOwnerKinds } from "@/lib/solana/owners";
import type { TokenCheckRpc } from "@/lib/solana/rpc";

const A = "62GjCVmrEgsR3QPd634C6bRppZCx9oxwfg1jyAVqA97L";
const B = "EcUJNsAgbqDogPFafwKCwcZnHyeYaEpTYSRp8QvKouzB";
const C = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";
const D = "AVzP2GeRmqGphJsMxWoqjpUifPpCret7LqWhD8NWQK49";
const WHIRLPOOL = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
const UNKNOWN_PROGRAM = "24Uqj9JCLxUeoC3hGfh5W3s9FM9uCHDS2SG3LYwBpyTi";

function rpcWith(send: (opts?: { abortSignal?: AbortSignal }) => Promise<unknown>) {
  const getMultipleAccounts = vi.fn(() => ({ send }));
  return { rpc: { getMultipleAccounts } as unknown as TokenCheckRpc, getMultipleAccounts };
}

describe("getOwnerKinds", () => {
  it("only accounts owned by an allowlisted DEX/perps program are infrastructure", async () => {
    const { rpc, getMultipleAccounts } = rpcWith(async () => ({
      value: [{ owner: SYSTEM_PROGRAM_ID, lamports: 1n }, { owner: WHIRLPOOL }, null, { owner: UNKNOWN_PROGRAM }],
    }));
    const kinds = await getOwnerKinds([A, B, C, D], rpc);
    expect([...kinds]).toEqual([
      [A, "wallet"],
      [B, "infrastructure"],
      [C, "wallet"],
      [D, "wallet"], // unknown program: a normal holder
    ]);
    // No account data is downloaded.
    expect(getMultipleAccounts).toHaveBeenCalledWith([A, B, C, D], { encoding: "base64", dataSlice: { offset: 0, length: 0 } });
  });

  it("runs under the shared RPC timeout (an abort signal is passed)", async () => {
    let signal: AbortSignal | undefined;
    const { rpc } = rpcWith(async (opts) => {
      signal = opts?.abortSignal;
      return { value: [null] };
    });
    await getOwnerKinds([A], rpc);
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it("maps failures and bad payloads to SolanaDataError", async () => {
    await expect(getOwnerKinds([A], rpcWith(() => Promise.reject(new Error("boom"))).rpc)).rejects.toMatchObject({ kind: "rpc" });
    await expect(getOwnerKinds([A, B], rpcWith(async () => ({ value: [null] })).rpc)).rejects.toMatchObject({
      kind: "invalid_response",
    });
  });

  it("makes no call for an empty list", async () => {
    const { rpc, getMultipleAccounts } = rpcWith(async () => ({ value: [] }));
    expect((await getOwnerKinds([], rpc)).size).toBe(0);
    expect(getMultipleAccounts).not.toHaveBeenCalled();
  });
});
