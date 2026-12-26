import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

/** The studio reads its version at build time, so tests are given it the same way. */
const { version } = JSON.parse(readFileSync(new URL("apps/studio/package.json", import.meta.url), "utf8")) as {
  version: string;
};

export default defineConfig({
  define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(version) },
  test: { include: ["{apps,packages}/*/src/**/*.test.{ts,tsx}", "tools/**/*.test.ts"] },
});
