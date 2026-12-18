// Loads CanvasKit once, from the wasm file Vite bundles with the app. Nothing is fetched from the internet.
import CanvasKitInit, { type CanvasKit } from "canvaskit-wasm";
import wasm from "canvaskit-wasm/bin/canvaskit.wasm?url";

let loading: Promise<CanvasKit> | null = null;

export const loadCanvasKit = () => (loading ??= CanvasKitInit({ locateFile: () => wasm }));
