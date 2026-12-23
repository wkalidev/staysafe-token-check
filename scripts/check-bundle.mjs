#!/usr/bin/env node
// Fails if anything secret, or anything that only the server should know, reached the browser bundle.
// Run after `next build`. Looks at every file the browser can download (.next/static) for:
//   - the names of server-only variables and provider hosts that only server code calls;
//   - the actual values of secret variables, from the environment and .env files, when present.
// Prints file names and the kind of match only, never a value.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { isPublicSolanaRpc } from "./public-rpc.mjs";

const STATIC_DIR = ".next/static";
const SECRET_VARS = [
  "COINGECKO_API_KEY",
  "SOLANA_RPC_URL",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
  "STAYSAFE_LLM_KEY",
  "CRON_SECRET",
  "SENTRY_DSN",
];
// Server-only names and hosts: none should appear in browser code.
const SERVER_ONLY_TEXT = [...SECRET_VARS, "x-cg-pro-api-key", "pro-api.coingecko.com", "api.groq.com", "api.telegram.org"];

if (!existsSync(STATIC_DIR)) {
  console.error(`check-bundle: ${STATIC_DIR} not found; run \`npm run build\` first.`);
  process.exit(2);
}

function envFileValues() {
  const values = {};
  for (const file of [".env", ".env.local", ".env.production", ".env.production.local"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) values[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }
  return values;
}

const fromFiles = envFileValues();
const secretValues = [];
for (const name of SECRET_VARS) {
  const value = process.env[name] || fromFiles[name];
  // The public RPC fallback is not a secret (exact host match, see public-rpc.mjs); short values would match by
  // accident.
  if (value && value.length >= 12 && !isPublicSolanaRpc(value)) {
    secretValues.push({ name, value });
  }
}

function* files(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* files(path);
    else yield path;
  }
}

let scanned = 0;
const problems = [];
for (const path of files(STATIC_DIR)) {
  if (!/\.(js|css|html|json|map|txt)$/.test(path)) continue;
  scanned += 1;
  const text = readFileSync(path, "utf8");
  for (const needle of SERVER_ONLY_TEXT) {
    if (text.includes(needle)) problems.push(`${path}: server-only text "${needle}"`);
  }
  for (const { name, value } of secretValues) {
    if (text.includes(value)) problems.push(`${path}: the value of ${name}`);
  }
}

if (problems.length > 0) {
  console.error(`check-bundle: ${problems.length} problem(s) in the browser bundle:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(
  `Bundle clean (${scanned} files; ${SERVER_ONLY_TEXT.length} server-only names, ${secretValues.length} secret values checked).`,
);
