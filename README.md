# Stay Safe Token Check

Paste a Solana token's mint address and see, in a few seconds, what its creator can still do to holders and how much real money is behind it.

- **Web:** [check.wkalidev.com](https://check.wkalidev.com)
- **Telegram:** [@wkalidev_tokencheck_bot](https://t.me/wkalidev_tokencheck_bot)

> Data by Coingecko API

![Home page, desktop](docs/images/home-desktop.png)

## The problem

Most people who lose money on new Solana tokens never had a chance to see it coming. A creator who keeps the mint authority can print new supply and sell it into the pool. A creator who keeps the freeze authority can lock your tokens so you can never sell. And a token can look liquid when the "liquidity" is a spam pool priced against a fake coin, so the first real sale finds almost nothing on the other side.

All of this is public onchain, but reading it takes an explorer, a market data site and some knowledge of the token programs. Stay Safe Token Check reads it for you and says what it found in plain words.

## What it checks

| Check | Source | What it tells you |
| --- | --- | --- |
| Mint authority | Solana RPC | Whether someone can still create new tokens |
| Freeze authority | Solana RPC | Whether someone can freeze holders' tokens |
| Token-2022 extensions | Solana RPC | Permanent delegate, transfer hook, transfer fee and who can change it |
| Liquidity | CoinGecko onchain | Total USD in the pools, with spam pools left out |
| Pool age | CoinGecko onchain | How long the oldest of the top pools has existed |
| Volume vs liquidity | CoinGecko onchain | Trading far above liquidity, a common wash-trading sign |
| Holder concentration | CoinGecko onchain, RPC as fallback | How much of the supply the top 10 hold, with known pools and DEX programs separated out |

Each finding is a signal with a severity. The verdict follows fixed rules: **High risk** when a critical signal fires, **Caution** for warnings, **No major red flags found** when nothing fires. That last one is not a clean bill of health, and the page says so every time.

<table>
  <tr>
    <td><img src="docs/images/wsol-desktop.png" alt="Wrapped SOL result" /></td>
    <td><img src="docs/images/fresh-pool-desktop.png" alt="Result for a token from a pool created minutes earlier" /></td>
  </tr>
  <tr>
    <td>Wrapped SOL: nothing fired</td>
    <td>A token from a pool created minutes earlier ("Fresh pool" button)</td>
  </tr>
</table>

## What we found while testing

These are numbers we measured on the live site during development, not estimates.

- **USDC showed $56.88B of liquidity.** 19 of its 20 most traded pools were spam pools: pairs with a fake-priced token that claim billions in reserves with almost no trading. After leaving out pools whose reserves are far above their 24h volume, USDC showed $297.7M, which matched [GeckoTerminal's USDC page](https://www.geckoterminal.com/solana/tokens/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v). To compare today's figures yourself, open it next to [our USDC check](https://check.wkalidev.com/?mint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v); both move with the market. Those pools are now listed as ignored, with the amount they claimed, instead of silently dropped.
- **A fresh token showed 0% holder concentration instead of 99.88%.** Its holders were missing from the market data, and the empty list was read as "nobody holds much". Missing holder data is now treated as unknown, the RPC fallback fills it in, and a brand-new pool with unknown holders gets its own warning.
- **Regulated stablecoins are handled honestly.** USDC (Circle), USDT (Tether) and PYUSD (Paxos) keep mint and freeze authority on purpose, for sanctions and court orders. For those exact mint addresses the signals are shown as information that names the issuer, not hidden and not flagged as a rug risk. A token that copies the name or symbol gets no such treatment.

![USDC result, with the spam pool listed as ignored](docs/images/usdc-desktop.png)

## How the CoinGecko API is used

All calls are server-side, from `src/lib/coingecko/`, and every response is validated with zod before use.

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/networks/solana/tokens/{mint}` | Name, symbol and CoinGecko's token-level liquidity total across all pools |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Pools sorted by 24h volume: liquidity, volume, pool creation dates and spam pool detection |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Top holders by owner wallet, for holder concentration |
| `GET /onchain/networks/solana/new_pools` | The "Fresh pool" button: picks a token from a pool created in the last few minutes |

The Solana RPC (Helius in production) is used for what the market data cannot show: `getAccountInfo` for the mint's authorities and Token-2022 extensions, `getTokenLargestAccounts` as the holder fallback, and `getMultipleAccounts` to recognize pool and DEX program accounts among the top holders.

## Architecture

```mermaid
flowchart LR
  U[Browser] -->|GET /api/check?mint=| API[Next.js route]
  T[Telegram] -->|webhook| BOT[grammY bot]
  API --> CHK[checkToken, cached per mint]
  BOT --> CHK
  CHK --> CG[CoinGecko onchain API]
  CHK --> RPC[Solana RPC]
  CHK --> RULES[Scoring rules]
  BOT --> AI[Groq, optional]
  AI -. rejected, slow or off .-> RB[Rule-based text]
```

- **Next.js 16** (App Router) on Vercel. The page only talks to our own `/api/check` and `/api/fresh-pool` routes.
- **`checkToken`** runs the market and chain lookups in parallel and caches each result per mint (60 seconds for a complete result, 15 seconds for a partial one), so the web page and the bot share the work.
- **Scoring** is a set of plain rules in `src/lib/score/rules.ts`. No model decides the verdict.
- **Telegram bot** (grammY): `/check <mint>` or a pasted address gets the report, then a short "What this means" message. Reply to either with a question to ask about that token. The bot keeps no state: the mint is read back from the message you replied to.

## Security model

- **Read-only.** No wallet connection, no signatures, no private keys, no transactions, in the site or the bot.
- **Keys stay on the server.** They are read in one place (`src/lib/env.ts`), never sent to the browser, never logged. Errors are logged by kind only, because an RPC error message can contain the provider URL.
- **Every input and response is validated** with zod: mint addresses, query strings, CoinGecko and RPC responses, Telegram updates, model output.
- **Prompt injection.** Token names and symbols are chosen by whoever made the token. They are cleaned, length-capped and passed to the model in a field marked as untrusted data. In the bot they only ever appear inside a code span, so they cannot format text or create links. A follow-up only takes the mint address from the replied message, from a line of its own, and only from the bot's own messages.
- **Output validator.** An AI answer is thrown away, and the rule-based text used instead, if it contains the word "safe", buy or sell advice, price predictions, or any figure in digits or words. Figures only ever come from the report itself.
- **Rate limits.** 20 checks per minute per IP on the web, 10 per minute per Telegram chat, and 5 AI answers per minute and 30 per day per chat.
- **Secret scan** on every commit (pre-commit hook) and in CI, alongside lint, typecheck and tests on Node 22 and 24.

## AI layer

The bot can add a short explanation after each report and answer follow-up questions. It uses Groq's free tier (`openai/gpt-oss-20b` by default). It is optional: without a key, or when Groq is slow (8 second timeout), rate-limited, returns an error or writes an answer the validator rejects, the bot uses its rule-based explanations and glossary. AI text is always labelled as written by AI, and the verdict is never the model's.

The prompt tells the model to explain what the findings mean for someone thinking of buying, and what the check cannot see (the team, other programs' logic, whether large holders will sell). It never says a token is "safe".

## Limitations

- **Token accounts are not wallets.** When CoinGecko has no holder data, the RPC fallback counts token accounts. One person can own several, and pool vaults are included, so the figure is labelled "Top 10 token accounts" and can overstate or understate real concentration.
- **Pool age is the oldest of the top pools**, the 20 most traded. A token with more pools may have an older one we did not see. The label says which case applies.
- **Rate limits live in memory**, per server instance. They slow down a single client but are not a hard global limit.
- **Allowlists are hand-kept.** Regulated issuers (USDC, USDT, PYUSD) and known pool and DEX programs (Raydium, Orca, Meteora, pump.fun and others) are fixed lists with sources in the code. Anything not on them is treated as unknown.
- **It cannot see intent.** Who the team is, what other programs a token interacts with, and whether large holders will sell are outside an onchain check. A clean result is not an audit.

## Telegram

<!-- Screenshots to add: docs/images/bot-check.png, docs/images/bot-explain.png, docs/images/bot-followup.png -->
<table>
  <tr>
    <td><img src="docs/images/bot-check.png" alt="Bot reply to a check" width="260" /></td>
    <td><img src="docs/images/bot-explain.png" alt="What this means, written by AI" width="260" /></td>
    <td><img src="docs/images/bot-followup.png" alt="A follow-up question answered about the same token" width="260" /></td>
  </tr>
  <tr>
    <td>The report</td>
    <td>What this means</td>
    <td>A follow-up question</td>
  </tr>
</table>

## On mobile

<table>
  <tr>
    <td><img src="docs/images/home-mobile.png" alt="Home page on a phone" width="240" /></td>
    <td><img src="docs/images/bonk-mobile.png" alt="BONK result on a phone" width="240" /></td>
    <td><img src="docs/images/usdc-mobile.png" alt="USDC result on a phone" width="240" /></td>
  </tr>
</table>

## Run it locally

Requires Node 22.

```bash
npm install
cp .env.example .env.local   # fill in your own values, never commit this file
npm run dev
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `COINGECKO_API_KEY` | yes | CoinGecko API key |
| `COINGECKO_API_BASE` | no | CoinGecko API base URL |
| `SOLANA_RPC_URL` | no | Solana RPC endpoint (public mainnet by default) |
| `TELEGRAM_BOT_TOKEN` | for the bot | Bot token from BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | for the bot | Checked on every webhook call |
| `STAYSAFE_LLM_KEY` | no | Groq API key for AI explanations |
| `STAYSAFE_LLM_MODEL` | no | Groq model (default `openai/gpt-oss-20b`) |

Checks, the same as CI:

```bash
npm run scan:secrets && npm run lint && npm run typecheck && npm test
```

There are 410 tests (Vitest). They never touch the network: CoinGecko, the RPC, Telegram and Groq are all mocked.

`npm run capture` retakes the screenshots in this README from the live site with Playwright (dev only).

## License

MIT, see [LICENSE](LICENSE).

## Credits

- Market and holder data: [CoinGecko API](https://www.coingecko.com/en/api)
- Solana RPC: [Helius](https://www.helius.dev)
- AI explanations: [Groq](https://groq.com)
- Hero photo: Sora Shimazaki / Pexels

Built by [wkalidev](https://github.com/wkalidev) for the Long Tail hackathon (Superteam x CoinGecko, December 2026).
