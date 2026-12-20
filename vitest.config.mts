import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // Components are written for Next (automatic JSX); tests that render them to markup need the same.
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": path("./src"), "server-only": path("./test/server-only.ts") } },
  test: { include: ["src/**/*.test.ts"] },
});
