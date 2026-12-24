# Kinda Sketchy

A vector illustration app for making game assets, for macOS and Windows. It has pressure-sensitive brushes, shapes, layers, gradients, palettes, reference pictures, frame animation, and export to PNG and to packages that games and other tools can read. It works offline, and Help > Kinda Sketchy Help explains all of it.

There is no public release yet. macOS comes first; Windows builds have not been tested.

The [roadmap](docs/ROADMAP.md) has what is planned and the [architecture](docs/ARCHITECTURE.md) has how it fits together. [docs/decisions](docs/decisions) has the measurements behind the main choices.

## Build and run

Needs Node 22 or later, Rust (stable) and, on a Mac, the Xcode command line tools.

```bash
npm install
npm run app -- dev
```

| Command | What it does |
|---|---|
| `npm run app -- dev` | Runs the app |
| `npm run app -- build` | Builds the app and its installer into `target/release/bundle/` |
| `npm run dev` | Runs the interface alone in a browser. Add `/#controls` to the address to see every control. |
| `npm run check` | Type check, lint, tests and licence check, as CI does |
| `cargo test --workspace` | Tests the saving code, as CI does |
| `node scripts/sample-project.mjs <folder> 10 1000` | Makes a project with 10 layers of 1,000 strokes to try the app with |
| `npm run licences` | Rewrites the licence list after a dependency change |
| `KS_UPDATE_IMAGES=1 npx vitest run packages/render` | Saves new reference pictures after a change meant to look different. Check them by eye before committing. |
| `VITE_DEV_TOOLS=1 npm run app -- build` | Builds the app with the development commands (5,000 test shapes or strokes, speed test) in the command list |

Mac builds are signed for use on your own machine only, so a downloaded one will be blocked until it is opened from System Settings.

## Layout

| Folder | Holds |
|---|---|
| `apps/studio` | The app: React interface and the Tauri shell |
| `crates/project-store` | Safe saving, with no Tauri in it |
| `packages/geometry` | Matrices, rectangles, outlines and hit tests |
| `packages/document` | What a project is made of, undo and the file format |
| `packages/editor` | Views, tools, selection and hit testing, with no React |
| `packages/brushes` | How strokes become ink, pencil and colour |
| `packages/fill` | The bucket fill |
| `packages/exchange` | Export: plans, atlases and packages |
| `packages/render` | Drawing with CanvasKit, and its picture tests in `test-images` |
| `packages/ui` | Theme and controls |
| `packages/asset-package` | The export format other apps read |
| `tools` | Project rules that run as lint checks and tests |

`tools/boundaries.mjs` lists what each package may import. Anything else fails the lint check, so add an entry there when you add a package.

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE). `packages/asset-package` is [MIT](packages/asset-package/LICENSE), so any app can use the format.

Third-party licences are in [THIRD-PARTY-LICENCES.txt](apps/studio/src/about/THIRD-PARTY-LICENCES.txt), and in the app under Acknowledgements. The colours are the [Lost Century](https://lospec.com/palette-list/lost-century) palette by SurrealEmber.
