# Exports the Apple signing variables from the SECRET_ copies a workflow step passes in. Source it
# from the build step, so the exports live in that step's shell alone and the certificate never
# reaches the rest of the job:
#
#   source scripts/mac-sign-env.sh
#
# With a certificate Tauri imports it into a throwaway keychain and signs the app with the hardened
# runtime; with the Apple ID as well it notarises and staples it. Each variable is exported only
# when it has a value, because Tauri reads an empty one as present. A build without the certificate
# is unsigned and still makes installers, so a fork or a missing secret stops nothing.

if [ -n "${SECRET_APPLE_CERTIFICATE:-}" ] && [ -n "${SECRET_APPLE_CERTIFICATE_PASSWORD:-}" ]; then
  export APPLE_CERTIFICATE="$SECRET_APPLE_CERTIFICATE"
  export APPLE_CERTIFICATE_PASSWORD="$SECRET_APPLE_CERTIFICATE_PASSWORD"
  # Tauri checks this against the certificate it imported, so a wrong one fails the build rather
  # than signing with something else.
  if [ -n "${SECRET_APPLE_SIGNING_IDENTITY:-}" ]; then
    export APPLE_SIGNING_IDENTITY="$SECRET_APPLE_SIGNING_IDENTITY"
  fi
  # Notarising needs all three: Tauri fails outright on an Apple ID without a team.
  if [ -n "${SECRET_APPLE_ID:-}" ] && [ -n "${SECRET_APPLE_PASSWORD:-}" ] && [ -n "${SECRET_APPLE_TEAM_ID:-}" ]; then
    export APPLE_ID="$SECRET_APPLE_ID"
    export APPLE_PASSWORD="$SECRET_APPLE_PASSWORD"
    export APPLE_TEAM_ID="$SECRET_APPLE_TEAM_ID"
  else
    echo "::warning::APPLE_ID, APPLE_PASSWORD or APPLE_TEAM_ID is not set, so the Mac app is signed but not notarised and macOS still blocks the first open"
  fi
else
  echo "::warning::APPLE_CERTIFICATE or APPLE_CERTIFICATE_PASSWORD is not set, so the Mac app is unsigned and macOS blocks the first open"
fi

unset SECRET_APPLE_CERTIFICATE SECRET_APPLE_CERTIFICATE_PASSWORD SECRET_APPLE_SIGNING_IDENTITY \
  SECRET_APPLE_ID SECRET_APPLE_PASSWORD SECRET_APPLE_TEAM_ID
