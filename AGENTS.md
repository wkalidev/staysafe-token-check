<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project rules (staysafe-token-check)

- Read-only product: never add wallet connection, signing, private key handling or transactions.
- Secrets only from `src/lib/env.ts` (server side). Never hardcode keys, never expose them to client components.
- Validate every external input and API response with zod.
- Every screen showing CoinGecko data must display "Data by Coingecko API".
- Small, focused commits with conventional messages. No AI attribution in commits or code.
- Before pushing: `npm run scan:secrets && npm run lint && npm run typecheck && npm test`.
- Every commit must pass that full gate on its own. Order changes so tests never depend on code from a later commit.
- Never run a formatter over the whole tree; format only the files you touched.
