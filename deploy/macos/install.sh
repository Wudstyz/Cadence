#!/bin/bash
# Installe Cadence comme service Mac : démarre au démarrage de la machine (sans session ouverte),
# redémarre seul s'il s'arrête, et empêche la mise en veille. À lancer avec : sudo ./deploy/macos/install.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Lancez avec sudo."; exit 1; }
cd "$(dirname "$0")/../.."
NODE="$(sudo -u "${SUDO_USER:-root}" bash -lc 'command -v node' || true)"
[ -x "$NODE" ] || NODE=/opt/homebrew/opt/node@22/bin/node
[ -x "$NODE" ] || { echo "Node.js 22 introuvable."; exit 1; }
DEST=/usr/local/lib/cadence; DATA="/Library/Application Support/Cadence"; LABEL=fr.prestacom.cadence

mkdir -p "$DEST" "$DATA"
rm -rf "$DEST/src" "$DEST/public"
cp -R src public package.json LICENSE "$DEST/"
chmod 700 "$DATA"

cat > /Library/LaunchDaemons/$LABEL.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array>
    <string>$NODE</string><string>--disable-warning=ExperimentalWarning</string><string>$DEST/src/index.js</string></array>
  <key>EnvironmentVariables</key><dict>
    <key>CADENCE_DATA</key><string>$DATA</string>
    <key>CADENCE_PORT</key><string>8443</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>/var/log/cadence.log</string>
  <key>StandardErrorPath</key><string>/var/log/cadence.log</string>
</dict></plist>
PLIST
launchctl bootout system/$LABEL 2>/dev/null || true
launchctl bootstrap system /Library/LaunchDaemons/$LABEL.plist

# Machine dédiée : jamais de veille, redémarrage automatique après une coupure de courant
pmset -a sleep 0 disksleep 0 displaysleep 0 autorestart 1 womp 1 powernap 0 || true

echo "✓ Cadence installé et démarré (https://$(hostname):8443)."
  echo "  Ouvrez l'application : la première personne choisit son code à 6 chiffres et devient l'administrateur."
echo "  Journal technique   : /var/log/cadence.log"
echo "  Pensez à régler l'ouverture de session automatique et un serveur de temps local (pas d'internet)."
