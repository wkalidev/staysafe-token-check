# Stay Safe Token Check

Paste a Solana token address, get a plain-language risk card in a few seconds. On the web or straight from Telegram.

**Live: [check.wkalidev.com](https://check.wkalidev.com)**

Built for the people who keep getting rugged by fresh memecoins: no jargon, just what looks wrong and what to do about it.

> Data by Coingecko API

## What it checks

- **Market side (CoinGecko onchain API):** liquidity, 24h volume, pool age, sharp price moves.
- **Chain side (Solana RPC):** can the creator still mint new tokens? Can they freeze your balance? How much do the top holders own?
- **Verdict:** a transparent score computed from clear rules, then explained in simple words.

It gives a risk score, not a guarantee. A low score never means "safe to buy".

## Security model

- **Read-only, always.** No wallet connection, no seed phrase, no signature, no transaction. Ever.
- **Keys stay on the server.** API keys live in environment variables, never in the browser or in git.
- **Strict input.** Only valid base58 Solana addresses are accepted; everything else is rejected.
- **Rate limited** per user to protect the API quota.
- **Secret scan** runs on every commit (pre-commit hook) and in CI.

## Stack

Next.js (App Router) · TypeScript strict · zod · Solana Kit · grammY (Telegram) · Vitest · Vercel

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in your own keys, never commit this file
npm run dev
```

Checks before pushing:

```bash
npm run scan:secrets
npm run lint
npm run typecheck
npm test
```

## Status

Work in progress for the Long Tail hackathon (Superteam x CoinGecko API, December 2026).

## Credits

- Hero photo: Sora Shimazaki / Pexels

## License

MIT, by [wkalidev](https://github.com/wkalidev)
