import { describe, expect, it, vi } from "vitest";
import { getMintSecurity } from "@/lib/solana/mint";
import { SolanaDataError, type TokenCheckRpc } from "@/lib/solana/rpc";
import mintActive from "../fixtures/solana/mint-active.json";
import mintMissingFields from "../fixtures/solana/mint-missing-fields.json";
import mintRevoked from "../fixtures/solana/mint-revoked.json";
import mintToken2022 from "../fixtures/solana/mint-token2022.json";
import tokenAccount from "../fixtures/solana/token-account.json";
import { rpcRequest } from "../helpers";

const MINT = "BzJgkLj8p4fr2yun5fW7tfXm9Dig78NQmWCZTwm95jMi";

function rpcReturning(response: unknown) {
  const getAccountInfo = vi.fn(() => rpcRequest(response));
  return { rpc: { getAccountInfo } as unknown as TokenCheckRpc, getAccountInfo };
}

describe("getMintSecurity", () => {
  it("reports revoked authorities as null on a classic SPL mint", async () => {
    const { rpc, getAccountInfo } = rpcReturning(mintRevoked);
    const result = await getMintSecurity(MINT, rpc);

    expect(result).toEqual({
      status: "ok",
      mint: MINT,
      tokenProgram: "spl-token",
      isToken2022: false,
      mintAuthority: null,
      freezeAuthority: null,
      decimals: 6,
      supply: "1000000000000000",
      extensions: [],
      transferFee: null,
      defaultAccountState: null,
      paused: null,
    });
    expect(getAccountInfo).toHaveBeenCalledWith(MINT, { encoding: "jsonParsed" });
  });

  it("reports active mint and freeze authorities", async () => {
    const result = await getMintSecurity(MINT, rpcReturning(mintActive).rpc);
    expect(result).toMatchObject({
      status: "ok",
      mintAuthority: "62GjCVmrEgsR3QPd634C6bRppZCx9oxwfg1jyAVqA97L",
      freezeAuthority: "EcUJNsAgbqDogPFafwKCwcZnHyeYaEpTYSRp8QvKouzB",
      decimals: 9,
      supply: "5000000000000000000",
    });
  });

  it("flags Token-2022 mints and lists their extensions", async () => {
    const result = await getMintSecurity(MINT, rpcReturning(mintToken2022).rpc);
    expect(result).toMatchObject({
      status: "ok",
      tokenProgram: "spl-token-2022",
      isToken2022: true,
      mintAuthority: null,
      freezeAuthority: "EcUJNsAgbqDogPFafwKCwcZnHyeYaEpTYSRp8QvKouzB",
      extensions: ["transferFeeConfig", "permanentDelegate", "tokenMetadata"],
      transferFee: {
        olderBps: 100,
        newerBps: 100,
        newerEpoch: 700,
        olderMaximumFee: "5000000000",
        newerMaximumFee: "5000000000",
        configAuthority: "62GjCVmrEgsR3QPd634C6bRppZCx9oxwfg1jyAVqA97L",
      },
    });
  });

  describe("security F3: dangerous Token-2022 extension states", () => {
    function withExtensions(extensions: { extension: string; state?: unknown }[]) {
      const payload = structuredClone(mintToken2022) as unknown as {
        value: { data: { parsed: { info: { extensions: unknown[] } } } };
      };
      payload.value.data.parsed.info.extensions = extensions;
      return rpcReturning(payload as never).rpc;
    }

    it.each([
      [{ accountState: "frozen" }, "frozen"],
      [{ accountState: "Frozen" }, "frozen"],
      [{ accountState: "initialized" }, "initialized"],
      [{ accountState: "something-new" }, "unreadable"],
      [undefined, "unreadable"],
    ])("reads defaultAccountState %j as %s (fail closed when unreadable)", async (state, expected) => {
      const result = await getMintSecurity(MINT, withExtensions([{ extension: "defaultAccountState", state }]));
      expect(result).toMatchObject({ defaultAccountState: expected });
    });

    it("reads the pausable flag, null when unreadable", async () => {
      expect(
        await getMintSecurity(MINT, withExtensions([{ extension: "pausableConfig", state: { authority: MINT, paused: true } }])),
      ).toMatchObject({ paused: true, extensions: ["pausableConfig"] });
      expect(
        await getMintSecurity(MINT, withExtensions([{ extension: "pausableConfig", state: { authority: MINT } }])),
      ).toMatchObject({ paused: null });
    });
  });

  it("reads a revoked fee authority and u64 max fees given as bigint", async () => {
    const payload = structuredClone(mintToken2022);
    const ext = payload.value.data.parsed.info.extensions.find((e) => e.extension === "transferFeeConfig") as {
      state: Record<string, unknown> & { newerTransferFee: { maximumFee: unknown } };
    };
    ext.state.transferFeeConfigAuthority = null;
    ext.state.newerTransferFee.maximumFee = 18_446_744_073_709_551_615n;
    const result = await getMintSecurity(MINT, rpcReturning(payload).rpc);
    expect(result).toMatchObject({
      transferFee: { configAuthority: null, newerMaximumFee: "18446744073709551615" },
    });
  });

  it("rejects an unreadable transfer fee config instead of reporting no fee", async () => {
    const payload = structuredClone(mintToken2022);
    const ext = payload.value.data.parsed.info.extensions.find((e) => e.extension === "transferFeeConfig") as {
      state: unknown;
    };
    ext.state = { withheldAmount: 0 };
    await expect(getMintSecurity(MINT, rpcReturning(payload).rpc)).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("accepts bigint integers as produced by Kit's response transformer", async () => {
    const withBigint = structuredClone(mintRevoked);
    (withBigint.value.data.parsed.info as { decimals: unknown }).decimals = 6n;
    const result = await getMintSecurity(MINT, rpcReturning(withBigint).rpc);
    expect(result).toMatchObject({ status: "ok", decimals: 6 });
  });

  it("returns not_found when the account does not exist", async () => {
    const result = await getMintSecurity(MINT, rpcReturning({ context: { slot: 1 }, value: null }).rpc);
    expect(result).toEqual({ status: "not_found" });
  });

  it("returns not_a_mint for a token account", async () => {
    const result = await getMintSecurity(MINT, rpcReturning(tokenAccount).rpc);
    expect(result).toEqual({ status: "not_a_mint", owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" });
  });

  it("returns not_a_mint for an account owned by another program", async () => {
    const systemOwned = structuredClone(mintRevoked);
    systemOwned.value.owner = "11111111111111111111111111111111";
    const result = await getMintSecurity(MINT, rpcReturning(systemOwned).rpc);
    expect(result).toEqual({ status: "not_a_mint", owner: "11111111111111111111111111111111" });
  });

  it("throws invalid_response when mint fields are missing", async () => {
    await expect(getMintSecurity(MINT, rpcReturning(mintMissingFields).rpc)).rejects.toMatchObject({
      kind: "invalid_response",
    });
  });

  it("rejects an authority that is not a valid address", async () => {
    const bad = structuredClone(mintActive);
    bad.value.data.parsed.info.mintAuthority = "<script>";
    await expect(getMintSecurity(MINT, rpcReturning(bad).rpc)).rejects.toBeInstanceOf(SolanaDataError);
  });

  it("wraps RPC failures without leaking the underlying error", async () => {
    const leaky = new Error("POST https://rpc.example/?api-key=SECRET failed");
    const promise = getMintSecurity(MINT, rpcReturning(leaky).rpc);
    await expect(promise).rejects.toMatchObject({ kind: "rpc" });
    await expect(promise).rejects.not.toHaveProperty("cause");
    await promise.catch((err: Error) => expect(err.message).not.toContain("SECRET"));
  });

  it("rejects an invalid mint before calling the RPC", async () => {
    const { rpc, getAccountInfo } = rpcReturning(mintRevoked);
    await expect(getMintSecurity("nope", rpc)).rejects.toBeInstanceOf(TypeError);
    expect(getAccountInfo).not.toHaveBeenCalled();
  });
});
