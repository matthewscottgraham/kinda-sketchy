#!/usr/bin/env bash
# Marketing screenshots, the same way every time: build the interface in "screenshots" mode
# (apps/studio/src/screenshots sets up each scene from a demo project), serve it, and capture
# each scene, in the light and dark themes, with headless Chrome into
# docs/screenshots/<scene>-<light|dark>.png.
#
#   npm run screenshots              # needs Google Chrome (or set CHROME=...)
#   npm run screenshots -- drawing   # only the scenes named
#
# The canvas is drawn with WebGL, so Chrome runs with SwiftShader rather than this machine's
# graphics card: slower, but it does not depend on what card the machine has. Antialiasing still
# moves by a pixel here and there between runs, so expect a small diff even when nothing changed.
set -euo pipefail
cd "$(dirname "$0")/.."

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PORT="${PORT:-4179}"
# How long the page is given to settle before Chrome captures, in milliseconds of the page's own
# clock. --timeout is no use here: it captures as soon as the page loads, which is before CanvasKit
# has started and so before anything is drawn on the canvas.
WAIT="${WAIT:-20000}"
OUT=docs/screenshots
[ -x "$CHROME" ] || { echo "Chrome not found at $CHROME (set CHROME=...)" >&2; exit 1; }

BUILD="$(mktemp -d)"
PROFILE="$(mktemp -d)"
SERVER=""
cleanup() {
  [ -n "$SERVER" ] && kill "$SERVER" 2>/dev/null || true
  rm -rf "$BUILD" "$PROFILE"
}
trap cleanup EXIT

npx vite build apps/studio --mode screenshots --outDir "$BUILD" --emptyOutDir --logLevel warn
npx vite preview --outDir "$BUILD" --port "$PORT" --strictPort >/dev/null &
SERVER=$!
for _ in $(seq 1 100); do curl -sf "http://localhost:$PORT/" >/dev/null && break; sleep 0.2; done

mkdir -p "$OUT"
# Headless Chrome writes the file but does not always exit afterwards, so wait for the file, then close it.
capture() { # scene theme width height (CSS pixels; saved at 2x)
  local file="$OUT/$1-$2.png"
  rm -f "$file"
  "$CHROME" --headless=new --disable-gpu --enable-unsafe-swiftshader --hide-scrollbars --mute-audio \
    --force-device-scale-factor=2 --window-size="$3,$4" \
    --user-data-dir="$PROFILE/$1-$2" --virtual-time-budget="$WAIT" \
    --screenshot="$file" "http://localhost:$PORT/?shot=$1&theme=$2" >/dev/null 2>&1 &
  local chrome=$!
  for _ in $(seq 1 300); do [ -s "$file" ] && break; sleep 0.2; done
  sleep 0.5
  kill "$chrome" 2>/dev/null || true
  wait "$chrome" 2>/dev/null || true
  [ -s "$file" ] || { echo "no screenshot for $1 ($2)" >&2; exit 1; }
  echo "$file"
}
shot() { # scene [width height]
  # Only the scenes named on the command line, or all of them when none is.
  if [ "$#" -gt 0 ] && [ -n "${ONLY:-}" ]; then case " $ONLY " in *" $1 "*) ;; *) return 0 ;; esac; fi
  capture "$1" light "${2:-1440}" "${3:-900}"
  capture "$1" dark "${2:-1440}" "${3:-900}"
}
ONLY="$*"

shot drawing
shot layers
shot regions
shot animation
shot split
shot export
shot new-canvas
