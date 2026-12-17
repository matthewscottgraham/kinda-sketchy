import { defineConfig } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import { boundaries } from "./tools/boundaries.mjs";

export default defineConfig(
  { ignores: ["**/dist", "**/target", "local", "apps/studio/src-tauri"] },
  tseslint.configs.recommended,
  {
    files: ["{apps,packages}/*/src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks, project: { rules: { boundaries } } },
    rules: { ...reactHooks.configs.recommended.rules, "project/boundaries": "error" },
  },
);
