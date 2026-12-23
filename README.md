# Stay Safe Token Check

Paste a Solana token's mint address and see, in a few seconds, what its creator can still do to holders and how much real money is behind it.

- **Web:** [check.wkalidev.com](https://check.wkalidev.com)
- **Telegram:** [@wkalidev_tokencheck_bot](https://t.me/wkalidev_tokencheck_bot)
- **Demo video (2 min):** [youtu.be/_kqTK9ckdGI](https://youtu.be/_kqTK9ckdGI)

> Data by CoinGecko API

![Home page, desktop](docs/images/home-desktop.png)

## Live feed

The home page is a live security hub. Its center column is a logbook of the tokens checked on the site and
by the daily new-pool scout: one line per token with when it was spotted, an identicon drawn from the mint, the name and symbol, a
verdict stamp, NEW (first pool under 24 hours old) / HOT / IMPERSONATION badges, up to three reasons and a link to the full check. Tabs filter it
(Latest, Flagged, No major red flags, Impersonation) and a toggle shows the scout's tokens only. The side panel counts
the last 24 hours and lists the five riskiest new tokens: flagged, first pool under a week old, never a
token on the verified lists.

When a token borrows a famous name, that is the first reason everywhere a short list of reasons appears: the logbook,
the riskiest-tokens list, the share image, the bot and the daily brief. The other reasons follow by severity.

<table>
  <tr>
    <td width="30%"><img src="docs/images/rail-desktop.png" alt="Today's counts and the riskiest new tokens, two of them flagged for impersonation" /></td>
    <td><img src="docs/images/report-card.png" alt="Watch report share image: verdict stamp, token and top reasons" /></td>
  </tr>
  <tr>
    <td>Riskiest new tokens today</td>
    <td>The watch report a shared link previews as</td>
  </tr>
</table>

There is nothing visitors can post. Every record is built by our code from a finished check, holds no personal data
(no IP, no wallet, nothing about who ran the check) and is served read-only by `/api/feed`, rate limited and cached
for 60 seconds. Token names are hostile input: they are cleaned, shortened, withheld when they carry a link and never
rendered as HTML; token images are never loaded. Details in [AUDIT.md](AUDIT.md#4b-live-feed-apifeed-added-after-the-audit).

A shared report link previews as a watch report: the verdict stamp, the token, the check date and the top reasons,
drawn by `/api/report-image` from the feed record. That route never runs a check or calls an outside service; a token
not in the feed gets the generic card. Details in [AUDIT.md](AUDIT.md#4c-report-share-image-apireport-image-added-with-the-redesign).

## The watchtower

On a desktop the hero is a small 3D scene: a lighthouse whose searchlight sweeps a shoreline of floating blocks.
Run a check and the beam spins up, locks onto a block, and the block lights up in the verdict's color. It is built
with three.js from code primitives (no downloaded models or textures), fetched only after the page is usable, paused
when off screen, and never loaded on phones, under reduced motion, without WebGL or on a software renderer (VMs,
machines without a GPU): those get the SVG radar. If the scene still averages under 30 fps, it hands back to the radar
for the rest of the visit.

![The 3D hero reacting to a check](docs/images/hero-3d.gif)

## The problem

Most people who lose money on new Solana tokens never had a chance to see it coming. A creator who keeps the mint authority can print new supply and sell it into the pool. A creator who keeps the freeze authority can lock your tokens so you can never sell. And a token can look liquid when the "liquidity" is a spam pool priced against a fake coin, so the first real sale finds almost nothing on the other side.

All of this is public onchain, but reading it takes an explorer, a market data site and some knowledge of the token programs. Stay Safe Token Check reads it for you and says what it found in plain words.

## What it checks

| Check | Source | What it tells you |
| --- | --- | --- |
| Mint authority | Solana RPC | Whether someone can still create new tokens. On a listed bridged mint (Wormhole WBTC, WETH, WBNB) it is noted as info only when the authority is exactly the bridge's own account; any other authority stays critical |
| Freeze authority | Solana RPC | Whether someone can freeze holders' tokens |
| Token-2022 extensions | Solana RPC | Permanent delegate, transfer hook, transfer fee and who can change it, accounts that start frozen, non-transferable and pausable tokens, confidential transfers, changeable displayed balances, mint close authority. An extension we do not recognize is a warning, never ignored |
| Liquidity | CoinGecko onchain | Total USD in the pools, with spam pools left out |
| Pool age | CoinGecko onchain | How long the oldest of the top pools has existed |
| Volume vs liquidity | CoinGecko onchain | Trading far above liquidity, a common wash-trading sign |
| Holder concentration | CoinGecko onchain, RPC as fallback | How much of the supply the top 10 hold, with known pools and DEX programs separated out |
| Impersonation | CoinGecko onchain, curated list | A name or symbol borrowing a famous person (founders, investors, heads of state and politicians), a tech or consumer brand, a major token or an exchange (`Trump Accounts`, `Claudeligula`, `Bill Gates`, `ElonMuskDoge`), after folding look-alike letters, accents, leetspeak and mixed scripts. Short names only match as a whole word or the whole name or symbol. Genuine mints of those projects are exempt by address. The list in `src/lib/score/impersonation-terms.ts` targets a scam pattern, not the people or companies named |
| Copycat name | CoinGecko onchain, allowlist | The name or symbol of a well-known asset (BTC, ETH, SOL, USDC, USDT, XMR, BNB, JUP, BONK) on a mint that is not one of its official ones. Official mints, bridged variants included, are listed with sources in `src/lib/score/known-assets.ts`; an asset with no Solana token, like Monero, has no official mint at all |

**Verified lists.** A few lists, all keyed by mint address and never by name, keep well-known tokens from being misread: the official mints of major assets (bridged ones included, with the bridge's expected authority), regulated stablecoin issuers whose freeze and mint powers are shown as information, established projects whose treasury wallets are labeled, and the genuine mints of names on the impersonation list. Each entry has a source in the code. A token copying a name on these lists gets none of their treatment.

### How verdicts work

Each finding is a signal with a severity. The verdict follows fixed rules: **High risk** when a critical signal fires, **Caution** for warnings (an impersonation, a copycat name, an unknown extension or unchecked holders are each enough on their own), **Not enough data** when the mint, the market or the holders could not be read, and **No major red flags found (not a guarantee)** only when all three were checked and nothing serious fired. The page says every time that a clean result is not an audit.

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

## How CoinGecko API is used

All calls are server-side, from `src/lib/coingecko/`, and every response is validated with zod before use.

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/networks/solana/tokens/{mint}` | Name, symbol and CoinGecko's token-level liquidity total across all pools |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Pools sorted by 24h volume: liquidity, volume, pool creation dates and spam pool detection |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Top holders by owner wallet, for holder concentration |
| `GET /onchain/networks/solana/new_pools` | The "Fresh pool" button: picks a token from a pool created in the last few minutes. Also the scout's fallback source |
| `GET /onchain/pools/megafilter` | The daily scout: Solana pools created in the last 24 hours with at least $2,000 of liquidity and $1,000 of 24h volume, most traded first |

Every screen and message built on this data says "Data by CoinGecko API": the web page, each bot report, explanation and follow-up about a token, and the scout's daily brief.

## How Solana is used

CoinGecko shows the market. The chain shows what the token's creator can still do, so the mint itself is read from a Solana RPC (Helius in production), read-only:

| RPC method | Used for |
| --- | --- |
| `getAccountInfo` | The mint account: mint and freeze authorities, supply, and Token-2022 extensions (permanent delegate, transfer hook, transfer fee and who can change it) |
| `getTokenLargestAccounts` | The 20 largest token accounts, as the holder fallback when CoinGecko has no holder data |
| `getMultipleAccounts` | The owners of those accounts, to recognize pool and DEX program accounts among the top holders |

The raw account data is decoded and validated with zod; nothing is signed or sent.

## Autonomous agent

The **new-pool scout** runs on its own once a day and posts a short brief to a Telegram channel: which of the day's new Solana tokens the check flags and why, and which raise no major red flag.

1. **Find.** Vercel Cron calls `/api/scout` at 12:00 UTC. The scout asks CoinGecko's megafilter for Solana pools created in the last 24 hours with real liquidity and trading (falling back to `new_pools`), skips the quote side (SOL, USDC, USDT) and keeps the first 20 base tokens.
2. **Check.** Each token goes through the same `checkToken` as the site and the bot, three at a time, sharing its cache. A check that fails is counted and logged by error kind, and the run goes on.
3. **Rank.** High risk first, then the tokens with more critical and warning findings, then thinner liquidity. Tokens where nothing fired are listed by liquidity.
4. **Post.** One message: the five worst flagged tokens with their top two reasons, up to three with "No major red flags found (not a guarantee)", each linked to its full check on [check.wkalidev.com](https://check.wkalidev.com), and "Data by CoinGecko API" at the end.

It is built to be trusted without anyone watching:

- **Every figure comes from the checks.** Reasons are the check's own findings, word for word ("Mint authority is active", "Total liquidity is $4,662", "Top 10 token accounts hold 88.18% of supply"). The optional one-line AI summary sees only words of ours: the share of tokens flagged and the commonest findings, each with its own share ("most", "some"), and never a token name or a number. It goes through the same validator as the bot, with one corrective retry, and falls back to a rule-based sentence. It is labeled as written by AI.
- **Once a day, even if retried.** Each brief is pinned in the channel, and a run first reads the pinned message: if today's brief is there, it stops before spending any API call. The same instance also remembers the last day it posted, and concurrent triggers share one run.
- **Never public.** `/api/scout` answers only with `Authorization: Bearer <CRON_SECRET>`, compared in constant time. Without `CRON_SECRET` the route does not exist (404).
- **Untrusted names stay inert.** Token names only appear inside code spans, so a name like `SAFE 100x](https://…)` can neither format the message nor create a link.
- **Always fits one message.** Token names are attacker-chosen and escaping can double them, so the brief shrinks step by step (fewer tokens, fewer reasons, then a short summary) until it is under Telegram's 4096-character limit.
- **Never "safe", never advice.** The brief says "No major red flags found (not a guarantee)", shows the emoji legend and ends with "Automated checks, not an audit and not financial advice."

A manual run, for example after changing the channel:

```bash
curl -X POST https://check.wkalidev.com/api/scout -H "Authorization: Bearer $CRON_SECRET"
```

It answers with what it did (`posted`, with counts, or `already_posted`).

## Architecture

```mermaid
flowchart LR
  U[Browser] -->|page, per-request CSP nonce| PX[src/proxy.ts]
  U -->|GET /api/check?mint=, CDN-cached per mint| API[Next.js route]
  T[Telegram] -->|webhook| BOT[grammY bot]
  API --> CHK[checkToken, cached per mint]
  BOT --> CHK
  CHK -->|circuit breaker| CG[CoinGecko onchain API]
  CHK -->|circuit breaker| RPC[Solana RPC]
  CHK --> RULES[Scoring rules]
  CRON[Vercel Cron, daily] -->|Bearer secret| SC[New-pool scout]
  SC -->|megafilter, new_pools| CG
  SC --> CHK
  SC -->|one brief, pinned| CH[Telegram channel]
  BOT --> AI[Groq, optional]
  SC --> AI
  AI -. rejected, slow or off .-> RB[Rule-based text]
```

- **Next.js 16** (App Router) on Vercel. The page only talks to our own `/api/check` and `/api/fresh-pool` routes. It renders per request so each response carries a fresh CSP nonce.
- **`checkToken`** runs the market and chain lookups in parallel and caches each result per mint (60 seconds for a complete result, 15 seconds for a partial one), so the web page and the bot share the work.
- **Scoring** is a set of plain rules in `src/lib/score/rules.ts`. No model decides the verdict.
- **Telegram bot** (grammY): `/check <mint>` or a pasted address gets the report, then a short "What this means" message. `USDC`, `USDT`, `SOL` and `wSOL` are also accepted: the bot checks their official mint and says which one it used. Any other symbol is refused, since anyone can create a token with any symbol. The AI explanation is kept for an hour per token and findings, so asking about the same token again costs no model call. Ask a question within ten minutes, or reply to either message at any time, and the answer is about that token. For a reply, the mint is read back from the message you replied to. Otherwise the bot uses the last token it reported in that private chat, kept only in the server instance's memory; if another instance answers, a question that names a known term gets its definition instead.

## Security

Security was audited before the UI work and gated it: every Critical and High finding is fixed and covered by a test. The threat model, the findings with their commits and tests, the trade-offs and a red-team log are in [AUDIT.md](AUDIT.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

- **Read-only.** No wallet connection, no signatures, no private keys, no transactions, in the site or the bot.
- **Keys stay on the server.** They are read in one place (`src/lib/env.ts`) and checked once at start-up, with problems logged by field name only. CI builds the app and fails if a server-only variable name, a provider host or a secret value appears in the browser bundle (`npm run check:bundle`). Errors are logged by kind only, because an RPC error message can contain the provider URL.
- **Every input and response is validated** with zod: mint addresses, query strings, CoinGecko and RPC responses, Telegram updates, model output.
- **Hostile token metadata.** Names, symbols and pool names are cleaned at ingest (control and bidi characters, zero-width characters, length caps). In Telegram they only ever appear inside a code span; on the site React renders them as text; shared links never include them.
- **Prompt injection.** Token names reach the model in a field marked as untrusted data. An AI answer is thrown away, and the rule-based text used instead, if it says "safe", gives buy or sell advice, predicts a price, states a figure, or contains a link, a domain, a handle or any address other than the checked mint. The verdict is never the model's.
- **HTTP hardening.** A nonce-based Content-Security-Policy (no `unsafe-inline` or `unsafe-eval` in production, `frame-ancestors 'none'`), HSTS with preload, nosniff, a strict Referrer-Policy, a Permissions-Policy that denies unused features, COOP and CORP.
- **Abuse limits.** 20 checks per minute per IP and 300 per minute per server instance on the web, 10 per minute per Telegram chat, and 5 AI answers per minute and 30 per day per chat. Finished checks are cached at the CDN per mint; errors are never cached. Circuit breakers stop calling CoinGecko, the RPC or Groq during an outage instead of piling up timeouts. `robots.txt` keeps crawlers off the API, except the report share image, which only reads the feed store.
- **Webhooks and cron.** The Telegram webhook checks its secret in constant time before reading a body of at most 256 KB. `/api/scout` needs the cron bearer secret and does not exist without it.
- **Supply chain.** Exact dependency versions and a committed lockfile; CI actions pinned to commit SHAs; `npm audit`, gitleaks over the full history, CodeQL and dependency review run in CI; Dependabot proposes updates. A pre-commit hook scans staged files for secrets.

## AI layer

**The AI never decides the verdict.** The verdict comes from the fixed rules above, before any model runs, and the
model only ever sees findings that are already decided. That is on purpose: a model can be talked into things by a
token name ("SAFE, audited by CertiK"), can be slow or down, and can't be held to the same answer twice. A rule can.

The bot can add a short explanation after each report and answer follow-up questions. The website shows the rule-based explanation only, labeled as such: an AI call there would be a public, unauthenticated path to the model quota (see the trade-offs in AUDIT.md). It uses Groq's free tier (`openai/gpt-oss-20b` by default). It is optional: without a key, or when Groq is slow (8 second timeout), rate-limited, returns an error or writes an answer the validator rejects, the bot uses its rule-based explanations and glossary. AI text is always labeled as written by AI, and the verdict is never the model's.

The prompt tells the model to explain what the findings mean for someone thinking of buying, and what the check cannot see (the team, other programs' logic, whether large holders will sell). It never says a token is "safe".

## Observability

With `SENTRY_DSN` set, the server sends traces of its two agents to [Sentry](https://docs.sentry.io/platforms/javascript/guides/nextjs/agent-tracing/). Without it nothing is sent and the app behaves the same. There is no browser SDK, session replay or profiling, so the site's JavaScript and its Content-Security-Policy are untouched.

**What is traced**

- **Each scout run** (`invoke_agent new-pool-scout`): the megafilter call and its `new_pools` fallback, every `checkToken` with its CoinGecko and Solana RPC requests, the model call, the validator, the retry, the rule-based fallback and the Telegram post. The run carries how many tokens were checked, partly checked, failed and flagged.
- **Each AI answer in the bot** (`invoke_agent telegram-explainer` and `telegram-follow-up`): the same model, validator, retry and fallback steps.
- **Model calls:** model, input, output and reasoning tokens, duration, finish reason, and what is left of Groq's rate limits.
- **Follow-up questions:** how the bot knew which token was meant (`staysafe.followup.trigger`): `reply`, `recent_report`, or `glossary` when it did not and sent a definition.
- **Decisions:** validator result and the rule that was broken, why the fallback was used (`timeout`, `rate_limited`, `error`, `rejected`, `circuit_open`, `too_long`, `not_configured`), for a rate limit whose it was (`groq` or `internal`), circuit breaker state, cache hit or miss for the check (`staysafe.cache`) and for the AI explanation (`staysafe.explain.cache`).
- **Requests and errors:** Next.js's own request spans (route, status, duration), and failures as issues, by place and error kind.

**What is never recorded**

- Prompts, model answers and Telegram messages. Telegram ids, usernames and names. The token a Telegram user asked about.
- Visitors' IP addresses, headers, cookies, request bodies and query strings.
- Keys and secrets. The SDK's automatic HTTP tracing is off, because outgoing URLs contain the bot token and can contain the RPC key. Reported errors carry a kind, never the original message, and everything sent goes through a redaction step (`src/lib/observability/options.ts`).

## Performance

Lighthouse on the live home page, measured with PageSpeed Insights (December 23, 2026):

| | Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- | --- |
| Desktop | 100 | 100 | 100 | 100 |
| Mobile | 100 | 100 | 100 | 100 |

On mobile, Lighthouse simulates a phone CPU about four times slower than a laptop; what costs most there is starting
the JavaScript (about a second) and laying out the hub. The 3D scene is never loaded on phones.

## Limitations

- **Token accounts are not wallets.** When CoinGecko has no holder data, the RPC fallback counts token accounts. One person can own several, and pool vaults are included, so the figure is labeled "Top 10 token accounts" and can overstate or understate real concentration.
- **Pool age is the oldest of the top pools**, the 20 most traded. A token with more pools may have an older one we did not see. The label says which case applies.
- **Rate limits live in memory**, per server instance, with no shared store. The per-mint CDN cache and the global per-instance limit absorb most abuse; a platform firewall rule is the backstop.
- **Risk meter, not a score.** The gauge shows which verdict band a token falls in. The checks are rules, not a calibrated probability, so the page never shows a precise-looking number.
- **Allowlists are hand-kept.** Regulated issuers (USDC, USDT, PYUSD), known pool and DEX programs (Raydium, Orca, Meteora, pump.fun and others) the official mints of well-known assets and the bridges' expected authorities are fixed lists with sources in the code. Anything not on them is treated as unknown, and a copycat using a name we do not list is not flagged.
- **It cannot see intent.** Who the team is, what other programs a token interacts with, and whether large holders will sell are outside an onchain check. A clean result is not an audit.

## Telegram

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
| `CRON_SECRET` | for the scout | At least 16 characters. Vercel Cron sends it; manual runs must too |
| `SCOUT_CHANNEL_ID` | for the scout | `@channelname` or `-100…` id of the channel the bot posts the brief to |
| `KV_REST_API_URL` | no | Upstash Redis REST URL for the live feed and cached AI explanations (https). Without it both are kept per instance |
| `KV_REST_API_TOKEN` | no | Upstash Redis REST token for the same store |
| `SENTRY_DSN` | no | Sentry DSN for server-side traces (see Observability). Without it nothing is sent |

All variables are server side; there are no `NEXT_PUBLIC_` variables.

Checks, the same as CI:

```bash
npm run scan:secrets && npm run lint && npm run typecheck && npm test
npm run build && npm run check:bundle
```

There are over 1,000 tests (Vitest), including security regression tests for every audit finding. They never touch the network: CoinGecko, the RPC, Telegram and Groq are all mocked.

`npm run capture` retakes the screenshots in this README from the live site with Playwright (dev only).

## License

MIT, see [LICENSE](LICENSE).

## Credits

- Market data: [CoinGecko API](https://www.coingecko.com/en/api). Holder data: CoinGecko API, or the Solana RPC when CoinGecko does not list the token.
- Solana RPC: [Helius](https://www.helius.dev)
- AI explanations: [Groq](https://groq.com)

Built by [wkalidev](https://github.com/wkalidev) for the Long Tail hackathon (Superteam x CoinGecko, December 2026).
