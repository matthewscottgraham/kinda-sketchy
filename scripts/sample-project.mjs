// Writes a made-up project, to try the app with or to keep as a sample of the file format.
//   node scripts/sample-project.mjs <new folder> [layers] [strokes per layer]
// Without numbers it writes the small sample that the tests use.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { runnerImport } from "vite";

const [folder, layers, strokes] = process.argv.slice(2);
if (!folder || existsSync(folder)) {
  console.error("Give a folder that does not exist yet.");
  process.exit(1);
}
const load = async (file) => (await runnerImport(path.resolve("packages/document/src", file))).module;
const { createCanvas, createLayer, createProject, writeProject } = await load("index.ts");
const { randomState, stroke } = await load("testing.ts");

function large() {
  const { project } = createProject(path.basename(folder));
  const canvas = {
    ...createCanvas(1920, 1080),
    layers: Array.from({ length: Number(layers) }, (_, l) => ({
      ...createLayer(`Layer ${l + 1}`),
      objects: Array.from({ length: Number(strokes) }, (_, s) => stroke(l * 1_000_000 + s + 1)),
    })),
  };
  return {
    project: { ...project, canvases: [{ id: canvas.id, name: "Canvas 1" }] },
    canvases: { [canvas.id]: canvas },
  };
}

const { files } = writeProject(layers ? large() : randomState(3));
for (const [name, text] of files) {
  const file = path.join(folder, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
}
console.log(`Wrote ${files.size} files to ${folder}`);
