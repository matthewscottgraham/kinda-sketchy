#!/usr/bin/env bash
# The app icon, the same way every time: render apps/studio/src-tauri/icons/icon.svg with headless
# Chrome at 1024x1024, then cut every size the bundler and the README need from that one render.
#
#   npm run icons        # needs Google Chrome (or set CHROME=...) and ImageMagick
#
# Chrome does the rendering because the icon uses a drop shadow filter, and ImageMagick's own SVG
# renderer (the one it falls back to without librsvg) drops it. ImageMagick only ever resamples the
# PNG Chrome produced, which it does well. icon.icns is built by iconutil, so it is skipped off a
# Mac; the other files still come out, and CI builds Mac bundles anyway.
set -euo pipefail
cd "$(dirname "$0")/.."

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
DIR=apps/studio/src-tauri/icons
SRC="$DIR/icon.svg"
[ -x "$CHROME" ] || { echo "Chrome not found at $CHROME (set CHROME=...)" >&2; exit 1; }
command -v magick >/dev/null || { echo "ImageMagick not found (brew install imagemagick)" >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
MASTER="$WORK/icon-1024.png"

# Chrome will not read an SVG from outside the directory it is given, so copy it next to the output.
cp "$SRC" "$WORK/icon.svg"
"$CHROME" --headless --disable-gpu --force-device-scale-factor=1 --window-size=1024,1024 \
  --default-background-color=00000000 --screenshot="$MASTER" "file://$WORK/icon.svg" >/dev/null 2>&1
[ -s "$MASTER" ] || { echo "Chrome rendered nothing from $SRC" >&2; exit 1; }

# -strip drops the timestamp ImageMagick would otherwise write into each file, so a run that
# changes nothing leaves the tree clean.
cut() { magick "$MASTER" -resize "$1x$1" -strip "$2"; }  # size, file

cut 32  "$DIR/32x32.png"
cut 128 "$DIR/128x128.png"
cut 256 "$DIR/128x128@2x.png"
cut 256 docs/icon-256.png

# Every size Windows asks for, in one file. The sizes are packed as PNGs rather than left to
# ImageMagick, which would write each one below 256 pixels as an uncompressed bitmap.
for size in 16 24 32 48 64 256; do cut "$size" "$WORK/ico-$size.png"; done
node scripts/make-ico.mjs "$DIR/icon.ico" \
  "$WORK/ico-16.png" "$WORK/ico-24.png" "$WORK/ico-32.png" \
  "$WORK/ico-48.png" "$WORK/ico-64.png" "$WORK/ico-256.png"

if command -v iconutil >/dev/null; then
  SET="$WORK/icon.iconset"
  mkdir -p "$SET"
  cut 16   "$SET/icon_16x16.png"
  cut 32   "$SET/icon_16x16@2x.png"
  cut 32   "$SET/icon_32x32.png"
  cut 64   "$SET/icon_32x32@2x.png"
  cut 128  "$SET/icon_128x128.png"
  cut 256  "$SET/icon_128x128@2x.png"
  cut 256  "$SET/icon_256x256.png"
  cut 512  "$SET/icon_256x256@2x.png"
  cut 512  "$SET/icon_512x512.png"
  cp "$MASTER" "$SET/icon_512x512@2x.png"
  iconutil -c icns "$SET" -o "$DIR/icon.icns"
else
  echo "iconutil not found, so $DIR/icon.icns is unchanged" >&2
fi

echo "$DIR/{32x32,128x128,128x128@2x}.png $DIR/icon.ico $DIR/icon.icns docs/icon-256.png"
