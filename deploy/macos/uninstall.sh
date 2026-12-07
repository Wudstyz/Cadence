#!/bin/bash
# Retire le service (les données dans /Library/Application Support/Cadence sont conservées).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Lancez avec sudo."; exit 1; }
launchctl bootout system/fr.prestacom.cadence 2>/dev/null || true
rm -f /Library/LaunchDaemons/fr.prestacom.cadence.plist
rm -rf /usr/local/lib/cadence
echo "✓ Service retiré. Données conservées dans /Library/Application Support/Cadence."
