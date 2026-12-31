import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${path("../src")}/` },
      { find: "server-only", replacement: path("../test/server-only.ts") },
      // Test files here import the site's server code, whose packages are installed at the top of the repository.
      { find: /^next\/(.*)$/, replacement: `${path("../node_modules/next")}/$1.js` },
    ],
  },
  test: { include: ["test/**/*.test.ts"] },
});
