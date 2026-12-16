<div align="center">

<img src="docs/icon-256.png" width="128" alt="Icône de Cadence">

# Cadence

**La régie d'une exposition qui tourne toute seule : elle allume le matin, éteint le soir, et se commande d'une tablette ou d'un Mac.**

![Node](https://img.shields.io/badge/Node-22-lightgrey) ![Dépendances](https://img.shields.io/badge/d%C3%A9pendances-aucune-green) ![Tests](https://img.shields.io/badge/tests-60%20OK-green) ![Licence privée](https://img.shields.io/badge/licence-priv%C3%A9e-red)

[English version](README.en.md)

</div>

Cadence pilote l'installation audiovisuelle d'un musée ou d'une exposition : **vidéoprojecteurs, écrans, PC, lecteurs, amplis, multiprises**. Elle suit les horaires du musée, se commande d'une tablette ou de l'application Mac, peut être surveillée et réglée à distance, et tient **cinq mois sans internet**.

## Aperçu

| | |
|---|---|
| ![Accueil](docs/captures/02-accueil.jpg)<br>**Accueil** : Ouvrir, Fermer, le son, les salles | ![Connexion](docs/captures/01-connexion.jpg)<br>**Connexion** : code à 6 chiffres, clavier mélangé |
| ![Appareils](docs/captures/03-appareils.jpg)<br>**Appareils** : chaque appareil, un par un | ![Ajouter un appareil](docs/captures/09-ajouter-appareil.jpg)<br>**Ajouter un appareil** : on choisit une tuile |
| ![Scène](docs/captures/10-scene.jpg)<br>**Scènes** : chaque étape se lit comme une phrase | ![Aide](docs/captures/07-aide.jpg)<br>**Aide** : un guide pas à pas dans l'application |

## Documentation

| Document | Pour qui | Lire en ligne | Word |
|---|---|---|---|
| Guide complet, avec captures | Agent, régisseur, technicien | [lire](docs/sources/Cadence-guide-complet.md) | [docx](docs/Cadence-guide-complet.docx) |
| Présentation | Découvrir Cadence | [lire](docs/sources/Cadence-presentation.md) | [docx](docs/Cadence-presentation.docx) |
| Cahier des charges | Ce que l'application doit faire | [lire](docs/sources/Cadence-cahier-des-charges.md) | [docx](docs/Cadence-cahier-des-charges.docx) |
| Dossier d'architecture technique, avec schémas | Installateur, administrateur réseau | [lire](docs/sources/Cadence-DAT.md) | [docx](docs/Cadence-DAT.docx) |

## Ce qu'elle fait

- **Allume tout le matin, éteint tout le soir**, seule, selon le calendrier du musée : horaires par jour, fermeture hebdomadaire, nocturnes, exceptions datées (jours fériés, vacances, soirées spéciales). Les appareils démarrent un peu avant l'ouverture et s'éteignent un peu après la fermeture (réglable).
- **Scènes et séquences** : Ouvrir, Fermer, Maintenance, et les vôtres. Une scène enchaîne des étapes avec des attentes (la multiprise d'abord, puis les PC, puis les projecteurs, un par un pour éviter l'appel de courant) ; commande par appareil, par zone ou globale.
- **Trois profils** sur tablette ou Mac, en HTTPS, avec un **code à 6 chiffres** saisi sur un clavier dont les chiffres changent de place à chaque touche (comme une appli de banque) : l'**agent** appuie sur « Ouvrir » / « Fermer », règle le niveau sonore, met les vidéos en pause ; le **régisseur** commande chaque appareil et l'agenda ; le **technicien** configure tout.
- **Niveaux sonores préréglés** (Muet, Bas, Normal, Fort, modifiables, avec des valeurs propres à un appareil si besoin), **pause et reprise des vidéos**.
- **Applications des postes** : lancées au démarrage dans l'ordre voulu, surveillées (processus, port, page web, « ping »), relancées, puis relance du poste ou de l'appareil seul si besoin (voir `docs/SUPERVISION.md`).
- **Alertes par e-mail** quand un problème dure, **journal archivé** automatiquement, écran de **secours des multiprises** NETIO, écran **À propos**.
- **Consommation** par appareil (mesurée par les multiprises NETIO à comptage, sinon estimée) et **rapport mensuel en CSV ou PDF**, écrit automatiquement dans `rapports/` à la fin de chaque mois (résolution de la mesure : 5 minutes).
- **Journal nominatif** de chaque action (qui, quoi, quand, depuis quelle adresse), **chaîné par hachage** : toute modification après coup est détectée. Export CSV.
- **Du matériel qui change d'une exposition à l'autre** : chaque appareil se marque « présent » ou « absent » en un geste ; un appareil absent est ignoré partout (scènes, alertes, mesures) mais reste déclaré. La configuration complète (appareils, scènes, calendrier, réglages) s'exporte et se réimporte, sans racheter de licence. Elle fonctionne aussi avec très peu de matériel, ou aucun.

## Appareils pris en charge

PJLink (vidéoprojecteurs), Samsung MDC, LG, NETIO (multiprises, y compris l'armement du planning interne de secours), PC Windows / Linux (réveil réseau, arrêt, relance d'application), BrightSign, et tout équipement à commandes TCP / UDP / HTTP (lecteurs Waves System, amplis). Le détail, les sources et **ce qui reste à valider sur le matériel** : [docs/PROTOCOLES.md](docs/PROTOCOLES.md).

## Tenir cinq mois sans internet, sans surveillance

- **Aucune connexion sortante** : ni licence, ni mise à jour, ni service en ligne.
- **Redémarrage automatique** après une coupure : service système (relancé s'il s'arrête), pas de veille, redémarrage du Mac après coupure de courant. À la reprise en pleine journée, l'ouverture est **rejouée** ; une ouverture manquée est rattrapée ; une journée entière manquée n'allume rien.
- **Auto-réparation** : si un appareil ne suit pas l'ordre donné (projecteur disjoncté, PC arrivé en retard), la commande est renvoyée, sans excès (8 essais par heure et par appareil). Un **filet de sécurité** éteint tout en fin de soirée si on a oublié.
- **Calendrier de secours** dans les multiprises NETIO : programmé une fois dans leur interface, armé ou désarmé depuis Cadence.
- État écrit en base (SQLite, mode WAL) : rien ne se perd dans une coupure. Aucune dépendance npm : rien à mettre à jour, rien qui casse.

## Sûreté de l'accès à distance

HTTPS (certificat généré, renouvelé automatiquement ou fourni par vous), **comptes nominatifs**, codes hachés (scrypt), blocage après cinq échecs, session limitée, protection contre les requêtes forgées, en-têtes de sécurité, **liste d'adresses autorisées** (par exemple le seul réseau du VPN). La connexion depuis le bureau passe par **votre VPN** : Cadence n'ouvre rien sur internet.

## Essayer (sans matériel)

```bash
npm test                   # 60 tests : calendrier, rattrapage après coupure, protocoles, droits, journal, rapports, simulation d'endurance sur 150 jours
npm run demo               # appareils simulés, scènes et calendrier d'exemple (code administrateur de démonstration : 246813)
```

Puis ouvrir <https://localhost:8443> (certificat auto-signé).

## Application Mac

```bash
./build_app.sh             # construit build/Cadence.app (icône, serveur et Node.js embarqués)
./make_dmg.sh              # crée build/Cadence.dmg, à donner tel quel à un testeur
```

L'application affiche l'interface dans une fenêtre et se connecte soit à **un serveur sur ce Mac** (elle le lance elle-même, avec son Node.js embarqué : **rien à installer**, Mac à puce Apple, macOS 13 ou plus), soit à **un autre serveur** (le même que les tablettes, par le réseau ou le VPN). Le certificat auto-signé est validé **une fois par empreinte**, puis mémorisé ; un changement d'empreinte est signalé. Le clair (HTTP) n'est admis que vers ce Mac.

## Application Windows

```bash
NODE_WIN_ZIP=/chemin/node-v22.x.y-win-x64.zip ./build_windows.sh   # produit build/windows/Cadence-Setup-0.1.0.exe (+ un zip)
```

Un **installateur** classique (`Cadence-Setup-0.1.0.exe`, sans droits administrateur) : Node.js 22 est inclus, **rien d'autre à installer** (Windows 10 ou 11, 64 bits). Cadence s'ouvre dans sa propre fenêtre (Edge ou Chrome, déjà présents) ; fermer la fenêtre arrête le serveur. L'installateur n'est pas signé : Windows affiche « Informations complémentaires » puis « Exécuter quand même » une fois. Construction depuis un Mac : `brew install makensis` et le zip Node « win-x64 » officiel. Le certificat HTTPS est fabriqué par Cadence elle-même (pas besoin d'openssl).

## Installer sur la machine de la régie (24 h/24)

```bash
sudo ./deploy/macos/install.sh       # Mac : service au démarrage, sans veille, redémarrage après coupure
sudo ./deploy/linux/install.sh       # Linux : service systemd
.\deploy\windows\install.ps1         # Windows : tâche planifiée (PowerShell administrateur)
```

Au premier démarrage, **la première personne qui ouvre l'application choisit son code à 6 chiffres et devient l'administrateur** (faites-le dès l'installation, avant de donner l'adresse aux autres). Elle définit ensuite les codes et les profils des autres dans Réglages → Comptes. Le code identifie la personne et détermine son profil. En ligne de commande : `node src/cli.js adduser <nom> <agent|regisseur|technicien> [code]` et `setcode <identifiant> [code]`. Pas d'internet ? Prévoir une source de temps locale (la machine doit garder la bonne heure).

## Organisation

```
src/        serveur (API, planification, scènes, pilotes, journal, rapports)
src/drivers/   PJLink, Samsung, LG, NETIO, PC, BrightSign, équipement générique, simulé
public/     interface tablette (page unique, sans dépendance)
mac/        application Mac (Swift, fenêtre WebKit)
deploy/     installation en service (macOS, Linux, Windows)
docs/       cahier des charges, DAT, présentation, guide complet (Word), protocoles, supervision
test/       tests (appareils simulés, faux serveurs de protocole)
```

## Licence

Propriétaire, © 2026 Prestacom Audiovisuel : voir [LICENSE](LICENSE).
