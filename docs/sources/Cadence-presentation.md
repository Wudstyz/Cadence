---
title: "Cadence — Présentation"
subtitle: "La régie d'exposition qui tourne toute seule"
author: "Prestacom Audiovisuel"
date: "7 décembre 2026 — version 0.1.0"
lang: fr
---

# Cadence en une phrase

Cadence allume toute l'exposition le matin, l'éteint le soir, la surveille dans la journée, et se commande d'un seul bouton depuis une tablette ou un Mac.

Elle est conçue et détenue par **Prestacom Audiovisuel**. C'est un logiciel propriétaire.

# Le problème

Une exposition, c'est des dizaines d'appareils : vidéoprojecteurs, écrans, ordinateurs, lecteurs, amplis. Chaque matin il faut tout allumer dans le bon ordre, chaque soir tout éteindre, et dans la journée vérifier que rien n'est tombé en panne.

Sans outil, cela repose sur une personne, une liste papier et plusieurs télécommandes. Un oubli, et un projecteur reste allumé toute la nuit ; une panne, et personne ne le voit avant un visiteur.

# Ce que Cadence apporte

## Tout se fait tout seul

Le régisseur saisit les horaires du musée une fois : jours d'ouverture, fermeture hebdomadaire, nocturnes, jours fériés. Cadence allume avant l'ouverture et éteint après la fermeture, tous les jours, sans que personne n'y pense.

## Un bouton pour tout ouvrir

Sur l'accueil, trois grands boutons : **Ouvrir**, **Fermer**, **Maintenance**. L'agent d'accueil appuie, confirme, et l'exposition démarre dans l'ordre : les prises, puis les ordinateurs, puis les projecteurs un par un.

## Une interface que tout le monde comprend

Des couleurs, des pastilles (vert : allumé ; gris : éteint ; orange : en cours ; rouge : problème), des boutons écrits en toutes lettres. Un onglet **Aide** explique chaque geste, étape par étape, selon le profil de la personne.

## Elle se répare seule

- Un appareil n'a pas suivi l'ordre ? Cadence le lui renvoie.
- Une application s'est arrêtée sur un PC ? Cadence la relance.
- Elle ne repart pas ? Cadence redémarre ce PC, et lui seul.
- Le problème dure ? Un e-mail prévient le technicien.

## Elle tient cinq mois sans internet

Aucune connexion extérieure n'est nécessaire : ni licence, ni mise à jour, ni service en ligne. Après une coupure de courant, la machine redémarre, Cadence aussi, et l'exposition reprend là où elle devait être.

## Elle suit la consommation

Cadence indique l'électricité utilisée par chaque appareil et produit un rapport chaque mois, en CSV et en PDF.

## Elle garde la trace de tout

Chaque action est notée : qui, quoi, quand. Ce journal ne peut pas être modifié après coup sans que cela se voie.

## Elle resservira

D'une exposition à l'autre, le matériel change. Un appareil se marque « absent » en un geste, sans être effacé. Toute la configuration s'exporte et se réimporte.

# Pour qui

| Profil | Ce qu'il voit |
|------------------------------|----------------------------------------------------------------------|
| **Agent d'accueil** | Ouvrir, Fermer, le son, la pause des vidéos, le calendrier, l'aide. |
| **Régisseur** | En plus : chaque appareil, les horaires, la consommation. |
| **Technicien** | En plus : le journal, l'ajout d'appareils, les scènes, les comptes, les alertes, le secours. |

Chacun se connecte avec **son code à 6 chiffres**, sur un clavier dont les chiffres changent de place, comme sur une application bancaire. Le code suffit : il dit qui est la personne et ce qu'elle a le droit de faire.

# Le matériel pris en charge

| Famille | Modèles |
|------------------------------|----------------------------------------------------------------------|
| Vidéoprojecteurs | Tous ceux compatibles PJLink |
| Écrans | Samsung, LG |
| Ordinateurs | Windows, Linux, Mac |
| Lecteurs | Waves System (EventPlayer, EVP380, VP320, VP330), BrightSign |
| Son | Biamp Tesira, Q-SYS, Denon / Marantz |
| Alimentation | Multiprises NETIO, avec mesure de consommation |
| Autre | Tout appareil commandé par le réseau, à décrire une fois |

# Comment elle s'installe

- Un ordinateur allumé en permanence dans la régie (Mac, Linux ou Windows).
- Les tablettes et le Mac du régisseur s'y connectent par le réseau de l'exposition.
- Depuis le bureau, l'accès passe par le VPN du site : rien n'est ouvert sur internet.

# Où en est-on

Version 0.1.0, décembre 2026.

- **Fait et vérifié** : toutes les fonctions décrites ici, contrôlées par 58 tests automatiques, dont une simulation de 150 jours de fonctionnement.
- **Reste à faire** : les essais sur le matériel réel. À ce jour, tout a été vérifié face à des appareils simulés et à la documentation des fabricants, pas encore sur site.
- **Limite connue** : les horaires de secours des multiprises NETIO se saisissent une fois dans la multiprise elle-même ; Cadence les active et les désactive.

# Les autres documents

- **Guide complet** : l'utilisation pas à pas, pour chaque profil.
- **Cahier des charges** : la liste des exigences et leur état.
- **Dossier d'architecture technique** : réseau, sécurité, installation.
