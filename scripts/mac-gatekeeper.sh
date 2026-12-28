#!/usr/bin/env bash
# Notarises the disk image and checks that Gatekeeper would let the build through, so a build macOS
# would refuse fails here rather than on someone else's Mac.
#
# Tauri notarises the app itself while bundling. The image around it is submitted here as well, so
# that opening the download does not ask either. Run it after a Mac build. It needs SIGNED to say
# whether the build had a certificate, and APPLE_ID, APPLE_PASSWORD and APPLE_TEAM_ID to notarise
# the image. The certificate itself is not wanted here: that is the build step's alone.
#
# Usage: scripts/mac-gatekeeper.sh [bundle folder, target/release/bundle by default]
set -euo pipefail

bundles=${1:-target/release/bundle}
app=$(ls -d "$bundles"/macos/*.app)
dmg=$(ls "$bundles"/dmg/*.dmg)

echo "How $app is signed:"
codesign -dv --verbose=2 "$app" 2>&1 | grep -E "^(Authority|TeamIdentifier|Runtime|Signature)" || true

if [ "${SIGNED:-}" != true ]; then
  echo "The build had no Developer ID certificate, so there is nothing to check."
  exit 0
fi

# The seal covers every nested binary, and the hardened runtime is on.
codesign --verify --deep --strict --verbose=2 "$app"

if [ -z "${APPLE_ID:-}" ] || [ -z "${APPLE_PASSWORD:-}" ] || [ -z "${APPLE_TEAM_ID:-}" ]; then
  echo "Signed but not notarised, so there is nothing to staple."
  exit 0
fi

xcrun notarytool submit "$dmg" \
  --apple-id "$APPLE_ID" --password "$APPLE_PASSWORD" --team-id "$APPLE_TEAM_ID" \
  --wait --timeout 30m
xcrun stapler staple "$dmg"

# Stapled, so a Mac with no network still opens both without asking.
xcrun stapler validate "$app"
xcrun stapler validate "$dmg"
spctl --assess --type execute --verbose=2 "$app"
spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
