// Stablecoins whose issuers are regulated and keep mint and freeze authority on purpose
// (to mint against deposits and to freeze funds, e.g. for sanctions).
// Only these exact mint addresses are trusted; a token copying the name or symbol is not.

export type RegulatedIssuer = { issuer: string; symbol: string };

export const REGULATED_STABLECOINS: Readonly<Record<string, RegulatedIssuer>> = {
  // Source: https://developers.circle.com/stablecoins/usdc-contract-addresses (Solana)
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { issuer: "Circle", symbol: "USDC" },
  // Source: https://tether.to/en/supported-protocols (Solana)
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { issuer: "Tether", symbol: "USDT" },
  // Source: https://docs.paxos.com/guides/stablecoin/pyusd/mainnet (Solana, issued by Paxos for PayPal)
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": { issuer: "Paxos", symbol: "PYUSD" },
};

export function regulatedIssuer(mint: string): RegulatedIssuer | null {
  return Object.hasOwn(REGULATED_STABLECOINS, mint) ? (REGULATED_STABLECOINS[mint] ?? null) : null;
}
