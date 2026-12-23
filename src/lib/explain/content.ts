// Rule-based explanations: plain English, no network, always available. The AI layer
// (src/lib/explain/llm.ts) is optional on top; whenever it is off, slow or rejected, this text is used.
// Wording rules (enforced by tests): describe what a signal means, never call a token "safe",
// never advise buying or selling, and never state a number (the check reply already shows them).
import type { TokenCheck } from "@/lib/score/check";
import { bridgeOf } from "@/lib/score/known-assets";
import { regulatedIssuer } from "@/lib/score/regulated";
import { establishedToken } from "@/lib/score/established";
import type { Signal, SignalId } from "@/lib/score/types";
import { prioritizeReasons } from "@/lib/score/reason-order";

/** One explanation per signal: what it means for someone holding or buying the token. */
export const SIGNAL_EXPLANATIONS: Record<SignalId, string> = {
  mint_authority_active:
    "Someone still holds the mint authority, so they can create new tokens at any time. New supply dilutes every holder and can be sold into the pool.",
  freeze_authority_active:
    "Someone still holds the freeze authority, so they can freeze any holder's tokens. A frozen wallet cannot sell or move them.",
  permanent_delegate:
    "A permanent delegate is set: that address can move or burn tokens out of any wallet without the owner's approval.",
  transfer_hook:
    "A transfer hook is set: a program chosen by the token's authority runs on every transfer and can block it, for example to stop sells.",
  transfer_fee:
    "This token charges a fee on every transfer, so part of each buy, sell or send is taken before it arrives.",
  transfer_fee_authority:
    "Someone can still change the transfer fee. A fee that is low today can be raised later, up to its configured maximum.",
  default_frozen:
    "New token accounts start frozen. Someone has to unfreeze each buyer before they can sell, which is how many honeypots trap buyers.",
  non_transferable:
    "This token cannot be transferred at all, so whatever is bought cannot be sent or sold afterwards.",
  pausable: "An authority can pause every transfer of this token, which stops all selling at once.",
  confidential_transfers:
    "Balances and transfer amounts can be hidden, so nobody can fully see who holds the token or how it moves.",
  ui_amount_authority:
    "Wallets display balances through a multiplier an authority controls, so the balance shown can differ from what actually trades.",
  mint_close_authority:
    "The mint account can be closed once nothing is in circulation. It does not affect tokens already held.",
  unknown_extension:
    "The token uses a token program extension our checks do not cover, so we cannot tell what it lets the creator do. Treat it as unchecked.",
  low_liquidity:
    "There is little money in the trading pools, so even a modest sale moves the price a lot, and the pools can be emptied quickly.",
  implausible_pools:
    "Some pools claim large reserves with almost no trading. These are usually spam pools priced against fake tokens, so we left them out of the liquidity figure.",
  new_pool:
    "The oldest trading pool is very new. Most rug pulls happen in the first hours or days, before a token has any history.",
  high_volume_to_liquidity:
    "Trading volume is very high compared with the liquidity. That can be real interest, but it is also a common sign of bots trading with themselves to look busy.",
  holder_concentration:
    "A few wallets hold a large part of the supply. If they sell, the price can collapse, and they can coordinate to do it.",
  holders_unchecked:
    "We could not see who holds this token, and its pool is brand new. New tokens are often held mostly by their creator, so check the holders on an explorer.",
  holders_unavailable:
    "Holder data could not be loaded, so we cannot tell whether a few wallets control most of the supply. Without it the check gives no clear result.",
  copycat_name:
    "The token uses the name or symbol of a well-known asset, but it is not that asset's official token. Copies borrow a famous name so buyers think they are getting the real thing.",
  impersonation:
    "The name or symbol borrows a famous person, brand, major token or exchange, or mixes look-alike letters to copy one. This is one of the most common scam patterns: the famous name is not connected to this token.",
  not_listed:
    "No trading pool was found for this token on CoinGecko, so there is no liquidity or market data to check.",
  not_a_mint:
    "This address is not a token mint. Paste the token's mint address, not a wallet, pool or token account.",
  mint_data_unavailable: "The on-chain mint data could not be loaded, so the dev's permissions were not checked this time.",
  market_data_unavailable: "Market data could not be loaded, so liquidity and pool age were not checked this time.",
};

/** For extension and fee signals on an allowlisted regulated stablecoin (reported as info). */
export const REGULATED_ISSUER_EXPLANATION =
  "This is a stablecoin from a regulated issuer that keeps these powers on purpose, for example to freeze funds under sanctions or court orders. You are trusting the issuer, not code.";

/** The regulated issuer's mint and freeze powers, each explained on its own card. */
export const REGULATED_MINT_EXPLANATION =
  "The issuer can create new tokens. A regulated stablecoin does this when it receives new deposits, so new supply should match money held in reserve. You are trusting the issuer's reserves, not code.";
export const REGULATED_FREEZE_EXPLANATION =
  "The issuer can freeze any holder's balance, so a frozen wallet cannot send or sell. Regulated stablecoins keep this power for sanctions and court orders. You are trusting the issuer, not code.";

const REGULATED_IDS: ReadonlySet<SignalId> = new Set([
  "mint_authority_active",
  "freeze_authority_active",
  "permanent_delegate",
  "transfer_hook",
  "transfer_fee",
  "transfer_fee_authority",
]);

export const NO_SIGNALS_EXPLANATION =
  "None of our automated checks fired. That only means these specific risks were not found: it is not an audit, and new tokens can still fail for reasons we cannot see on-chain.";

export const DISCLAIMER = "This is not financial advice.";

/** For a mint or freeze authority held by the expected bridge account (reported as info). */
export function bridgeExplanation(bridge: string): string {
  return `This token is minted by the ${bridge} bridge against deposits on another chain, so the bridge keeps this power on purpose. You rely on the bridge's security.`;
}

const BRIDGE_IDS: ReadonlySet<SignalId> = new Set(["mint_authority_active", "freeze_authority_active"]);

/** A verified established project (see established.ts): its own treasury and reserves hold the power. */
export function establishedMintExplanation(project: string): string {
  return `${project}'s treasury multisig can still create new tokens. Using it takes the signers' approval under ${project} governance, not one developer's click, but supply is not fixed by code. You are trusting ${project} governance.`;
}
export function establishedHoldersExplanation(project: string): string {
  return `The big balances belong to ${project} itself: reserves, treasury and staking that it documents publicly. They can still move, so watch for large unlocks or sales, but they are not an anonymous whale.`;
}

export function explainSignal(signal: Signal, mint: string): string {
  const project = signal.severity === "info" ? establishedToken(mint) : null;
  if (project && signal.id === "mint_authority_active") return establishedMintExplanation(project.project);
  if (project && signal.id === "holder_concentration") return establishedHoldersExplanation(project.project);
  if (signal.severity === "info" && REGULATED_IDS.has(signal.id) && regulatedIssuer(mint)) {
    if (signal.id === "mint_authority_active") return REGULATED_MINT_EXPLANATION;
    if (signal.id === "freeze_authority_active") return REGULATED_FREEZE_EXPLANATION;
    return REGULATED_ISSUER_EXPLANATION;
  }
  // Info only when the rule matched the bridge's own authority; a critical signal keeps its usual text.
  const bridge = bridgeOf(mint);
  if (signal.severity === "info" && BRIDGE_IDS.has(signal.id) && bridge) return bridgeExplanation(bridge.name);
  return SIGNAL_EXPLANATIONS[signal.id];
}

/** What an ignored pool is, for the model: without it, live answers called one "hidden" or "locked" money. */
const IGNORED_POOL_MEANING =
  "A pool claims liquidity it does not trade, so it is likely fake. Anyone can create such a pool, usually by pairing the token with another one whose price is made up. The liquidity figure in the report already leaves it out, so that figure is not inflated by it.";
/** The info variant of new_pool: the token has more pools than we can list (see poolAgeRule). */
const RECENT_TOP_POOLS_MEANING =
  "The most traded pools are all recent. The token has more pools than we can list, so an older one may exist.";
const REGULATED_HOLDERS_MEANING =
  "A few wallets hold a large part of the supply. For a regulated stablecoin these are often the issuer's own treasury, but we cannot verify who holds them.";
const TOKEN_ACCOUNTS_MEANING =
  "A few token accounts hold a large part of the supply. These are accounts, not owners: pools and exchanges are included, so the real concentration may be lower.";

const REGULATED_MINT_MEANING =
  "The regulated issuer can create new tokens, normally against new deposits. Holders trust the issuer's reserves, not code.";
const REGULATED_FREEZE_MEANING =
  "The regulated issuer can freeze any holder's balance, normally for sanctions or court orders. A frozen wallet cannot send or sell.";

/** The fixed meaning the model gets with each finding, so it explains our findings instead of guessing. No figures. */
export function findingMeaning(signal: Signal, check: TokenCheck): string {
  if (signal.id === "implausible_pools") return IGNORED_POOL_MEANING;
  if (signal.id === "new_pool" && signal.severity === "info") return RECENT_TOP_POOLS_MEANING;
  if (signal.severity === "info" && regulatedIssuer(check.mint)) {
    if (signal.id === "mint_authority_active") return REGULATED_MINT_MEANING;
    if (signal.id === "freeze_authority_active") return REGULATED_FREEZE_MEANING;
  }
  if (signal.id === "holder_concentration" && !(signal.severity === "info" && establishedToken(check.mint))) {
    if (check.data.holders?.source === "rpc") return TOKEN_ACCOUNTS_MEANING;
    if (regulatedIssuer(check.mint)) return REGULATED_HOLDERS_MEANING;
  }
  return explainSignal(signal, check.mint);
}

/** "What this means" without AI: the top three signals, explained, impersonation then most severe first. */
export function ruleBasedExplanation(check: TokenCheck): string {
  const top = prioritizeReasons(check.signals).slice(0, 3);
  if (top.length === 0) return NO_SIGNALS_EXPLANATION;
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const s of top) {
    const text = explainSignal(s, check.mint);
    if (!seen.has(text)) parts.push(text);
    seen.add(text);
  }
  return parts.join(" ");
}

/** Short definitions for follow-up questions. Keys are matched as whole words, case-insensitive. */
export const GLOSSARY: { terms: string[]; definition: string }[] = [
  {
    terms: ["mint authority", "mint"],
    definition: "Mint authority: the right to create new tokens. When it is revoked, the supply is fixed for good.",
  },
  {
    terms: ["freeze authority", "freeze", "frozen"],
    definition: "Freeze authority: the right to freeze a holder's tokens so they cannot be moved or sold.",
  },
  {
    terms: ["permanent delegate", "delegate"],
    definition: "Permanent delegate: a Token-2022 setting that lets one address move or burn tokens from any wallet.",
  },
  {
    terms: ["transfer hook", "hook"],
    definition: "Transfer hook: a Token-2022 setting that runs a program on every transfer, which can block transfers.",
  },
  {
    terms: ["transfer fee", "fee", "tax"],
    definition: "Transfer fee: a Token-2022 setting that takes a share of every transfer. Its authority can change the rate.",
  },
  {
    terms: ["token-2022", "token 2022", "extension", "extensions"],
    definition: "Token-2022: Solana's newer token program. Its extensions add powers such as fees, hooks and delegates.",
  },
  {
    terms: ["liquidity", "pool", "pools", "lp"],
    definition: "Liquidity: the money in the trading pools. The less there is, the more a sale moves the price.",
  },
  {
    terms: ["spam pool", "spam pools", "ignored", "implausible"],
    definition: "Ignored pools: pools that claim big reserves with almost no trading, usually priced against fake tokens.",
  },
  {
    terms: ["holder", "holders", "concentration", "top 10", "wallet", "wallets"],
    definition: "Holder concentration: how much of the supply the largest holders own. We leave known pools and DEX programs out when we can.",
  },
  {
    terms: ["rug", "rug pull", "rugpull"],
    definition: "Rug pull: the creators drain the liquidity or dump their supply, leaving holders with tokens nobody can buy.",
  },
  {
    terms: ["verdict", "caution", "high risk", "red flags", "red flag"],
    definition: "Verdict: high risk means a critical signal fired; caution means several warnings; no major red flags means none of our checks fired, which does not rule out risk.",
  },
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A follow-up answer without AI: glossary entries the question mentions, else the explanation of the
 * check it replies to.
 */
export function ruleBasedFollowUp(question: string, check: TokenCheck): string {
  // "why are so many pools fake?" asks about our finding: the definition of liquidity does not answer it.
  const ignored = check.signals.find((s) => s.id === "implausible_pools");
  if (ignored && /\bpools?\b/i.test(question) && /\b(fake|spam|ignored?|claim(s|ed|ing)?|left out)\b/i.test(question)) {
    return `${explainSignal(ignored, check.mint)} Open the full report for every detail.`;
  }
  return glossaryAnswer(question) ?? `${ruleBasedExplanation(check)} Open the full report for every detail.`;
}

/** Up to two glossary definitions for the terms a question mentions, or null. Needs no check. */
export function glossaryAnswer(question: string): string | null {
  const q = question.toLowerCase();
  const hits = GLOSSARY.filter((g) => g.terms.some((t) => new RegExp(`\\b${escapeRegExp(t)}\\b`, "i").test(q)));
  return hits.length > 0 ? hits.slice(0, 2).map((g) => g.definition).join(" ") : null;
}
