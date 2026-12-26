// Writes latest.json, the file the app's updater reads (apps/studio/src-tauri/tauri.conf.json,
// plugins.updater.endpoints), from a release's signed update bundles:
//
//   node scripts/latest-json.mjs <folder> <vX.Y.Z> <owner/repo> [notes file]
//
// <folder> holds the macOS .app.tar.gz and the Windows setup .exe, each with the .sig file that
// `tauri build` writes beside it when it signs. A platform with no signed bundle is left out.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [folder, tag, repo, notesFile] = process.argv.slice(2);
if (!folder || !/^v\d+\.\d+\.\d+$/.test(tag ?? "") || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) {
  console.error("usage: node scripts/latest-json.mjs <folder> <vX.Y.Z> <owner/repo> [notes file]");
  process.exit(1);
}

const files = readdirSync(folder);
const signed = (pattern) => {
  const name = files.find((f) => pattern.test(f) && files.includes(`${f}.sig`));
  if (!name) return null;
  return {
    signature: readFileSync(join(folder, `${name}.sig`), "utf8").trim(),
    url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(name)}`,
  };
};

const mac = signed(/\.app\.tar\.gz$/);
const windows = signed(/-setup\.exe$/);
const platforms = {
  // Apple silicon Macs only, as the release builds no Intel app.
  ...(mac && { "darwin-aarch64": mac }),
  ...(windows && { "windows-x86_64": windows }),
};
if (!Object.keys(platforms).length) {
  console.error(`No signed update bundles in ${folder}`);
  process.exit(1);
}

const notes = notesFile && existsSync(notesFile) ? readFileSync(notesFile, "utf8").trim() : "";
const manifest = { version: tag.slice(1), notes, pub_date: new Date().toISOString(), platforms };
writeFileSync(join(folder, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`latest.json: ${manifest.version} for ${Object.keys(platforms).join(", ")}`);
