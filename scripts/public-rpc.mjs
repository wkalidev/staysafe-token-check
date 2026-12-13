// Which SOLANA_RPC_URL values are the public endpoint (not a secret) for check-bundle.mjs. Parsed as a URL and
// compared on the exact hostname: a substring or prefix check would let "https://api.mainnet-beta.solana.com.evil.io"
// or a URL carrying the public host in its path or query pass as public, and a real secret would go unchecked.

export const PUBLIC_SOLANA_RPC_HOST = "api.mainnet-beta.solana.com";

/**
 * True only for the public mainnet endpoint itself: https, that exact host, default port, no credentials and no
 * query or fragment (a key in the query would make it a secret again).
 * @param {string} value
 * @returns {boolean}
 */
export function isPublicSolanaRpc(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.hostname === PUBLIC_SOLANA_RPC_HOST &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === ""
  );
}
