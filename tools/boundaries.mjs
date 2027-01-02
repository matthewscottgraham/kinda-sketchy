// What each part of the app may import. ESLint fails on anything not listed, so the
// drawing engine cannot come to depend on the interface, and nothing but the app depends on Tauri.
import path from "node:path";

const SCOPE = "@kinda-sketchy/";

/** Folder: the workspace packages and outside libraries it may import. Packages are listed before they exist. */
export const ALLOWED = {
  "packages/geometry": [],
  "packages/asset-package": [],
  "packages/document": ["geometry", "immer"],
  "packages/brushes": ["geometry", "document"],
  "packages/fill": [],
  "packages/editor": ["geometry", "document", "brushes", "fill", "text"],
  "packages/render": ["geometry", "document", "brushes", "text", "canvaskit-wasm"],
  "packages/svg": ["geometry", "document", "brushes"],
  "packages/text": ["geometry"],
  "packages/exchange": ["geometry", "document", "render", "asset-package"],
  "packages/ui": ["react", "react-dom"],
  "apps/studio": "anything",
};

/** "@scope/name/sub" and "name/sub" are both imports of the package itself. */
const packageName = (source) =>
  source
    .split("/")
    .slice(0, source.startsWith("@") ? 2 : 1)
    .join("/");

/** Why a file may not import `source`, or null when it may. `file` is relative to the repository. */
export function forbidden(file, source) {
  // Windows hands the file over with backslashes, so everything below reads one spelling of a path.
  // Both separators are taken on every system, so the Windows spelling can be tested from a Mac.
  const slashed = file.split(/[\\/]/).join("/");
  const home = slashed.split("/").slice(0, 2).join("/");
  if (source.startsWith(".")) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(slashed), source));
    return target.startsWith(`${home}/`)
      ? null
      : `${home} may not reach into other folders. Import the package by name.`;
  }
  const allowed = ALLOWED[home];
  if (!allowed) return `${home} has no entry in tools/boundaries.mjs. Add one.`;
  if (allowed === "anything") return null;
  const name = packageName(source);
  // Tests, and the helpers only tests and scripts load, may use the test runner and Node itself.
  if ((name === "vitest" || name.startsWith("node:")) && /(\.test\.tsx?|\/testing\.ts)$/.test(slashed)) return null;
  const listed = name.startsWith(SCOPE) ? name.slice(SCOPE.length) : name;
  return allowed.includes(listed) ? null : `${home} may not import ${name}. See tools/boundaries.mjs.`;
}

export const boundaries = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const file = path.relative(context.cwd, context.filename);
    const check = (node) => {
      if (!node || typeof node.value !== "string") return;
      const message = forbidden(file, node.value);
      if (message) context.report({ node, message });
    };
    return {
      ImportDeclaration: (n) => check(n.source),
      ExportNamedDeclaration: (n) => check(n.source),
      ExportAllDeclaration: (n) => check(n.source),
      ImportExpression: (n) => check(n.source),
      TSImportType: (n) => check(n.source ?? n.argument?.literal),
      "CallExpression[callee.name='require']": (n) => check(n.arguments[0]),
    };
  },
};
