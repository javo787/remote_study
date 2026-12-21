import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // Next compiles components with the automatic JSX runtime; tsconfig's "jsx": "preserve" would make esbuild fall back
  // to React.createElement here, and a component that does not import React could not be rendered in a test.
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": path("./src"), "server-only": path("./test/server-only.ts") } },
  test: { include: ["src/**/*.test.ts"] },
});
