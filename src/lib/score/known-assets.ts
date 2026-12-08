// Well-known assets whose name or symbol scam tokens copy. A token using one of these names is a copycat
// unless its mint is one of the asset's official Solana mints below. An asset can have several (native and
// bridged variants); an asset with none (Monero) has no legitimate token on Solana at all.
// Only these exact mint addresses are trusted. Each has a source; CoinGecko coin pages list the asset's
// contract on each chain.

/**
 * A bridge that mints a token on Solana against deposits on another chain. It keeps the mint authority on
 * purpose, so that authority is trusted only when it is exactly the bridge's own account below.
 */
export type Bridge = {
  name: string;
  /** The account that must hold the mint authority. */
  mintAuthority: string;
  /** The account that must hold the freeze authority, or null when the bridge keeps none. */
  freezeAuthority: string | null;
  sources: readonly string[];
};

// Wormhole Token Bridge: every wrapped token's mint authority is the program's "mint_signer" PDA, and no
// freeze authority is set. Program id wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb ("WTT", Solana mainnet);
// the PDA is derived from it with the seed "mint_signer" (checked in tests/score/bridges.test.ts) and was
// read on chain on all three wrapped mints below on 2026-12-08.
export const WORMHOLE: Bridge = {
  name: "Wormhole",
  mintAuthority: "BCD75RNBHrJJpW4dXVagL5mPjzRLnVZq4YirJdjEYMV7",
  freezeAuthority: null,
  sources: [
    "https://wormhole.com/docs/reference/contract-addresses/",
    "https://github.com/wormhole-foundation/wormhole/blob/main/solana/modules/token_bridge/program/src/accounts.rs",
    "https://github.com/wormhole-foundation/wormhole/blob/main/solana/modules/token_bridge/program/src/api/create_wrapped.rs",
  ],
};

export type OfficialMint = {
  mint: string;
  label: string;
  source: string;
  /** Set for a bridged mint: whose authority is expected on it. */
  bridge?: Bridge;
};

export type KnownAsset = {
  /** Display name, e.g. "Bitcoin (BTC)". */
  asset: string;
  /** Symbols that stand for the asset, matched case-insensitively and exactly. */
  symbols: readonly string[];
  /** Names that stand for the asset, matched after removing case, spaces and punctuation. */
  names: readonly string[];
  official: readonly OfficialMint[];
};

export const KNOWN_ASSETS: readonly KnownAsset[] = [
  {
    asset: "Bitcoin (BTC)",
    symbols: ["BTC", "WBTC", "CBBTC"],
    names: ["Bitcoin", "Wrapped Bitcoin", "Wrapped BTC", "Coinbase Wrapped BTC"],
    official: [
      {
        mint: "5XZw2LKTyrfvfiskJ78AMpackRjPcyCif1WhUsPDuVqQ",
        label: "Wrapped BTC (BitGo)",
        source: "https://www.coingecko.com/en/coins/wrapped-bitcoin",
      },
      {
        mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
        label: "Wrapped BTC (Wormhole)",
        source: "https://www.coingecko.com/en/coins/wrapped-btc-wormhole",
        bridge: WORMHOLE,
      },
      {
        mint: "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij",
        label: "Coinbase Wrapped BTC",
        source: "https://www.coingecko.com/en/coins/coinbase-wrapped-btc",
      },
    ],
  },
  {
    asset: "Ether (ETH)",
    symbols: ["ETH", "WETH"],
    names: ["Ethereum", "Ether", "Wrapped Ether", "Wrapped ETH"],
    official: [
      {
        mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
        label: "Wrapped Ether (Wormhole)",
        source: "https://www.coingecko.com/en/coins/ethereum-wormhole",
        bridge: WORMHOLE,
      },
    ],
  },
  {
    asset: "Solana (SOL)",
    symbols: ["SOL", "WSOL"],
    names: ["Solana", "Wrapped SOL", "Wrapped Solana"],
    official: [
      {
        mint: "So11111111111111111111111111111111111111112",
        label: "Wrapped SOL",
        source: "https://www.coingecko.com/en/coins/wrapped-solana",
      },
    ],
  },
  {
    asset: "USDC",
    symbols: ["USDC"],
    names: ["USDC", "USD Coin"],
    official: [
      {
        mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        label: "USDC (Circle)",
        source: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
      },
    ],
  },
  {
    asset: "Tether (USDT)",
    symbols: ["USDT"],
    names: ["Tether", "Tether USD", "USDT"],
    official: [
      {
        mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
        label: "USDT (Tether)",
        source: "https://tether.to/en/supported-protocols",
      },
    ],
  },
  {
    // No official Solana mint: Monero is its own chain and has no bridge issuer on Solana.
    asset: "Monero (XMR)",
    symbols: ["XMR"],
    names: ["Monero"],
    official: [],
  },
  {
    asset: "BNB",
    symbols: ["BNB", "WBNB"],
    names: ["BNB", "Binance Coin", "Wrapped BNB"],
    official: [
      {
        mint: "9gP2kCy3wA1ctvYWQk75guqXuHfrEomqydHLtcTCqiLa",
        label: "Wrapped BNB (Wormhole)",
        source: "https://www.coingecko.com/en/coins/binance-coin-wormhole",
        bridge: WORMHOLE,
      },
    ],
  },
  {
    asset: "Jupiter (JUP)",
    symbols: ["JUP"],
    names: ["Jupiter"],
    official: [
      {
        mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
        label: "Jupiter",
        source: "https://www.coingecko.com/en/coins/jupiter-exchange-solana",
      },
    ],
  },
  {
    asset: "Bonk (BONK)",
    symbols: ["BONK"],
    names: ["Bonk"],
    official: [
      {
        mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        label: "Bonk",
        source: "https://www.coingecko.com/en/coins/bonk",
      },
    ],
  },
];

const BRIDGED: ReadonlyMap<string, Bridge> = new Map(
  KNOWN_ASSETS.flatMap((a) => a.official.flatMap((o) => (o.bridge ? [[o.mint, o.bridge] as const] : []))),
);

/** The bridge behind a listed bridged mint, or null. Says nothing about who holds the authority now. */
export function bridgeOf(mint: string): Bridge | null {
  return BRIDGED.get(mint) ?? null;
}

/** Lowercase letters and digits only: "Wrapped BTC" and "wrapped-btc" compare equal. */
function simple(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Every simplified symbol and name, mapped to its asset. */
const BY_TERM: ReadonlyMap<string, KnownAsset> = new Map(
  KNOWN_ASSETS.flatMap((a) => [...a.symbols, ...a.names].map((term) => [simple(term), a] as const)),
);

const OFFICIAL_MINTS: ReadonlySet<string> = new Set(KNOWN_ASSETS.flatMap((a) => a.official.map((o) => o.mint)));

/**
 * The known asset a token pretends to be: its name or its symbol (either one, since copycats swap them, e.g.
 * name "XMR", symbol "MONERO") matches the asset, and its mint is not one of the official ones.
 * Null for an official mint of any known asset, and for every other token.
 */
export function copiedAsset(mint: string, token: { name: string; symbol: string }): KnownAsset | null {
  if (OFFICIAL_MINTS.has(mint)) return null;
  for (const field of [token.symbol, token.name]) {
    const asset = BY_TERM.get(simple(field));
    if (asset) return asset;
  }
  return null;
}
