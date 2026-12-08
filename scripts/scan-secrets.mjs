// Blocks commits that contain API keys, bot tokens or Solana private keys.
// Usage: node scripts/scan-secrets.mjs [--staged]
import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

const staged = process.argv.includes("--staged");
const list = staged
  ? execSync("git diff --cached --name-only --diff-filter=ACM", { encoding: "utf8" })
  : execSync("git ls-files", { encoding: "utf8" });

const files = list
  .split("\n")
  .map((f) => f.trim())
  .filter((f) => f && existsSync(f))
  .filter((f) => !/(^|\/)package-lock\.json$|\.(png|jpe?g|gif|ico|webp|svg|woff2?|mp4)$/i.test(f))
  .filter((f) => f !== ".env.example" && f !== "scripts/scan-secrets.mjs");

const rules = [
  { name: "CoinGecko API key", re: /\bCG-[A-Za-z0-9]{20,}\b/ },
  { name: "Telegram bot token", re: /\b\d{8,11}:[A-Za-z0-9_-]{35}\b/ },
  { name: "Solana secret key (base58)", re: /\b[1-9A-HJ-NP-Za-km-z]{86,88}\b/ },
  { name: "Solana secret key (byte array)", re: /\[\s*(\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/ },
  { name: "Private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "Generic secret assignment", re: /\b(api[_-]?key|secret|token)\b\s*[:=]\s*["'][A-Za-z0-9_\-]{24,}["']/i },
];

const hits = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  text.split("\n").forEach((line, i) => {
    for (const r of rules) {
      if (r.re.test(line)) hits.push(`${file}:${i + 1}  ${r.name}`);
    }
  });
}

if (hits.length) {
  console.error("Possible secrets found, commit blocked:\n" + hits.join("\n"));
  console.error("\nMove the value to .env.local or your hosting env vars.");
  process.exit(1);
}
console.log(`Secret scan clean (${files.length} files).`);
