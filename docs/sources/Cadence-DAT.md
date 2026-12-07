---
title: "Cadence — Dossier d'architecture technique"
subtitle: "Régie audiovisuelle d'exposition"
author: "Prestacom Audiovisuel"
date: "7 décembre 2026 — version 0.1.0"
lang: fr
---

# 1. Objet

Ce dossier décrit l'architecture technique de Cadence : ses composants, ses flux réseau, ses données, sa sécurité, son déploiement et son exploitation. Il s'adresse à l'installateur, à l'administrateur réseau du site et à toute personne chargée de maintenir l'application.

Cadence est un logiciel propriétaire de Prestacom Audiovisuel.

# 2. Vue d'ensemble

Cadence est un **serveur unique**, installé sur une machine de la régie (le « poste Cadence »), qui :

- sert une interface web aux tablettes, aux navigateurs et à l'application Mac ;
- envoie des commandes au matériel audiovisuel par le réseau local ;
- planifie, supervise, mesure et journalise.

```
 Tablettes / navigateurs ─┐
 Application Mac ─────────┤  HTTPS 8443        ┌── Vidéoprojecteurs (PJLink)
 Bureau distant (VPN) ────┘                    ├── Écrans Samsung / LG
            │                                  ├── PC (réveil réseau, SSH)
            ▼                                  ├── Lecteurs Waves / BrightSign
   ┌──────────────────┐   réseau local         ├── Amplis (Tesira, Q-SYS, Denon)
   │  Poste Cadence   │ ───────────────────────┼── Multiprises NETIO
   │  serveur Node 22 │                        └── Autres (TCP / UDP / HTTP)
   │  base SQLite     │ ◄── « ping » des applications (HTTPS)
   └──────────────────┘ ──► messagerie du site (SMTP, facultatif)
```

Principes directeurs :

- **Aucune connexion sortante vers internet.** Ni licence en ligne, ni mise à jour, ni télémétrie.
- **Aucune dépendance externe** : seul Node.js 22 (≥ 22.13) est requis ; la base de données est celle intégrée à Node (`node:sqlite`).
- **Tout l'état est en base** : une coupure de courant ne perd rien.
- **Le poste Cadence et le matériel sont sur le même réseau local.**

# 3. Composants logiciels

## 3.1 Serveur (`src/`)

| Module | Rôle |
|------------------------------|----------------------------------------------------------------------|
| `index.js` | Point d'entrée : ouvre la base, démarre le serveur et les boucles périodiques. |
| `app.js` | Serveur HTTP(S), routes de l'API, contrôle des droits, en-têtes de sécurité, fichiers statiques. |
| `auth.js` | Comptes, codes à 6 chiffres, clavier mélangé, sessions, blocage après échecs. |
| `fleet.js` | Parc d'appareils : une file d'attente par appareil, état voulu, état lu, renvoi de commande. |
| `drivers/` | Pilotes par protocole (voir §5). |
| `profiles.js` | Bibliothèque de modèles d'appareils pré-remplis. |
| `scenes.js` | Exécution des scènes (étapes, attentes, écarts). |
| `calendar.js` | Horaires hebdomadaires, nocturnes, exceptions datées. |
| `scheduler.js` | Déclenchement automatique de l'ouverture et de la fermeture, reprise après coupure, extinction de sécurité. |
| `supervisor.js` | Lancement, contrôle et relance des applications ; redémarrage d'un appareil ; « ping ». |
| `energy.js` | Relevé de consommation chaque minute, enregistré par tranches de 5 minutes. |
| `report.js`, `pdf.js` | Rapports mensuels CSV et PDF (PDF produit sans bibliothèque). |
| `audit.js` | Journal chaîné par hachage, archivage mensuel. |
| `mailer.js` | Envoi d'e-mails d'alerte (SMTP sans bibliothèque). |
| `tls.js` | Certificat HTTPS auto-signé, généré et renouvelé. |
| `cli.js` | Ligne de commande : comptes, codes, données de démonstration. |

Volume : environ 3 100 lignes de JavaScript, serveur et interface compris.

## 3.2 Interface (`public/`)

Page unique en HTML, CSS et JavaScript, sans bibliothèque. Elle interroge l'API et se rafraîchit périodiquement. Onglets : Accueil, Appareils, Calendrier, Consommation, Journal, Réglages, Aide, À propos — affichés selon le profil.

## 3.3 Application Mac (`mac/`)

Application SwiftUI qui affiche l'interface dans une fenêtre WebKit. Deux modes :

- **serveur sur ce Mac** : elle lance elle-même le serveur embarqué (Node 22 requis) ;
- **autre serveur** : elle se connecte au poste Cadence par le réseau ou le VPN.

Le certificat auto-signé est accepté une fois, par son empreinte, puis mémorisé ; tout changement d'empreinte est signalé. Le HTTP en clair n'est admis que vers la machine locale. L'application n'est pas signée.

## 3.4 Boucles périodiques

| Boucle | Période | Effet |
|------------------------------|----------------------------------------|------------------------------|
| Lecture de l'état des appareils | 30 s (réglable) | Met à jour les états, détecte les appareils injoignables. |
| Planificateur | 10 s | Lance l'ouverture et la fermeture, l'extinction de sécurité. |
| Renvoi de commande | 60 s | Renvoie l'ordre à un appareil qui ne l'a pas suivi (8 essais par heure). |
| Superviseur | 15 s | Contrôle les applications, relance, escalade. |
| Alertes e-mail | 60 s | Envoie, répète, signale le retour à la normale. |
| Consommation | relevé chaque minute | Puissance moyenne par appareil, enregistrée par tranches de 5 minutes. |
| Purge des sessions expirées | 1 h | Supprime les sessions périmées. |
| Témoin de vie | 30 s | Écrit le fichier `heartbeat` dans le dossier de données, pour un contrôle extérieur. |
| Rapports mensuels | 1 h | Écrit le rapport du mois écoulé s'il manque. |
| Archivage du journal | 6 h | Archive les mois anciens en CSV. |
| Reprise au démarrage | 5 s après le lancement | Rejoue ou rattrape l'ouverture selon l'heure. |

# 4. Flux réseau

## 4.1 Flux entrants vers le poste Cadence

| Source | Port | Protocole | Usage |
|-------------------------|-------------------------|-------------------------|-------------------------|
| Tablettes, navigateurs, application Mac | 8443/TCP (réglable) | HTTPS | Interface et API. |
| PC et matériels de l'exposition | 8443/TCP | HTTPS | « Ping » de présence des applications (adresse secrète). |
| Bureau distant | 8443/TCP par le VPN du site | HTTPS | Surveillance et réglages à distance. |

Cadence n'ouvre rien sur internet : l'accès distant passe exclusivement par le VPN du site, et une liste d'adresses autorisées (plages CIDR) peut restreindre l'accès.

## 4.2 Flux sortants vers le matériel

| Matériel | Protocole | Port par défaut |
|------------------------------|----------------------------------------|------------------------------|
| Vidéoprojecteurs | PJLink classe 1 (TCP) | 4352 |
| Écrans Samsung | MDC (TCP) | 1515 |
| Écrans LG | Commandes série sur IP (TCP) | 9761 |
| Multiprises NETIO | API JSON (HTTP) | 80 |
| PC | Réveil réseau (UDP diffusion), SSH | 9, 22 |
| Lecteurs BrightSign | HTTPS (serveur de diagnostic), UDP | 443, 5000 |
| Lecteurs vidéo Waves System (EVP380, VP320, VP330) | Trames de 3 octets (TCP) | 65079 |
| Lecteur audio Waves EventPlayer mkII | Liaison série via convertisseur série-IP (TCP) | 4001 (selon le convertisseur) |
| Biamp Tesira | Protocole texte (TCP) | 23 |
| Q-SYS | Protocole de commande externe (TCP) | 1702 |
| Denon / Marantz | Commandes texte (TCP) | 23 |
| Autre appareil | TCP, UDP ou HTTP | à définir |

Les ports ci-dessus sont les valeurs usuelles ; le détail des commandes, leurs sources et ce qui reste à valider figurent dans `PROTOCOLES.md`.

## 4.3 Flux sortant facultatif

| Destination | Protocole | Usage |
|------------------------------|----------------------------------------|------------------------------|
| Serveur de messagerie du site | SMTP (clair, STARTTLS ou TLS) | E-mails d'alerte. Désactivé par défaut. |

# 5. Pilotes d'appareils

Chaque pilote expose les mêmes opérations : lire l'état, allumer, éteindre, et selon le matériel : volume, muet, entrée, pause, reprise, commande particulière.

| Pilote | Matériel | Particularités |
|------------------------------|----------------------------------------|------------------------------|
| `pjlink` | Vidéoprojecteurs | Authentification PJLink, états « chauffe » et « refroidissement ». |
| `samsung` | Écrans Samsung | Numéro d'écran (ID). |
| `lg` | Écrans LG | Numéro d'écran (Set ID), coupure d'image, verrouillage de la télécommande. |
| `netio` | Multiprises NETIO | Prise par prise, comptage électrique, armement du planning interne (actions 20 et 21). |
| `pc` | Ordinateurs | Réveil réseau, arrêt et redémarrage, lancement et contrôle d'applications par SSH. |
| `brightsign` | Lecteurs BrightSign | Redémarrage, commandes UDP. |
| `generic` | Tout le reste | Commandes décrites par des modèles avec variables (`{value}`, `{host}`, `{hex}`…). |
| `sim` | Appareil simulé | Démonstration et tests. |

La bibliothèque de modèles (`profiles.js`) classe chaque modèle : **documenté** (commandes vérifiées dans la documentation du fabricant), **à valider** (connues, à essayer sur l'appareil) ou **à compléter**.

# 6. Données

## 6.1 Base de données

Fichier `cadence.db` (SQLite, mode WAL, synchronisation normale) dans le dossier de données.

| Table | Contenu |
|------------------------------|----------------------------------------------------------------------|
| `devices` | Appareils : identifiant, nom, type, zone, adresse, port, options, présent ou absent. |
| `scenes` | Scènes : nom, genre, profil minimal, étapes, icône. |
| `users` | Comptes : nom, profil, code haché, index de code, désactivé. |
| `sessions` | Sessions ouvertes : jeton, compte, expiration, adresse. |
| `audit` | Journal : date, auteur, profil, adresse, action, cible, détail, résultat, hachage chaîné. |
| `sched_log` | Mémoire du planificateur (ce qui a déjà été lancé chaque jour). |
| `energy` | Consommation : puissance moyenne et part du temps allumé, par tranche de 5 minutes. |
| `kv` | Réglages, calendrier, mode, ancre du journal, états du superviseur. |

## 6.2 Fichiers

| Emplacement | Contenu |
|------------------------------|----------------------------------------------------------------------|
| `data/cadence.db` | Base de données. |
| `data/` (certificat) | Certificat et clé HTTPS. |
| `rapports/` | Rapports mensuels CSV et PDF. |
| `journal/` | Archives mensuelles du journal (`journal-AAAA-MM.csv`). |

## 6.3 Sauvegarde

La configuration complète (appareils, scènes, calendrier, réglages) s'exporte en un fichier et se réimporte depuis Réglages. Le mot de passe de messagerie en est exclu. Pour une sauvegarde intégrale, copier le dossier de données, service arrêté.

# 7. Sécurité

## 7.1 Authentification

- **Code à 6 chiffres** par personne. Le code identifie le compte et son profil.
- Codes stockés **hachés** (scrypt) ; un index chiffré (HMAC) garantit l'unicité sans conserver le code.
- Codes trop simples refusés (chiffres identiques, suites).
- **Clavier mélangé à usage unique** : le serveur tire une disposition par chiffre ; le navigateur n'envoie que la position des touches, jamais les chiffres.
- **Blocage par adresse** après cinq échecs : 5 minutes, puis 10, 20… jusqu'à 60.
- **Premier compte** : la première personne qui choisit un code devient administrateur (profil technicien). Les autres comptes sont créés par elle.

## 7.2 Sessions et requêtes

- Cookie de session `HttpOnly`, `SameSite=Strict`, `Secure` en HTTPS ; durée 12 heures (réglable).
- Protection contre les requêtes forgées, en-têtes de sécurité.
- Contrôle du profil sur chaque route : agent, régisseur, technicien.
- Liste d'adresses autorisées facultative (plages CIDR).

## 7.3 Chiffrement

HTTPS avec certificat auto-signé (RSA 2048, valable 800 jours, renouvelé automatiquement) couvrant les noms et adresses de la machine, ou certificat fourni par le site.

## 7.4 Secrets

- Le mot de passe de messagerie n'est jamais renvoyé par l'API (masqué) ni exporté.
- Les adresses de « ping » contiennent un jeton signé propre à chaque application.
- Les mots de passe des appareils sont conservés dans la base locale : protéger l'accès au poste Cadence.

## 7.5 Traçabilité

Chaque action est inscrite au journal avec son auteur, sa date et son adresse. Chaque ligne contient le hachage de la précédente : une modification après coup est détectée par la vérification. L'archivage conserve une ancre pour que la chaîne reste vérifiable.

# 8. Disponibilité et reprise

| Situation | Comportement |
|------------------------------|----------------------------------------------------------------------|
| Le serveur s'arrête | Le service système le relance. |
| Coupure de courant | La machine redémarre, le service aussi ; 5 secondes après, le planificateur reprend. |
| Reprise en pleine journée | La scène d'ouverture est rejouée. |
| Ouverture manquée | Elle est rattrapée. |
| Journée entière manquée | Rien n'est allumé. |
| Un appareil ne suit pas l'ordre | La commande est renvoyée, 8 essais par heure au plus. |
| Une application ne répond plus | Relance (3 par heure au plus), puis redémarrage de l'appareil (3 par jour au plus), puis alerte. |
| Fermeture oubliée | Extinction de sécurité à 23 h 45 (réglable). |
| Le poste Cadence est hors service | Les multiprises NETIO appliquent leur planning interne, s'il a été programmé et armé. |

Le détail de la supervision figure dans `SUPERVISION.md`.

# 9. Déploiement

## 9.1 Prérequis

- Une machine allumée en permanence : Mac, PC Linux ou PC Windows.
- Node.js 22.13 ou plus récent.
- `openssl` pour générer le certificat (présent sur macOS et Linux).
- Une adresse IP fixe sur le réseau de l'exposition.
- Une source de temps locale si le site n'a pas internet.

## 9.2 Installation en service

| Système | Commande | Effet |
|------------------------------|----------------------------------------|------------------------------|
| macOS | `sudo ./deploy/macos/install.sh` | Service au démarrage, pas de veille, redémarrage après coupure de courant. |
| Linux | `sudo ./deploy/linux/install.sh` | Service systemd. |
| Windows | `.\deploy\windows\install.ps1` | Tâche planifiée (PowerShell administrateur). |

## 9.3 Paramètres de lancement

| Variable | Défaut | Rôle |
|------------------------------|----------------------------------------|------------------------------|
| `CADENCE_DATA` | `./data` | Dossier de données. |
| `CADENCE_PORT` | `8443` | Port d'écoute. |
| `CADENCE_HOST` | `0.0.0.0` | Adresse d'écoute. |
| `CADENCE_INSECURE` | non défini | `1` = HTTP en clair, pour essais locaux uniquement. |
| `REGIE_TIMESCALE` | `1` | Accélère les attentes (tests et démonstration). |

## 9.4 Première mise en service

1. Installer le service.
2. Ouvrir `https://<adresse-du-poste>:8443` et choisir le code administrateur.
3. Déclarer les appareils, les tester un par un.
4. Régler le calendrier et les scènes.
5. Créer les comptes des agents et du régisseur.
6. Programmer et armer le secours des multiprises.
7. Exporter la configuration.

# 10. Exploitation

- **Surveillance** : bandeau d'alertes sur l'accueil, e-mails d'alerte, onglet Journal.
- **Ligne de commande** : `node src/cli.js adduser <nom> <agent|regisseur|technicien> [code]`, `setcode <identifiant> [code]`.
- **Mise à jour** : remplacer les fichiers de l'application, relancer le service. Les données ne sont pas touchées ; le schéma de la base migre seul.
- **Changement d'exposition** : marquer absents les appareils retirés, ou importer une autre configuration.

# 11. Tests et qualité

- 58 tests automatiques, lancés par `npm test` : calendrier, planificateur, pilotes (face à de faux appareils), API et droits, superviseur, alertes, journal, rapports, simulation d'endurance de 150 jours.
- `npm run demo` : appareils simulés, scènes et calendrier d'exemple.

# 12. Limites connues

- **Aucun essai sur matériel réel à ce jour.** Les pilotes sont vérifiés face à des appareils simulés et à la documentation des fabricants.
- Les scripts d'installation Linux et Windows n'ont jamais été exécutés.
- Le planning interne des multiprises NETIO ne peut pas être écrit à distance : seuls l'armement et le désarmement le sont.
- Les lecteurs vidéo Waves System ne répondent pas en TCP : leur état est déduit des commandes envoyées.
- Amplis non intégrés faute de commandes vérifiées : Audac, Yamaha, Extron, Ecler, Crown, Powersoft.
- L'application Mac n'est pas signée : macOS demande une confirmation à la première ouverture.
- La machine doit rester à l'heure : sans internet, prévoir une source de temps locale.
