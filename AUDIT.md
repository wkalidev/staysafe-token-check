# Security audit: Stay Safe Token Check

Scope: this repository at commit `2b1afc8` (web app on check.wkalidev.com, the Telegram bot @wkalidev_tokencheck_bot,
the daily new-pool scout that posts to t.me/wkalidev_alerts, CI and dependencies).
Audit date: 2026-12-13. Auditor: wkalidev.

The product is read-only: it never connects a wallet, signs, or touches a private key. That removes the worst class of
risk. What is left is protecting the API keys and their quotas, the channel's reputation, and above all the
**correctness of the verdict**: a wrong "no red flags" on a scam is the most damaging bug this product can have, so it
is treated as a security bug here.

## 1. Threat model

### Assets

| Asset | Why it matters |
| --- | --- |
| CoinGecko API key (Analyst plan) | Paid quota; leak or abuse means outage or cost |
| Solana RPC URL (may embed a Helius key) | Same; the URL itself is a secret |
| Groq key (`STAYSAFE_LLM_KEY`) | Free-tier quota; abuse disables AI explanations |
| Telegram bot token, webhook secret, `CRON_SECRET` | Whoever holds them can post as the bot in the channel |
| Channel reputation (t.me/wkalidev_alerts) | One wrong "no red flags" on a rug, or a phishing link, ends trust |
| Users' trust in verdicts | The whole product |
| Vercel / GitHub accounts | Deploy and supply chain |

### Attackers and vectors

Likelihood / impact: L = low, M = medium, H = high.

| # | Vector | Likelihood | Impact | Mitigation | Test |
| --- | --- | --- | --- | --- | --- |
| T1 | Malicious token metadata (name, symbol) rendered in the web UI: XSS | M | H | React escaping only, no `dangerouslySetInnerHTML` with data; names cleaned at ingest (control, bidi, zero-width removed, length capped); strict nonce CSP as a second layer | `tests/coingecko/token-text.test.ts`, `tests/security/headers.test.ts` |
| T2 | Same metadata in Telegram: Markdown injection, fake links, RTL spoofing | H | H | MarkdownV2 with full escaping, names only inside code spans, `cleanName` strips Cc/Cf (bidi overrides, zero-width) and truncates | `tests/telegram/reply.test.ts`, `tests/scout/scout.test.ts` |
| T3 | Prompt injection through token metadata or a user's question into the LLM | H | M | Metadata is passed as delimited, labelled-untrusted JSON; the model never decides the verdict; output validator (length, "safe", advice, price talk, figures, **links, addresses, handles**) with rule-based fallback | `tests/explain/ai.test.ts` |
| T4 | Quota burn / DoS through `/api/check` and `/api/fresh-pool` | H | M | Per-IP and global per-instance limits with `Retry-After`, per-mint result cache, CDN cache on successful checks, circuit breakers on providers, Vercel firewall rule (manual) | `tests/rate-limit.test.ts`, `tests/api/check-route.test.ts`, `tests/net/breaker.test.ts` |
| T5 | Forged Telegram webhook calls | M | M | `X-Telegram-Bot-Api-Secret-Token` compared in constant time; body size capped; envelope validated | `tests/api/telegram-route.test.ts` |
| T6 | Forged cron calls (scout runs on demand, double posts) | M | M | `Authorization: Bearer CRON_SECRET`, constant time; 404 when unset; idempotent per UTC day (pinned brief + in-instance memory) | `tests/api/scout-route.test.ts`, `tests/scout/scout.test.ts` |
| T7 | SSRF through metadata URIs | L | H | The app never fetches a URL taken from token data: metadata URIs and images are not read server-side and not rendered. Only fixed provider hosts are called | Design; grep in red-team log |
| T8 | Dependency or CI compromise | M | H | Exact dependency versions + lockfile, `npm ci`, `npm audit` in CI, actions pinned to commit SHAs, least-privilege tokens, Dependabot, CodeQL, gitleaks | CI |
| T9 | Leaked secrets in git history or the client bundle | M | H | History scan; `server-only` on every module that reads env; no `NEXT_PUBLIC_` secrets; build output grepped for key fragments; pre-commit and CI secret scans | `scripts/scan-secrets.mjs`, `scripts/check-bundle.mjs`, red-team log |
| T10 | Tokens crafted to get a false green | H | H | Deterministic rules only; missing data can never produce green; dangerous Token-2022 extensions flagged; impersonation rule with normalisation, confusables and leetspeak | `tests/score/*` |
| T11 | Clickjacking, MIME sniffing, referrer leaks | L | L | CSP `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy`, COOP, Permissions-Policy, HSTS | `tests/security/headers.test.ts` |

## 2. Findings

Severity follows impact on users and keys. "Commit" is filled in as each fix lands.

| ID | Severity | Issue | Fix | Commit | Test |
| --- | --- | --- | --- | --- | --- |
| F1 | High | Impersonation not caught: "Trump Accounts (TA)" and "Claudeligula (CALYPSO)" got "No major red flags". The copycat rule only matched exact names of nine assets, and even a match was a single warning, which alone never changes the verdict | New impersonation rule with a curated config (people, AI/tech brands, major tokens, exchanges), NFKC + confusables + leetspeak normalisation, substring matching with word-boundary care for short terms, mixed-script detection. Any match (or a copycat) floors the verdict at caution. Canonical mints listed by address are exempt | | `tests/score/impersonation.test.ts` |
| F2 | High | Fail-open on holders: when neither CoinGecko nor the RPC returned holders, a token older than a day could still get "No major red flags" | Holders not checked now counts as missing core data: the verdict is at best "Not enough data" | | `tests/score/check.test.ts` |
| F3 | High | Dangerous Token-2022 extensions were not flagged: default account state frozen, non-transferable, pausable, confidential transfers, scaled/interest-bearing UI amounts; unknown extensions were ignored | Each is a signal (critical where it can block selling); unknown extensions are a warning and keep the verdict off green | | `tests/score/extensions.test.ts` |
| F4 | Medium | LLM output validator did not reject links, domains, @handles or addresses: a token name like "claim at scam.io" could be echoed by the model | Validator rejects URLs, bare domains, Telegram handles and any base58 address other than the checked mint; rule-based fallback | | `tests/explain/ai.test.ts` |
| F5 | Medium | No HTTP security headers and no CSP | Nonce-based CSP in `src/proxy.ts` (no `unsafe-inline` / `unsafe-eval` in production), HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP, CORP. Trade-off: the page is now rendered per request (see §4) | | `tests/security/headers.test.ts` |
| F6 | Medium | Token name and symbol were unbounded and kept bidi overrides and zero-width characters in the web UI and API | Cleaned at ingest (`cleanTokenText`) before anything else sees them | | `tests/coingecko/token-text.test.ts` |
| F7 | Medium | Rate limits were per IP only; many IPs could still burn the CoinGecko quota; no CDN caching | Global per-instance limit, `Cache-Control` with `s-maxage` on successful checks (per mint at the edge), `no-store` on errors; Vercel firewall rule listed as a manual action | | `tests/api/check-route.test.ts` |
| F8 | Medium | CI used floating action tags, had no build, no audit, no CodeQL, no gitleaks, no Dependabot | Actions pinned to SHAs, `npm audit`, build, gitleaks, CodeQL, Dependabot | | CI |
| F9 | Low | No circuit breaking: an outage at CoinGecko, the RPC or Groq meant every request waited for its own timeout | Small per-provider circuit breaker (opens after repeated failures, half-opens after a cool-down) | | `tests/net/breaker.test.ts` |
| F10 | Low | Webhook body size not capped before JSON parsing | 256 KB cap (Telegram updates are a few KB) | | `tests/api/telegram-route.test.ts` |
| F11 | Low | Scout post had no hard guard on Telegram's 4096-character limit | Message split on line boundaries under the limit | | `tests/scout/scout.test.ts` |
| F12 | Low | Dependencies used caret ranges | Exact versions (lockfile was already committed and `npm ci` used) | | CI |
| F13 | Low | Env validated lazily per route only | Validated once at server start-up (`instrumentation.ts`, field names only in logs); routes still fail closed | | `tests/env.test.ts` |
| F14 | Info | Scout idempotency relies on the pinned message; if the bot loses its pin right, a manual re-run the same day could post twice | Documented; bot permissions listed in "Manual actions" | n/a | `tests/scout/scout.test.ts` |
| F15 | Info | Git history and the dependency tree are clean: no secret in any revision (CoinGecko, Telegram, Groq, Helius, GitHub, AWS, private key patterns), `npm audit` reports 0 vulnerabilities | No rotation needed | n/a | red-team log |

Not found (checked): secrets in client code, `NEXT_PUBLIC_` secrets, `dangerouslySetInnerHTML` with data (the only
use is a fixed theme script), stack traces in responses, raw provider errors in logs (kinds only), CORS (no CORS
headers, so browsers block cross-origin reads), SSRF (no URL from data is ever fetched).

## 3. Plan

1. Release gate first, in this order: F2, F3, F1 (verdict correctness), F4, F6 (hostile data), F7, F10, F5
   (abuse, headers), F9, F11, F12, F13, F8 (supply chain), then SECURITY.md.
2. Each fix is its own commit with its test, and the full gate (`scan:secrets`, lint, typecheck, tests) passes on
   every commit.
3. Red-team pass against a local production build (section 5).
4. Only then the UI work, docs, and the push to `main`.

## 4. Trade-offs

- **Nonce CSP vs static rendering.** A strict CSP needs a fresh nonce per request, which Next.js can only add to
  dynamically rendered pages. `cacheComponents` (partial prerendering) is turned off and the page renders per
  request. Cost: a few ms of server time per page view. Security wins.
- **No AI on the website.** The website shows the rule-based explanation only. Adding the LLM there would open a
  public, unauthenticated path to the Groq quota and a second prompt-injection surface, for little gain.
- **No dynamic per-token OG image.** It would make every crawler hit fetch CoinGecko and the RPC (a quota-burn
  vector) and render attacker-chosen names into images. The OG image stays static.
- **In-memory rate limits.** No shared store (KV/Redis) is configured, so limits are per serverless instance. The
  per-mint caches (instance and CDN) and the Vercel firewall rule cover the gap.

## 5. Red-team log

Filled in after the fixes, against a local production build (`next build && next start`).
