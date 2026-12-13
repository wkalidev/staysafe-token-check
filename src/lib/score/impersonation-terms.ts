// Curated names that scam tokens borrow: famous people, AI and tech brands, major tokens and stablecoins,
// exchanges and wallets. Edit this file to add or remove terms; tests/score/impersonation.test.ts covers the
// matching rules and known false positives.
//
// Terms are written lowercase, letters and digits only. How a term matches:
// - "substring": anywhere in the name or symbol, spaces and punctuation removed ("Claudeligula" contains "claude").
//   Only for terms long and distinctive enough not to hide inside ordinary words (see ALLOWED_WORDS).
// - "word": a whole word of the name, or the whole symbol ("Elon Doge" matches "elon", "Elongated" does not).
// - "exact": the whole name or the whole symbol, nothing else. For very short tickers ("sol", "eth") that are
//   parts of countless unrelated names.

export type TermCategory = "person" | "ai_tech" | "token" | "exchange";

export type ImpersonationTerm = {
  term: string;
  /** Who or what it stands for, shown to the user. Our own text, never token data. */
  display: string;
  category: TermCategory;
  match: "substring" | "word" | "exact";
};

const person = (term: string, display: string, match: ImpersonationTerm["match"] = "substring"): ImpersonationTerm => ({
  term,
  display,
  category: "person",
  match,
});
const ai = (term: string, display: string, match: ImpersonationTerm["match"] = "substring"): ImpersonationTerm => ({
  term,
  display,
  category: "ai_tech",
  match,
});
const token = (term: string, display: string, match: ImpersonationTerm["match"] = "substring"): ImpersonationTerm => ({
  term,
  display,
  category: "token",
  match,
});
const exchange = (term: string, display: string, match: ImpersonationTerm["match"] = "substring"): ImpersonationTerm => ({
  term,
  display,
  category: "exchange",
  match,
});

export const IMPERSONATION_TERMS: readonly ImpersonationTerm[] = [
  // Famous people
  person("trump", "Donald Trump"),
  person("melania", "Melania Trump"),
  person("barron", "Barron Trump"),
  person("elon", "Elon Musk", "word"),
  person("elonmusk", "Elon Musk"),
  person("musk", "Elon Musk", "word"),
  person("biden", "Joe Biden"),
  person("obama", "Barack Obama"),
  person("kamala", "Kamala Harris"),
  person("jdvance", "JD Vance"),
  person("putin", "Vladimir Putin"),
  person("zelensky", "Volodymyr Zelensky"),
  person("vitalik", "Vitalik Buterin"),
  person("buterin", "Vitalik Buterin"),
  person("satoshi", "Satoshi Nakamoto"),
  person("nakamoto", "Satoshi Nakamoto"),
  person("saylor", "Michael Saylor"),
  person("changpeng", "Changpeng Zhao"),
  person("yakovenko", "Anatoly Yakovenko"),
  person("toly", "Anatoly Yakovenko", "word"),
  person("zuckerberg", "Mark Zuckerberg"),
  person("bezos", "Jeff Bezos"),
  person("mrbeast", "MrBeast"),
  person("kanye", "Kanye West"),
  person("taylorswift", "Taylor Swift"),
  person("milei", "Javier Milei"),

  // AI and tech brands
  ai("claude", "Claude (Anthropic)"),
  ai("anthropic", "Anthropic"),
  ai("openai", "OpenAI"),
  ai("chatgpt", "ChatGPT"),
  ai("gpt", "ChatGPT / OpenAI", "word"),
  ai("gemini", "Google Gemini"),
  ai("grok", "Grok (xAI)", "word"),
  ai("xai", "xAI", "word"),
  ai("deepseek", "DeepSeek"),
  ai("nvidia", "Nvidia"),
  ai("apple", "Apple", "word"),
  ai("tesla", "Tesla"),
  ai("spacex", "SpaceX"),
  ai("starlink", "Starlink"),
  ai("neuralink", "Neuralink"),
  ai("google", "Google"),
  ai("microsoft", "Microsoft"),
  ai("meta", "Meta", "word"),
  ai("amazon", "Amazon"),

  // Major tokens and stablecoins
  token("solana", "Solana"),
  token("sol", "Solana (SOL)", "exact"),
  token("wsol", "Wrapped SOL", "exact"),
  token("usdc", "USDC"),
  token("usdt", "Tether (USDT)"),
  token("tether", "Tether (USDT)"),
  token("bitcoin", "Bitcoin"),
  token("btc", "Bitcoin (BTC)", "exact"),
  token("wbtc", "Wrapped Bitcoin", "exact"),
  token("ethereum", "Ethereum"),
  token("eth", "Ether (ETH)", "exact"),
  token("weth", "Wrapped Ether", "exact"),
  token("jupiter", "Jupiter (JUP)"),
  token("jup", "Jupiter (JUP)", "exact"),
  token("bonk", "Bonk", "word"),
  token("dogwifhat", "dogwifhat (WIF)"),
  token("wif", "dogwifhat (WIF)", "exact"),
  token("raydium", "Raydium"),
  token("pyth", "Pyth", "word"),
  token("jito", "Jito", "word"),

  // Exchanges and wallets
  exchange("binance", "Binance"),
  exchange("coinbase", "Coinbase"),
  exchange("kraken", "Kraken"),
  exchange("okx", "OKX", "word"),
  exchange("bybit", "Bybit"),
  exchange("kucoin", "KuCoin"),
  exchange("robinhood", "Robinhood"),
  exchange("phantom", "Phantom wallet"),
  exchange("metamask", "MetaMask"),
  exchange("pumpfun", "pump.fun"),
];

/**
 * Ordinary words that contain a substring term. Removed before matching, so "Trumpet Cat" or "Pineapple" are
 * not flagged. Lowercase, letters only.
 */
export const ALLOWED_WORDS: ReadonlySet<string> = new Set([
  "trumpet",
  "trumpets",
  "trumpeter",
  "strumpet",
  "pineapple",
  "pineapples",
  "barrons",
  "teslacoil",
]);

/**
 * Genuine mints that may use these names. Listed by address only: the same name on any other mint is flagged.
 * The official mints in known-assets.ts (USDC, USDT, wSOL, JUP, BONK, bridged BTC/ETH/BNB) are exempt too.
 */
export const CANONICAL_MINTS: readonly { mint: string; label: string; source: string }[] = [
  {
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    label: "dogwifhat (WIF)",
    source: "https://www.coingecko.com/en/coins/dogwifhat",
  },
  {
    mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
    label: "Raydium (RAY)",
    source: "https://www.coingecko.com/en/coins/raydium",
  },
  {
    mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
    label: "Pyth Network (PYTH)",
    source: "https://www.coingecko.com/en/coins/pyth-network",
  },
  {
    mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
    label: "Jito (JTO)",
    source: "https://www.coingecko.com/en/coins/jito-governance-token",
  },
];
