# Kinda Sketchy

A vector illustration app for making game assets, for macOS and Windows. It has pressure-sensitive brushes whose width and opacity can be reworked along a line, shapes, layers, gradients, palettes, reference pictures, grid, guides and snapping, perspective and symmetry, frame animation, and export to PNG and to packages that games and other tools can read. It works offline, and Help > Kinda Sketchy Help explains all of it.

There is no public release yet. macOS comes first; Windows builds have not been tested.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/drawing-dark.png"><img alt="A dusk forest background open in Kinda Sketchy, with the brush ready and its layers listed" src="docs/screenshots/drawing-light.png"></picture>

| | |
|---|---|
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/layers-dark.png"><img alt="A character portrait built from layers, one of them selected" src="docs/screenshots/layers-light.png"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/regions-dark.png"><img alt="A sheet of props cut into named regions, each exporting as its own image" src="docs/screenshots/regions-light.png"></picture> |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/animation-dark.png"><img alt="A four frame sequence in the timeline, with onion skins showing the arc it travels" src="docs/screenshots/animation-light.png"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/export-dark.png"><img alt="The export dialog, turning a canvas into images a game can read" src="docs/screenshots/export-light.png"></picture> |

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
| `npm run screenshots` | Rewrites the pictures above (needs Google Chrome) |
| `npm run icons` | Rewrites the app icon from `icon.svg` (needs Google Chrome and ImageMagick) |
| `KS_UPDATE_IMAGES=1 npx vitest run packages/render` | Saves new reference pictures after a change meant to look different. Check them by eye before committing. |
| `VITE_DEV_TOOLS=1 npm run app -- build` | Builds the app with the development commands (5,000 test shapes or strokes, speed test) in the command list |

A Mac build made here is not signed, so a copy of it carried to another machine is blocked until it is opened from System Settings. CI signs and notarises what it builds once the Apple secrets are in place.

## Releases

CI checks every push and pull request. The Build workflow makes test bundles for both platforms weekly, or whenever you run it, and attaches them to its own run.

All three workflows build on macOS, and GitHub often cannot spare a Mac runner: it drops the job before it starts, fifteen minutes later, having run nothing. Rather than wait for someone to press the button, the Retry workflow picks up a failed run once it has finished and asks for the dropped jobs again, up to four attempts (`scripts/rerun-dropped-jobs.sh`). A job that never reached a runner holds no steps at all, which is how the script knows it from a build that really broke, and a real failure is left to stand. Tagging 0.4.0 took three goes by hand before this.

### Update key

Installed copies look for `latest.json` on this repository's latest release and install what it names, so every
update has to be signed with the app's own key. Make the key once:

```bash
npx tauri signer generate -w ~/.kinda-sketchy-updater.key
```

Keep the private key and its password somewhere safe and off this repository: losing them means no installed copy can
ever be updated again, and a new key reaches nobody. Put them in the repository's Actions secrets as
`TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, and paste the public key into
`plugins.updater.pubkey` in `apps/studio/src-tauri/tauri.conf.json`.

Until that is done the Release workflow still builds installers, the release has no `latest.json`, and the app greys
out Check for Updates… because the build cannot update itself.

### Signing the Mac app

macOS blocks an app it cannot trace to a developer, so the Build and Release workflows sign the Mac app with a
Developer ID Application certificate, notarise it with Apple and staple the result to the app and its disk image. That
needs an Apple Developer account and these Actions secrets:

| Secret | What it is |
|---|---|
| `APPLE_CERTIFICATE` | The Developer ID Application certificate exported from Keychain Access as a `.p12`, then `base64 -i cert.p12 \| pbcopy` |
| `APPLE_CERTIFICATE_PASSWORD` | The password set when exporting it |
| `APPLE_SIGNING_IDENTITY` | The name in the certificate, such as `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_ID` | The Apple ID of the account |
| `APPLE_PASSWORD` | An app specific password for that Apple ID, made at appleid.apple.com |
| `APPLE_TEAM_ID` | The team the certificate belongs to, the ten characters in its name |

The team ID and the certificate stay out of the repository: the app's own config names no identity, so a build without
the secrets is simply unsigned.

The certificate is given to the build step alone (`scripts/mac-sign-env.sh`), so no later step in the run can read it.
Both workflows then check the signature, so a build Gatekeeper would refuse fails in CI rather than on someone's Mac.
With the certificate but not the Apple ID the app is signed and not notarised, which macOS still blocks, and the run
says so.

Windows is a separate certificate and is not set up, so the installer is unsigned and SmartScreen warns the first time.

### Making a release

A release comes from a version tag on a commit that CI has already passed. Put the same version in `package.json`, `apps/studio/package.json`, `apps/studio/src-tauri/tauri.conf.json` and `apps/studio/src-tauri/Cargo.toml`, commit that, tag it, then run the Release workflow against the tag:

```bash
git tag v0.4.0
git push origin v0.4.0
gh workflow run Release -f tag=v0.4.0
```

It only runs when you start it, from the Actions tab or the line above, so a tag on its own builds nothing.

The workflow refuses a tag that disagrees with those four versions. It then builds the Mac app for Apple silicon and the Windows installer, and gathers them with their SHA-256 sums into a **draft** release. With the signing key set it also attaches the signed update bundles and a `latest.json` naming them. Read it over, write what changed, and publish it yourself: nothing is public until you do, and publishing is what offers the update to everyone running an older copy. Running it again against the same tag rebuilds and replaces what it attached before.

With the Apple secrets set the Mac app and its disk image are signed and notarised, so they open without a warning. The Windows installer is unsigned, so SmartScreen warns the first time.

## Screenshots

The pictures above come from `npm run screenshots`. It builds the interface in a screenshots mode, opens a demo project built in code (`apps/studio/src/screenshots/demo.ts`), sets up each scene (`apps/studio/src/screenshots/index.ts`), and captures it in the light and dark themes with headless Chrome into `docs/screenshots/<scene>-<light|dark>.png`. The README shows whichever matches your GitHub theme.

Chrome draws the canvas with SwiftShader rather than this machine's graphics card, so a scene does not depend on what card the machine has. Antialiasing still moves by a pixel here and there, so a rerun can show a small diff with nothing behind it. Run it again after a change to the interface. To add a scene, add it to `SCENES` and a `shot` line to `scripts/screenshots.sh`; `npm run screenshots -- regions export` captures only the scenes named.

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
