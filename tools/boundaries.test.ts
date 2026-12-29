import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { forbidden } from "./boundaries.mjs";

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

// ESLint hands the rule a path of the system, so on Windows it arrives with backslashes. Checking
// that spelling here means a Mac catches it too, without waiting for the Windows job.
describe("paths as Windows spells them", () => {
  it.each([
    ["packages\\render\\src\\testing.ts", "node:path"],
    ["packages\\geometry\\src\\a.test.ts", "vitest"],
    ["packages\\document\\src\\a.ts", "immer"],
    ["packages\\document\\src\\a.ts", "./b"],
  ])("allows %s: %s", (file, source) => {
    expect(forbidden(file, source)).toBeNull();
  });

  it.each([
    ["packages\\render\\src\\a.ts", "node:fs"],
    ["packages\\document\\src\\a.ts", "react"],
    ["packages\\geometry\\src\\a.ts", "../../document/src/b"],
  ])("rejects %s: %s", (file, source) => {
    expect(forbidden(file, source)).toEqual(expect.any(String));
  });
});
