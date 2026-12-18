import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const SKIP =
  /(^LICENSE$|\/LICENSE$|licence-texts|THIRD-PARTY|package-lock\.json|Cargo\.lock|projectRules\.test\.ts|\.(png|ico|icns)$)/;

/** Everything Git has or would add, so a problem is caught before it is committed. */
const files = () =>
  execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" })
    .split("\n")
    .filter((f) => f && !SKIP.test(f) && existsSync(f));

it.each([
  ["long dashes", /[\u2013\u2014]/u],
  ["emojis", /\p{Extended_Pictographic}/u],
  ["paths from someone's computer", /\/(Users|home)\/[a-z]|C:\\Users/iu],
  ["private keys", /BEGIN [A-Z ]*PRIVATE KEY/u],
])("no file contains %s", (_, pattern) => {
  expect(files().filter((f) => pattern.test(readFileSync(f, "utf8")))).toEqual([]);
});
