#!/bin/bash
# Installe Cadence comme service systemd. À lancer avec : sudo ./deploy/linux/install.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Lancez avec sudo."; exit 1; }
cd "$(dirname "$0")/../.."
command -v node >/dev/null || { echo "Node.js 22 requis."; exit 1; }
id cadence >/dev/null 2>&1 || useradd --system --home /var/lib/cadence --shell /usr/sbin/nologin cadence
mkdir -p /opt/cadence /var/lib/cadence
rm -rf /opt/cadence/src /opt/cadence/public
cp -R src public package.json LICENSE /opt/cadence/
chown -R cadence: /var/lib/cadence
install -m 644 deploy/linux/cadence.service /etc/systemd/system/cadence.service
systemctl daemon-reload && systemctl enable --now cadence
echo "✓ Cadence démarré. Ouvrez l'application : la première personne choisit son code à 6 chiffres et devient l'administrateur."
