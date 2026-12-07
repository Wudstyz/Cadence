#!/bin/bash
# Crée build/Cadence.dmg à partir de build/Cadence.app (lancez d'abord ./build_app.sh).
set -euo pipefail
cd "$(dirname "$0")"
[ -d build/Cadence.app ] || ./build_app.sh
STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
ditto --noextattr --noqtn build/Cadence.app "$STAGE/Cadence.app"
ln -s /Applications "$STAGE/Applications"
rm -f build/Cadence.dmg
hdiutil create -volname "Cadence" -srcfolder "$STAGE" -ov -format UDZO build/Cadence.dmg >/dev/null
echo "✓ build/Cadence.dmg"
