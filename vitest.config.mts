import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: fromRoot("./src/") },
      // `server-only` throws outside React Server Components; tests run in plain Node.
      { find: /^server-only$/, replacement: fromRoot("./node_modules/server-only/empty.js") },
    ],
  },
  test: {
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    // Dummy values only. Tests never hit the network: fetch and RPC are mocked.
    env: {
      COINGECKO_API_KEY: "test-key-not-real",
      COINGECKO_API_BASE: "https://coingecko.test/api/v3",
      SOLANA_RPC_URL: "https://rpc.solana.test",
    },
    unstubGlobals: true,
  },
});
