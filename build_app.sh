#!/bin/bash
# Construit build/Cadence.app : l'application Mac (fenêtre + serveur Cadence embarqué).
#   - signature « ad hoc » (pas de compte développeur payant, pas de notarisation) ;
#   - le mode « serveur sur ce Mac » demande Node.js 22 ; le mode « serveur distant » n'a besoin de rien.
# Usage : ./build_app.sh
set -euo pipefail
cd "$(dirname "$0")"

APP_NAME="Cadence"
VERSION="${VERSION:-0.1.0}"
BUILD_NUMBER="${BUILD_NUMBER:-1}"
BUNDLE_ID="io.github.wudstyz.cadence"
OUT="build"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
APP="$WORK/$APP_NAME.app"

echo "▶ 1/4  Compilation (release, arm64)…"
(cd mac && swift build -c release --arch arm64)
BIN="$(cd mac && swift build -c release --arch arm64 --show-bin-path)/$APP_NAME"
[ -f "$BIN" ] || { echo "✗ binaire introuvable : $BIN"; exit 1; }

echo "▶ 2/4  Assemblage…"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/server"
cp "$BIN" "$APP/Contents/MacOS/$APP_NAME"
cp assets/Cadence.icns "$APP/Contents/Resources/Cadence.icns"
cp -R src public package.json LICENSE "$APP/Contents/Resources/server/"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>fr</string>
  <key>CFBundleLocalizations</key><array><string>fr</string></array>
  <key>CFBundleExecutable</key><string>$APP_NAME</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$BUILD_NUMBER</string>
  <key>CFBundleIconFile</key><string>Cadence</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.utilities</string>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>© 2026 Prestacom Audiovisuel. Tous droits réservés.</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>NSLocalNetworkUsageDescription</key>
  <string>Cadence se connecte au serveur de la régie (et, en mode local, aux appareils de l'installation) sur votre réseau local.</string>
</dict>
</plist>
PLIST
plutil -lint "$APP/Contents/Info.plist" >/dev/null

echo "▶ 3/4  Signature ad hoc…"
codesign --force --deep --sign - "$APP" >/dev/null

echo "▶ 4/4  Copie dans $OUT/…"
mkdir -p "$OUT"; rm -rf "$OUT/$APP_NAME.app"
ditto --noextattr --noqtn "$APP" "$OUT/$APP_NAME.app"
echo "✓ $OUT/$APP_NAME.app"
