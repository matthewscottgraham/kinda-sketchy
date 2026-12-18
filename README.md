# Kinda Sketchy

A vector illustration app for making game assets, for macOS and Windows. Early days: it makes, opens and saves projects, but it cannot draw yet.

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

Mac builds are signed for use on your own machine only, so a downloaded one will be blocked until it is opened from System Settings.

## Layout

| Folder | Holds |
|---|---|
| `apps/studio` | The app: React interface and the Tauri shell |
| `crates/project-store` | Safe saving, with no Tauri in it |
| `packages/document` | What a project is made of, undo and the file format |
| `packages/ui` | Theme and controls |
| `packages/asset-package` | The export format other apps read. Nothing there yet. |
| `tools` | Project rules that run as lint checks and tests |

`tools/boundaries.mjs` lists what each package may import. Anything else fails the lint check, so add an entry there when you add a package.

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE). `packages/asset-package` is [MIT](packages/asset-package/LICENSE), so any app can use the format.

Third-party licences are in [THIRD-PARTY-LICENCES.txt](apps/studio/src/about/THIRD-PARTY-LICENCES.txt), and in the app under Acknowledgements. The colours are the [Lost Century](https://lospec.com/palette-list/lost-century) palette by SurrealEmber.
