#!/bin/bash
# Construit l'installateur Windows depuis un Mac : build/windows/Cadence-Setup-<version>.exe (+ un zip de secours).
# Il faut, en entrée : un Node.js 22 Windows officiel (zip « win-x64 » de nodejs.org) → NODE_WIN_ZIP=/chemin/node-v22.x.y-win-x64.zip
# et, pour le .exe, makensis (brew install makensis). Sans makensis, seul le zip est produit.
# Usage : NODE_WIN_ZIP=… ./build_windows.sh
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${VERSION:-0.1.0}"
NODE_WIN_ZIP="${NODE_WIN_ZIP:?indiquez NODE_WIN_ZIP=/chemin/node-v22.x.y-win-x64.zip}"
OUT="build/windows"; rm -rf "$OUT"; mkdir -p "$OUT"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
STAGE="$WORK/app"; mkdir -p "$STAGE/server" "$STAGE/node"

echo "▶ 1/4  Node.js Windows…"
unzip -q "$NODE_WIN_ZIP" -d "$WORK/nodezip"
NODE_EXE="$(find "$WORK/nodezip" -maxdepth 2 -name node.exe | head -1)"
[ -f "$NODE_EXE" ] || { echo "✗ node.exe introuvable dans $NODE_WIN_ZIP"; exit 1; }
cp "$NODE_EXE" "$STAGE/node/node.exe"
NODE_DIR="$(dirname "$NODE_EXE")"; [ -f "$NODE_DIR/LICENSE" ] && cp "$NODE_DIR/LICENSE" "$STAGE/node/LICENSE-Node.txt" || true

echo "▶ 2/4  Serveur et lanceur…"
cp -R src public package.json LICENSE "$STAGE/server/"
cp windows/lancer.ps1 windows/Cadence.vbs windows/Cadence.ico "$STAGE/"

echo "▶ 3/4  Paquet zip (installation par script)…"
ZIPDIR="$WORK/zip/Cadence-$VERSION-Windows"; mkdir -p "$ZIPDIR"
cp -R "$STAGE" "$ZIPDIR/app"
cp windows/installer.ps1 windows/desinstaller.ps1 "windows/Installer Cadence.cmd" windows/LISEZMOI.txt "$ZIPDIR/"
(cd "$WORK/zip" && zip -q -r -X "$OLDPWD/$OUT/Cadence-$VERSION-Windows.zip" "Cadence-$VERSION-Windows")
echo "✓ $OUT/Cadence-$VERSION-Windows.zip"

echo "▶ 4/4  Installateur .exe…"
if command -v makensis >/dev/null; then
  LC_ALL=en_US.UTF-8 makensis -V2 -DVERSION="$VERSION" -DSTAGE="$STAGE" -DOUTFILE="$PWD/$OUT/Cadence-Setup-$VERSION.exe" windows/cadence.nsi
  echo "✓ $OUT/Cadence-Setup-$VERSION.exe"
else
  echo "⚠ makensis absent : pas de .exe (brew install makensis)"
fi
ls -lh "$OUT"
