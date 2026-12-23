// Curated names that scam tokens borrow: famous people (founders, investors, heads of state and politicians),
// AI and tech brands, consumer brands, major tokens and stablecoins, exchanges and wallets. Edit this file to add
// or remove terms; tests/score/impersonation.test.ts covers the matching rules and known false positives.
//
// What this list is: names that unofficial tokens borrow to look endorsed or connected, collected because that
// borrowing is a common scam pattern. It is not a judgment about the people, companies or projects named, and a
// flag never says they did anything: it says this token uses their name without being theirs. Genuine tokens of
// a listed name are exempt by mint address (CANONICAL_MINTS below, and the official mints in known-assets.ts).
//
// Terms are written lowercase, letters and digits only. How a term matches:
// - "substring": anywhere in the name or symbol, spaces and punctuation removed ("Claudeligula" contains "claude").
//   Only for terms long and distinctive enough not to hide inside ordinary words (see ALLOWED_WORDS).
// - "word": a whole word of the name, or the whole symbol ("Elon Doge" matches "elon", "Elongated" does not).
// - "exact": the whole name or the whole symbol, nothing else. For very short tickers ("sol", "eth") that are
//   parts of countless unrelated names.

export type TermCategory = "person" | "ai_tech" | "brand" | "token" | "exchange";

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
const brand = (term: string, display: string, match: ImpersonationTerm["match"] = "substring"): ImpersonationTerm => ({
  term,
  display,
  category: "brand",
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
  // Famous people: heads of state and politicians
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
  person("vance", "JD Vance", "word"),
  person("xijinping", "Xi Jinping"),
  person("jinping", "Xi Jinping"),
  person("modi", "Narendra Modi", "word"),
  person("macron", "Emmanuel Macron"),
  person("bukele", "Nayib Bukele"),
  person("netanyahu", "Benjamin Netanyahu"),
  person("erdogan", "Recep Tayyip Erdogan"),
  person("kimjongun", "Kim Jong Un"),
  person("trudeau", "Justin Trudeau"),
  person("starmer", "Keir Starmer"),
  person("pelosi", "Nancy Pelosi"),
  person("desantis", "Ron DeSantis"),
  person("rfk", "Robert F. Kennedy Jr.", "word"),

  // Famous people: tech founders, billionaires and crypto figures
  person("billgates", "Bill Gates"),
  person("zuck", "Mark Zuckerberg", "word"),
  person("samaltman", "Sam Altman"),
  person("altman", "Sam Altman", "word"),
  person("cz", "Changpeng Zhao (CZ)", "exact"),
  person("czbinance", "Changpeng Zhao (CZ)"),
  person("anatoly", "Anatoly Yakovenko", "word"),
  person("brianarmstrong", "Brian Armstrong"),
  person("cathiewood", "Cathie Wood"),
  person("buffett", "Warren Buffett"),
  person("jensenhuang", "Jensen Huang"),
  person("justinsun", "Justin Sun"),
  person("durov", "Pavel Durov"),
  person("markcuban", "Mark Cuban"),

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

  // Consumer brands
  brand("nike", "Nike", "word"),
  brand("adidas", "Adidas"),
  brand("disney", "Disney"),
  brand("netflix", "Netflix"),
  brand("youtube", "YouTube"),
  brand("facebook", "Facebook"),
  brand("instagram", "Instagram"),
  brand("whatsapp", "WhatsApp"),
  brand("tiktok", "TikTok"),
  brand("twitter", "Twitter / X"),
  brand("paypal", "PayPal"),
  brand("mastercard", "Mastercard"),
  brand("blackrock", "BlackRock"),
  brand("starbucks", "Starbucks"),
  brand("mcdonalds", "McDonald's"),
  brand("cocacola", "Coca-Cola"),
  brand("walmart", "Walmart"),
  brand("samsung", "Samsung"),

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
  token("dogecoin", "Dogecoin (DOGE)"),
  token("doge", "Dogecoin (DOGE)", "exact"),
  token("shibainu", "Shiba Inu (SHIB)"),
  token("shib", "Shiba Inu (SHIB)", "exact"),
  token("pepe", "Pepe (PEPE)", "exact"),
  token("ripple", "XRP (Ripple)", "word"),
  token("xrp", "XRP (Ripple)", "exact"),
  token("cardano", "Cardano (ADA)"),
  token("ada", "Cardano (ADA)", "exact"),
  token("chainlink", "Chainlink (LINK)"),
  token("link", "Chainlink (LINK)", "exact"),
  token("uniswap", "Uniswap (UNI)"),
  token("uni", "Uniswap (UNI)", "exact"),
  token("avax", "Avalanche (AVAX)", "exact"),
  token("polkadot", "Polkadot (DOT)"),
  token("litecoin", "Litecoin (LTC)"),
  token("ltc", "Litecoin (LTC)", "exact"),
  token("tron", "TRON (TRX)", "exact"),
  token("trx", "TRON (TRX)", "exact"),
  token("toncoin", "Toncoin"),
  token("sui", "Sui", "exact"),
  token("aptos", "Aptos"),
  token("arbitrum", "Arbitrum"),
  token("hyperliquid", "Hyperliquid"),
  token("worldcoin", "Worldcoin (WLD)"),
  token("wld", "Worldcoin (WLD)", "exact"),
  token("xlm", "Stellar (XLM)", "exact"),
  token("pinetwork", "Pi Network"),
  token("pudgypenguins", "Pudgy Penguins (PENGU)"),
  token("pengu", "Pudgy Penguins (PENGU)", "exact"),
  token("ethena", "Ethena USDe"),
  token("usde", "Ethena USDe", "exact"),
  token("pyusd", "PayPal USD (PYUSD)", "exact"),
  token("fdusd", "First Digital USD (FDUSD)", "exact"),
  token("dai", "Dai", "exact"),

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
    mint: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN",
    label: "Official Trump (TRUMP)",
    source: "https://www.coingecko.com/en/coins/official-trump",
  },
  {
    mint: "LinkhB3afbBKb2EQQu7s7umdZceV3wcvAUJhQAfQ23L",
    label: "Chainlink (LINK)",
    source: "https://www.coingecko.com/en/coins/chainlink",
  },
  {
    mint: "DEkqHyPN7GMRJ5cArtQFAWefqbZb33Hyf6s5iCwjEonT",
    label: "Ethena USDe",
    source: "https://www.coingecko.com/en/coins/ethena-usde",
  },
  {
    mint: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
    label: "PayPal USD (PYUSD)",
    source: "https://www.coingecko.com/en/coins/paypal-usd",
  },
  {
    mint: "9zNQRsGLjNKwCUU5Gq5LR8beUCPzQMVMqKAi3SSZh54u",
    label: "First Digital USD (FDUSD)",
    source: "https://www.coingecko.com/en/coins/first-digital-usd",
  },
  {
    mint: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv",
    label: "Pudgy Penguins (PENGU)",
    source: "https://www.coingecko.com/en/coins/pudgy-penguins",
  },
  {
    mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
    label: "Jito (JTO)",
    source: "https://www.coingecko.com/en/coins/jito-governance-token",
  },
];
