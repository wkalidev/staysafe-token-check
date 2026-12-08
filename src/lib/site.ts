// The site's canonical address: metadata (metadataBase, Open Graph, Twitter, canonical link) and the
// Telegram bot's report links. Not a secret, safe on the client.
//
// The Vercel domain (staysafe-token-check.vercel.app) keeps serving the same app and is not redirected:
// the Telegram webhook posts to it (see scripts/set-webhook.ts).
export const SITE_URL = "https://check.wkalidev.com";

/** Link to the full report for a mint. */
export function reportUrl(mint: string): string {
  return `${SITE_URL}/?mint=${encodeURIComponent(mint)}`;
}
