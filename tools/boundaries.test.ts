import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();
const errors = async (filePath: string, code: string) => {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages.filter((m) => m.ruleId === "project/boundaries").map((m) => m.message);
};

describe("package boundaries", () => {
  it.each([
    ["packages/document/src/a.ts", 'import "react";'],
    ["packages/editor/src/a.ts", 'import "@tauri-apps/api/core";'],
    ["packages/editor/src/a.ts", 'import "canvaskit-wasm";'],
    ["packages/document/src/a.ts", 'export * from "@kinda-sketchy/render";'],
    ["packages/exchange/src/a.ts", 'void import("react-dom/client");'],
    ["packages/ui/src/a.ts", 'type A = import("@kinda-sketchy/document").A; export type B = A;'],
    ["packages/geometry/src/a.ts", 'import "../../document/src/b";'],
    ["packages/unlisted/src/a.ts", 'import "immer";'],
    ["packages/render/src/a.ts", 'import "node:fs";'],
  ])("rejects %s: %s", async (file, code) => {
    expect(await errors(file, code)).toHaveLength(1);
  });

  it.each([
    ["packages/document/src/a.ts", 'import "immer"; import "@kinda-sketchy/geometry"; import "./b";'],
    ["packages/render/src/a.ts", 'import "canvaskit-wasm/bin/canvaskit.js";'],
    ["packages/geometry/src/a.test.ts", 'import "vitest";'],
    ["packages/render/src/testing.ts", 'import "node:path";'],
    ["apps/studio/src/a.ts", 'import "react"; import "@tauri-apps/api/core"; import "@kinda-sketchy/ui";'],
  ])("allows %s: %s", async (file, code) => {
    expect(await errors(file, code)).toEqual([]);
  });
});
