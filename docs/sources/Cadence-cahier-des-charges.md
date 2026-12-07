---
title: "Cadence — Cahier des charges"
subtitle: "Régie audiovisuelle d'exposition"
author: "Prestacom Audiovisuel"
date: "7 décembre 2026 — version 0.1.0"
lang: fr
---

# 1. Objet du document

Ce cahier des charges décrit ce que l'application **Cadence** doit faire : le besoin, les utilisateurs, les fonctions attendues, les contraintes et les critères de recette. Il sert de référence entre Prestacom Audiovisuel, qui conçoit et détient l'application, et les sites qui l'exploitent.

Cadence est un logiciel propriétaire de Prestacom Audiovisuel.

# 2. Contexte et besoin

Une exposition ou un musée met en œuvre du matériel audiovisuel réparti dans plusieurs salles : vidéoprojecteurs, écrans, ordinateurs, lecteurs audio et vidéo, amplificateurs, multiprises commandées. Ce matériel doit :

- s'allumer avant l'ouverture au public et s'éteindre après la fermeture, chaque jour, sans intervention ;
- fonctionner pendant toute la durée d'une exposition (environ cinq mois), 24 h/24, sans connexion à internet et sans technicien sur place ;
- pouvoir être commandé simplement par le personnel d'accueil, qui n'est pas technicien ;
- signaler ses pannes et, autant que possible, se relancer seul ;
- être réutilisable d'une exposition à l'autre, avec un matériel qui change.

# 3. Périmètre

## 3.1 Dans le périmètre

- Pilotage du matériel audiovisuel par le réseau local.
- Planification selon le calendrier du musée.
- Interface de commande sur tablette et sur Mac.
- Supervision des appareils et des applications des postes.
- Suivi de la consommation électrique et rapports.
- Journal des actions.

## 3.2 Hors périmètre

- La diffusion des contenus eux-mêmes (les vidéos et les sons restent dans les lecteurs et les PC).
- Le pilotage de l'éclairage, du chauffage ou de la sûreté du bâtiment.
- La fourniture du réseau, du VPN et du matériel.
- Toute fonction nécessitant un service en ligne.

# 4. Utilisateurs

| Profil | Qui | Ce qu'il fait |
|------------------------------|----------------------------------------|------------------------------|
| Agent | Personnel d'accueil | Ouvre et ferme l'exposition, règle le niveau sonore, met les vidéos en pause, consulte le calendrier. |
| Régisseur | Responsable de l'exposition | Tout ce que fait l'agent, plus : commande de chaque appareil, calendrier et exceptions, consommation. |
| Technicien | Installateur, administrateur | Tout, plus : journal, déclaration des appareils, scènes, comptes, alertes, secours, réglages. |

Exigence générale : **toute personne doit pouvoir utiliser l'interface et comprendre chaque élément affiché, sans formation.**

# 5. Exigences fonctionnelles

Chaque exigence porte un identifiant. La colonne « État » indique la situation à la version 0.1.0 : **Fait** (réalisé et vérifié par les tests automatiques ou à l'écran), **À valider sur site** (réalisé, mais jamais essayé sur le matériel réel), **Partiel**, **Non fait**.

## 5.1 Pilotage du matériel

| Id | Exigence | État |
|---------|-------------------------------------------------------------|------------------------------|
| F-01 | Allumer et éteindre les vidéoprojecteurs (protocole PJLink). | À valider sur site |
| F-02 | Allumer, éteindre et régler les écrans Samsung (MDC) et LG. | À valider sur site |
| F-03 | Réveiller, arrêter et redémarrer les ordinateurs Windows, Linux et Mac. | À valider sur site |
| F-04 | Commander les lecteurs audio et vidéo (Waves System, BrightSign) : lecture, pause, volume, dossier. | À valider sur site |
| F-05 | Commander les multiprises NETIO prise par prise et lire leur comptage. | À valider sur site |
| F-06 | Commander les amplificateurs et processeurs audio (Biamp Tesira, Q-SYS, Denon / Marantz). | À valider sur site |
| F-07 | Commander tout autre appareil par commandes TCP, UDP ou HTTP décrites par le technicien. | Fait |
| F-08 | Proposer une bibliothèque de modèles pré-remplis, avec leur niveau de fiabilité. | Fait |
| F-09 | Autres marques d'amplis (Audac, Yamaha, Extron, Ecler, Crown, Powersoft). | Non fait |

## 5.2 Scènes, zones et séquences

| Id | Exigence | État |
|---------|-------------------------------------------------------------|------------------------------|
| F-10 | Regrouper les appareils par zone (salle). | Fait |
| F-11 | Définir des scènes : suite d'étapes ordonnées, avec attente entre les étapes et écart entre appareils. | Fait |
| F-12 | Fournir les scènes Ouvrir, Fermer et Maintenance, et permettre d'en créer d'autres. | Fait |
| F-13 | Agir sur un appareil, une zone, un type d'appareil ou toute l'exposition. | Fait |
| F-14 | Bouton « Ouvrir » unique sur l'accueil. | Fait |
| F-15 | Créer et modifier une scène par menus, sans rien écrire en code. | Fait |

## 5.3 Calendrier et automatismes

| Id | Exigence | État |
|---------|-------------------------------------------------------------|------------------------------|
| F-20 | Horaires par jour de la semaine, fermeture hebdomadaire, nocturnes (au-delà de minuit). | Fait |
| F-21 | Exceptions datées : fermeture, horaires spéciaux. | Fait |
| F-22 | Allumage automatique avant l'ouverture, extinction automatique après la fermeture (marges réglables). | Fait |
| F-23 | Reprise après coupure : ouverture rejouée en pleine journée, ouverture manquée rattrapée, journée manquée ignorée. | Fait |
| F-24 | Extinction de sécurité en fin de soirée. | Fait |
| F-25 | Mode maintenance : le planning est suspendu jusqu'à reprise. | Fait |

## 5.4 Son et vidéo

| Id | Exigence | État |
|---------|-------------------------------------------------------------|------------------------------|
| F-30 | Niveaux sonores préréglés (Muet, Bas, Normal, Fort), modifiables, avec valeurs propres à un appareil. | Fait |
| F-31 | Pause et reprise de toutes les vidéos. | À valider sur site |

## 5.5 Supervision et relance

| Id | Exigence | État |
|---------|-------------------------------------------------------------|------------------------------|
| F-40 | Lancer au démarrage d'un poste les applications choisies, dans l'ordre voulu. | À valider sur site |
| F-41 | Détecter un problème : processus absent, port fermé, page web muette, commande en échec, « ping » non reçu. | Fait |
| F-42 | Relancer l'application en défaut (3 fois par heure au plus). | À valider sur site |
| F-43 | Si la relance ne suffit pas, redémarrer l'appareil seul : commande, puis alimentation, puis prise NETIO (3 fois par jour au plus). | À valider sur site |
| F-44 | Redémarrer un appareil à la demande, individuellement. | Fait |
| F-45 | Renvoyer la commande à un appareil qui ne suit pas l'ordre donné (8 essais par heure). | Fait |
| F-46 | Alerter par e-mail quand un problème dure, puis prévenir du retour à la normale. | À valider sur site |

## 5.6 Fonctionnement autonome

| Id | Exigence | État |
|---------|-------------------------------------------------------------|------------------------------|
| F-50 | Fonctionner 24 h/24 pendant cinq mois sans internet. | Fait en simulation (150 jours) |
| F-51 | Redémarrer automatiquement après une coupure de courant (service système). | À valider sur site |
| F-52 | Calendrier de secours dans les multiprises NETIO, armé et désarmé depuis Cadence. | Partiel : les horaires se saisissent dans la multiprise |
| F-53 | Ne rien perdre lors d'une coupure (base de données durable). | Fait |

## 5.7 Accès et sécurité

| Id | Exigence | État |
|---------|-------------------------------------------------------------|------------------------------|
| F-60 | Connexion par code à 6 chiffres, sur un clavier dont les chiffres changent de place. | Fait |
| F-61 | Le code identifie la personne et détermine son profil. | Fait |
| F-62 | La première personne qui choisit un code devient administrateur ; elle crée les autres comptes. | Fait |
| F-63 | Blocage progressif après cinq codes faux ; codes trop simples refusés. | Fait |
| F-64 | Accès à distance chiffré (HTTPS), limité aux adresses autorisées, par le VPN du site. | À valider sur site |
| F-65 | Journal nominatif de chaque action, infalsifiable après coup, exportable. | Fait |

## 5.8 Consommation et rapports

| Id | Exigence | État |
|---------|-------------------------------------------------------------|------------------------------|
| F-70 | Consommation par appareil : mesurée par les multiprises à comptage, sinon estimée. | Fait (mesure réelle à valider) |
| F-71 | Rapport mensuel en CSV et en PDF, enregistré automatiquement. | Fait |

## 5.9 Interface et réutilisation

| Id | Exigence | État |
|---------|-------------------------------------------------------------|------------------------------|
| F-80 | Interface sur tablette (navigateur) et application Mac. | Fait |
| F-81 | Interface simple, colorée, où chaque bouton est libellé. | Fait |
| F-82 | Onglet « Aide » : guide pas à pas adapté au profil. | Fait |
| F-83 | Marquer un appareil « présent » ou « absent » sans le supprimer. | Fait |
| F-84 | Exporter et réimporter la configuration complète pour une autre exposition. | Fait |
| F-85 | Fonctionner avec très peu de matériel, ou aucun. | Fait |
| F-86 | Écran « À propos » : Prestacom Audiovisuel, logiciel propriétaire. | Fait |

# 6. Exigences non fonctionnelles

| Id | Exigence |
|------------------------------|----------------------------------------------------------------------|
| N-01 | **Disponibilité** : le service se relance seul s'il s'arrête ; la machine ne se met pas en veille. |
| N-02 | **Autonomie** : aucune connexion sortante vers internet, ni licence en ligne, ni mise à jour automatique. |
| N-03 | **Pérennité** : aucune bibliothèque externe ; seul Node.js 22 est requis. |
| N-04 | **Sécurité** : codes hachés, sessions limitées dans le temps, protection contre les requêtes forgées, mot de passe de messagerie jamais renvoyé ni exporté. |
| N-05 | **Simplicité** : aucune saisie de code informatique dans l'usage courant ; les réglages experts sont repliés. |
| N-06 | **Portabilité** : serveur sur macOS, Linux ou Windows ; interface dans tout navigateur récent. |
| N-07 | **Traçabilité** : toute action est journalisée avec son auteur, sa date et son adresse d'origine. |
| N-08 | **Langue** : interface en français. |

# 7. Contraintes

- Le matériel piloté et le poste Cadence sont sur le **même réseau local**.
- La machine doit garder l'heure juste sans internet (source de temps locale à prévoir).
- Les multiprises NETIO ne permettent pas d'écrire leurs horaires à distance : la programmation de secours se fait une fois dans leur interface.
- L'application Mac n'est pas signée (choix assumé).

# 8. Livrables

- Le serveur Cadence et son interface.
- L'application Mac (`Cadence.app`, image disque).
- Les scripts d'installation en service pour macOS, Linux et Windows.
- La documentation : présentation, guide complet, dossier d'architecture technique, protocoles, supervision.

# 9. Recette

## 9.1 Vérifié à ce jour

- 58 tests automatiques : calendrier, reprise après coupure, protocoles (face à des appareils simulés), droits, journal, rapports, supervision, simulation d'endurance sur 150 jours.
- Vérifications à l'écran : connexion par code, accueil, appareils, scènes, aide, secours, alertes, à propos.

## 9.2 Reste à faire sur site

Rien n'a encore été essayé sur du matériel réel. La recette sur site doit couvrir :

1. Chaque modèle d'appareil : allumage, extinction, volume, entrée, état lu.
2. Les scènes Ouvrir et Fermer complètes, chronométrées.
3. La coupure de courant du poste Cadence, puis sa reprise.
4. Le lancement et la relance des applications sur un PC de l'exposition.
5. L'envoi d'un e-mail d'alerte par la messagerie du site.
6. L'accès à distance par le VPN.
7. L'installation en service sous Windows et sous Linux (scripts jamais exécutés).
8. La mesure réelle de consommation par les multiprises.

# 10. Évolutions envisagées

- Modèles d'amplis supplémentaires dès que leurs commandes sont vérifiées.
- Programmation à distance du calendrier de secours si le fabricant l'ouvre.
