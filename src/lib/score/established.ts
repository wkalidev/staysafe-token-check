// Major established tokens whose mint authority or largest holdings belong to the project itself: its DAO,
// treasury, emission reserves or staking vault. For these exact mints only, those facts read as info with a plain
// explanation of who holds the power. Keyed by mint address, never by name: a token copying the name gets nothing.
//
// Each power is trusted only when it is exactly the documented account:
// - the mint authority must be the listed account, otherwise mintAuthorityRule stays critical;
// - only the listed wallets are left out of the holder concentration figure, and only when what remains is under
//   the usual threshold. Any other large holder is still flagged as for any token.
//
// Every address has a source. "Read on chain" means it was derived from a documented account on the date given.

export type DocumentedWallet = {
  address: string;
  /** Who holds it, as the project documents it. */
  holder: string;
  source: string;
};

export type EstablishedToken = {
  project: string;
  symbol: string;
  /** The account the project documents as holding the mint authority, or null when none is expected. */
  mintAuthority: DocumentedWallet | null;
  /** Owner wallets (as holder lists report them) that belong to the project. */
  wallets: readonly DocumentedWallet[];
  /** One sentence on who holds the large balances, for the holder signal. */
  holdersSummary: string;
};

const RAYDIUM_RAY = "https://docs.raydium.io/ray";
const RAYDIUM_TREASURY = "https://docs.raydium.io/ray/treasury";
const ORCA_TREASURY = "https://docs.orca.so/governance/treasury";
const ORCA_XORCA = "https://docs.orca.so/governance/xorca";
const ORCA_MICA = "https://assets.bitstamp.net/docs/whitepaper/ORCA_2026_05_29.xhtml";

export const ESTABLISHED_TOKENS: Readonly<Record<string, EstablishedToken>> = {
  // Raydium (RAY). Mint authority disabled (docs and on chain). The docs list the allocation token accounts:
  // mining reserve fArUAncZwVbMimiWv5cPUfFsapdLd8QMXZE4VXqFagR, partnership & ecosystem
  // DmKR61BQk5zJTNCK9rrt8fM8HrDH6DSdE3Rt7sXKoAKb and advisors 5unqG9sYX995czHCtHkkJvd2EaTE58jdvmjfz1nVvo5x, all
  // three owned by 8pFhUqCU7Fkxfg2DLytRDf7a9oK4XGtN92PrYwtVQc6G (read on chain 2026-12-13).
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R": {
    project: "Raydium",
    symbol: "RAY",
    mintAuthority: null,
    wallets: [
      {
        address: "8pFhUqCU7Fkxfg2DLytRDf7a9oK4XGtN92PrYwtVQc6G",
        holder: "Raydium allocation reserves (mining, partnership & ecosystem, advisors)",
        source: `${RAYDIUM_RAY} (allocation accounts; owner read on chain 2026-12-13)`,
      },
      {
        address: "DdHDoz94o2WJmD9myRobHCwtx1bESpHTd4SSPe6VEZaz",
        holder: "Raydium buyback wallet",
        source: `${RAYDIUM_TREASURY}, https://docs.raydium.io/ray/ray-buybacks`,
      },
      {
        address: "GThUX1Atko4tqhN2NaiTazWSeFWMuiUvfFnyJyUghFMJ",
        holder: "Raydium protocol multisig",
        source: RAYDIUM_TREASURY,
      },
    ],
    holdersSummary:
      "Most of it sits in Raydium's own documented wallets: the emission and ecosystem reserves, the RAY bought back with protocol fees, and the protocol multisig.",
  },

  // Orca (ORCA). The mint authority is the Community ORCA Treasury multisig, which also holds the largest balance.
  // The second largest owner, CSqKhyW1cpdyjheAx5HXx4ibcnYrzpL5JywEMAkZixBK, is an account of the xORCA staking
  // program StaKE6XNKVVhG8Qu9hDJBqCW3eRe7MDGLz17nJZetLT (read on chain 2026-12-13): the staked ORCA vault.
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: {
    project: "Orca",
    symbol: "ORCA",
    mintAuthority: {
      address: "GwH3Hiv5mACLX3ufTw1pFsrhSPon5tdw252DBs4Rx4PV",
      holder: "the Community ORCA Treasury, a multisig run by Orca governance",
      source: `${ORCA_TREASURY}, ${ORCA_MICA} ("Orca Multisig Authority")`,
    },
    wallets: [
      {
        address: "GwH3Hiv5mACLX3ufTw1pFsrhSPon5tdw252DBs4Rx4PV",
        holder: "Community ORCA Treasury",
        source: ORCA_TREASURY,
      },
      {
        address: "CSqKhyW1cpdyjheAx5HXx4ibcnYrzpL5JywEMAkZixBK",
        holder: "xORCA staking vault",
        source: `${ORCA_XORCA} (staking program; vault read on chain 2026-12-13)`,
      },
    ],
    holdersSummary:
      "The largest balances are the Community ORCA Treasury, spent by governance vote, and the vault holding ORCA staked as xORCA.",
  },
};

export function establishedToken(mint: string): EstablishedToken | null {
  return Object.hasOwn(ESTABLISHED_TOKENS, mint) ? (ESTABLISHED_TOKENS[mint] ?? null) : null;
}
