#!/bin/bash
# Crée build/Cadence.dmg (reconstruit d'abord build/Cadence.app). Le DMG se donne tel quel à un testeur.
set -euo pipefail
cd "$(dirname "$0")"
./build_app.sh
STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
ditto --noextattr --noqtn build/Cadence.app "$STAGE/Cadence.app"
ln -s /Applications "$STAGE/Applications"
cat > "$STAGE/Premier lancement.txt" <<'TXT'
CADENCE — régie d'exposition (Prestacom Audiovisuel)

1. Glissez Cadence dans le dossier Applications.

2. Premier lancement : l'application n'est pas signée, macOS la bloque une fois.
   - Clic droit (ou Ctrl + clic) sur Cadence > Ouvrir > Ouvrir.
   - Si macOS refuse : Réglages Système > Confidentialité et sécurité > « Ouvrir quand même ».
   - Autre solution, dans le Terminal :  xattr -cr /Applications/Cadence.app

3. Au premier écran, choisissez « Serveur sur ce Mac » : rien d'autre à installer.
   Choisissez ensuite votre code à 6 chiffres : vous devenez l'administrateur.

4. Pour essayer sans matériel : Réglages > Appareils > Ajouter un appareil,
   ou demandez les données de démonstration à Prestacom.

Fonctionne sur Mac avec puce Apple (macOS 13 ou plus récent).
Les données sont dans ~/Library/Application Support/Cadence.
Logiciel propriétaire de Prestacom Audiovisuel. Tous droits réservés.
TXT
rm -f build/Cadence.dmg
hdiutil create -volname "Cadence" -srcfolder "$STAGE" -ov -format UDZO build/Cadence.dmg >/dev/null
echo "✓ build/Cadence.dmg ($(du -h build/Cadence.dmg | cut -f1))"
