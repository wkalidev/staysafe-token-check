# Submission text (Superteam Earn)

Long Tail hackathon, Superteam x CoinGecko. One version per track, same facts.

- Live site: https://check.wkalidev.com
- Telegram bot: https://t.me/wkalidev_tokencheck_bot
- Code: https://github.com/wkalidev/staysafe-token-check

---

## Track: AI Agents

**Project name:** Stay Safe Token Check

**One line:** A Telegram agent that checks a Solana token onchain and explains the risks in plain words, with an AI layer that is allowed to explain but never to decide.

**Description:**

Paste a Solana mint address into @wkalidev_tokencheck_bot and it runs a full check: whether the creator can still mint or freeze, Token-2022 extensions such as permanent delegates and transfer hooks, liquidity with spam pools left out, pool age, and holder concentration. Market and holder data come from the CoinGecko onchain API; the token's authorities and extensions come from a Solana RPC.

After the report, the bot sends a short "What this means" message written by an LLM (Groq, `openai/gpt-oss-20b`). Ask a question within ten minutes, or reply to either message at any time, and the answer is about that token. For a reply, the bot reads the mint back from the message you replied to; otherwise it uses the last token it reported in that chat, kept in memory only. Either way it runs the check again from cache.

The interesting part is what the model is not allowed to do:

- The verdict comes from fixed scoring rules. The model sees it as final and cannot change it.
- Every answer goes through a validator. It is thrown away if it says "safe", gives buy or sell advice, predicts prices, or writes any figure in digits or words, since figures must come from the report itself. An early live answer turned a $1.3M liquidity figure into "about one and a half million dollars"; that answer is now a regression test.
- Token names are written by whoever made the token. They reach the model only as cleaned, length-capped data in a field marked untrusted, and in Telegram they only appear inside a code span.
- When the model is off, slow, rate-limited or rejected, the bot falls back to written explanations and a glossary. AI text is always labeled.

It is read-only: no wallet, no signatures, no keys, no transactions.

**How the CoinGecko API is used:** `/onchain/networks/solana/tokens/{mint}` for name, symbol and total liquidity, `/tokens/{mint}/pools` for liquidity, volume, pool age and spam pool detection, `/tokens/{mint}/top_holders` for holder concentration, and `/onchain/networks/solana/new_pools` to find tokens from pools created minutes ago.

---

## Track: Consumer Apps

**Project name:** Stay Safe Token Check

**One line:** Paste a Solana token address and see, in a few seconds, what its creator can still do to you and how much real money is behind it.

**Description:**

Most people who lose money on new Solana tokens could not have seen it coming without an explorer, a market data site and some knowledge of the token programs. A creator who keeps the mint authority can print supply and sell it. One who keeps the freeze authority can stop you from ever selling. And "liquidity" can be a spam pool priced against a fake coin.

Stay Safe Token Check reads all of that for you, on the web at check.wkalidev.com and in Telegram. You get a verdict (High risk, Caution, or No major red flags found), each signal explained in plain words, and the raw facts behind it. A "Fresh pool" button checks a token from a pool created a few minutes ago, which is where a lot of rugs start.

What testing taught us, with numbers we measured:

- USDC first showed $56.88B of liquidity, because 19 of its top 20 pools were spam pools with fake prices. With those left out it showed $297.7M, matching GeckoTerminal.
- A fresh token showed 0% holder concentration instead of 99.88%, because missing holder data was read as "nobody holds much". Missing data is now treated as unknown and filled from the chain.
- Regulated stablecoins (Circle's USDC, Tether's USDT, Paxos's PYUSD) keep mint and freeze powers on purpose. They are shown as information naming the issuer, not as a rug warning, and only for their exact addresses.

The wording never promises anything: a clean result says "no major red flags", never "safe", and every page says it is not an audit. It works on a phone, in a dark or light theme, with reduced motion respected. It never asks for a wallet.

**How the CoinGecko API is used:** `/onchain/networks/solana/tokens/{mint}` for name, symbol and total liquidity, `/tokens/{mint}/pools` for liquidity, volume, pool age and spam pool detection, `/tokens/{mint}/top_holders` for holder concentration, and `/onchain/networks/solana/new_pools` for the Fresh pool button.

---

## Short summary (under 280 characters)

Stay Safe Token Check: paste a Solana mint, see if the dev can still mint or freeze, how much real liquidity there is (spam pools removed) and who holds the supply. Web and Telegram, read-only, no wallet. Data by CoinGecko API. check.wkalidev.com
