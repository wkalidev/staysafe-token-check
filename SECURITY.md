# Security policy

StaySafe Token Check is a read-only tool: it never connects a wallet, asks for a signature, handles a
private key or sends a transaction. If anything on check.wkalidev.com or from @wkalidev_tokencheck_bot asks
you to do one of those, it is not us. Report it.

## Reporting a vulnerability

E-mail **hello@wkalidev.com** with:

- what you found and where (URL, endpoint, bot command or file);
- steps to reproduce, and what an attacker could do with it;
- your name or handle if you would like to be credited.

Please do not open a public issue for a vulnerability, and do not test against other people's data or run
load tests against the live site. You will get a reply within 3 working days. A confirmed issue is fixed as
fast as its severity calls for, and you will be told when the fix is live.

## In scope

- check.wkalidev.com and its API routes (`/api/check`, `/api/fresh-pool`, `/api/telegram`, `/api/scout`)
- the Telegram bot @wkalidev_tokencheck_bot and the daily brief in t.me/wkalidev_alerts
- this repository, its CI workflows and its dependencies

Of particular interest: a way to make a dangerous token show "No major red flags found", secret or key
disclosure, getting the bot or the brief to show attacker-chosen links or text, and bypassing the rate
limits, the webhook secret or the content security policy.

## Out of scope

- A verdict you disagree with on a legitimate token, unless it comes from a bug: the checks are automated
  signals, not an audit and not financial advice.
- Findings in CoinGecko, Solana RPC providers, Groq, Telegram or Vercel themselves: report those to them.
- Missing headers or settings on hosts we do not run, social engineering and denial of service.

## How the project is protected

See [AUDIT.md](AUDIT.md) for the threat model, the findings of the security audit and how each was fixed and
tested, and the README's Security section for a summary.
