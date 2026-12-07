---
lang: fr
title-meta: "Cadence — Cahier des charges"
author-meta: "Prestacom Audiovisuel"
---

![](sources/bandeaux/cahier-des-charges.png){width=16.5cm}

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

Chaque exigence porte un identifiant, repris lors de la recette. La priorité est **Indispensable** (l'application ne peut pas être livrée sans) ou **Souhaitée** (à réaliser si possible).

## 5.1 Pilotage du matériel

| Id | Exigence | Priorité |
|---------|-------------------------------------------------------------|------------------------------|
| F-01 | Allumer et éteindre les vidéoprojecteurs (protocole PJLink). | Indispensable |
| F-02 | Allumer, éteindre et régler les écrans Samsung (MDC) et LG. | Indispensable |
| F-03 | Réveiller, arrêter et redémarrer les ordinateurs Windows, Linux et Mac. | Indispensable |
| F-04 | Commander les lecteurs audio et vidéo (Waves System, BrightSign) : lecture, pause, volume, dossier. | Indispensable |
| F-05 | Commander les multiprises NETIO prise par prise et lire leur comptage. | Indispensable |
| F-06 | Commander les amplificateurs et processeurs audio (Biamp Tesira, Q-SYS, Denon / Marantz). | Indispensable |
| F-07 | Commander tout autre appareil par commandes TCP, UDP ou HTTP décrites par le technicien. | Indispensable |
| F-08 | Proposer une bibliothèque de modèles pré-remplis, avec leur niveau de fiabilité. | Indispensable |
| F-09 | Commander d'autres marques d'amplificateurs (Audac, Yamaha, Extron, Ecler, Crown, Powersoft). | Souhaitée |

## 5.2 Scènes, zones et séquences

| Id | Exigence | Priorité |
|---------|-------------------------------------------------------------|------------------------------|
| F-10 | Regrouper les appareils par zone (salle). | Indispensable |
| F-11 | Définir des scènes : suite d'étapes ordonnées, avec attente entre les étapes et écart entre appareils. | Indispensable |
| F-12 | Fournir les scènes Ouvrir, Fermer et Maintenance, et permettre d'en créer d'autres. | Indispensable |
| F-13 | Agir sur un appareil, une zone, un type d'appareil ou toute l'exposition. | Indispensable |
| F-14 | Bouton « Ouvrir » unique sur l'accueil. | Indispensable |
| F-15 | Créer et modifier une scène par menus, sans rien écrire en code. | Indispensable |

## 5.3 Calendrier et automatismes

| Id | Exigence | Priorité |
|---------|-------------------------------------------------------------|------------------------------|
| F-20 | Horaires par jour de la semaine, fermeture hebdomadaire, nocturnes (au-delà de minuit). | Indispensable |
| F-21 | Exceptions datées : fermeture, horaires spéciaux. | Indispensable |
| F-22 | Allumage automatique avant l'ouverture, extinction automatique après la fermeture (marges réglables). | Indispensable |
| F-23 | Reprise après coupure : ouverture rejouée en pleine journée, ouverture manquée rattrapée, journée manquée ignorée. | Indispensable |
| F-24 | Extinction de sécurité en fin de soirée. | Indispensable |
| F-25 | Mode maintenance : le planning est suspendu jusqu'à reprise. | Indispensable |

## 5.4 Son et vidéo

| Id | Exigence | Priorité |
|---------|-------------------------------------------------------------|------------------------------|
| F-30 | Niveaux sonores préréglés (Muet, Bas, Normal, Fort), modifiables, avec valeurs propres à un appareil. | Indispensable |
| F-31 | Pause et reprise de toutes les vidéos. | Indispensable |

## 5.5 Supervision et relance

| Id | Exigence | Priorité |
|---------|-------------------------------------------------------------|------------------------------|
| F-40 | Lancer au démarrage d'un poste les applications choisies, dans l'ordre voulu. | Indispensable |
| F-41 | Détecter un problème : processus absent, port fermé, page web muette, commande en échec, « ping » non reçu. | Indispensable |
| F-42 | Relancer l'application en défaut (3 fois par heure au plus). | Indispensable |
| F-43 | Si la relance ne suffit pas, redémarrer l'appareil seul : commande, puis alimentation, puis prise NETIO (3 fois par jour au plus). | Indispensable |
| F-44 | Redémarrer un appareil à la demande, individuellement. | Indispensable |
| F-45 | Renvoyer la commande à un appareil qui ne suit pas l'ordre donné (8 essais par heure). | Indispensable |
| F-46 | Alerter par e-mail quand un problème dure, puis prévenir du retour à la normale. | Indispensable |

## 5.6 Fonctionnement autonome

| Id | Exigence | Priorité |
|---------|-------------------------------------------------------------|------------------------------|
| F-50 | Fonctionner 24 h/24 pendant cinq mois sans internet. | Indispensable |
| F-51 | Redémarrer automatiquement après une coupure de courant (service système). | Indispensable |
| F-52 | Disposer d'un calendrier de secours dans les multiprises NETIO, activable et désactivable depuis Cadence, pour le cas où le poste Cadence serait hors service. | Indispensable |
| F-53 | Ne rien perdre lors d'une coupure (base de données durable). | Indispensable |

## 5.7 Accès et sécurité

| Id | Exigence | Priorité |
|---------|-------------------------------------------------------------|------------------------------|
| F-60 | Connexion par code à 6 chiffres, sur un clavier dont les chiffres changent de place. | Indispensable |
| F-61 | Le code identifie la personne et détermine son profil. | Indispensable |
| F-62 | La première personne qui choisit un code devient administrateur ; elle crée les autres comptes. | Indispensable |
| F-63 | Blocage progressif après cinq codes faux ; codes trop simples refusés. | Indispensable |
| F-64 | Accès à distance chiffré (HTTPS), limité aux adresses autorisées, par le VPN du site. | Indispensable |
| F-65 | Journal nominatif de chaque action, infalsifiable après coup, exportable. | Indispensable |

## 5.8 Consommation et rapports

| Id | Exigence | Priorité |
|---------|-------------------------------------------------------------|------------------------------|
| F-70 | Consommation par appareil : mesurée par les multiprises à comptage, sinon estimée. | Indispensable |
| F-71 | Rapport mensuel en CSV et en PDF, enregistré automatiquement. | Indispensable |

## 5.9 Interface et réutilisation

| Id | Exigence | Priorité |
|---------|-------------------------------------------------------------|------------------------------|
| F-80 | Interface sur tablette (navigateur) et application Mac. | Indispensable |
| F-81 | Interface simple, colorée, où chaque bouton est libellé. | Indispensable |
| F-82 | Onglet « Aide » : guide pas à pas adapté au profil. | Indispensable |
| F-83 | Marquer un appareil « présent » ou « absent » sans le supprimer. | Indispensable |
| F-84 | Exporter et réimporter la configuration complète pour une autre exposition. | Indispensable |
| F-85 | Fonctionner avec très peu de matériel, ou aucun. | Indispensable |
| F-86 | Écran « À propos » : Prestacom Audiovisuel, logiciel propriétaire. | Indispensable |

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

L'application est acceptée quand chaque exigence indispensable a été constatée. La recette se déroule en deux temps.

## 9.1 Recette en atelier, sans matériel

- Des tests automatiques couvrent le calendrier, la reprise après coupure, les protocoles (face à des appareils simulés), les droits, le journal, les rapports et la supervision.
- Une simulation d'endurance rejoue au moins 150 jours de fonctionnement sans erreur.
- Chaque écran est contrôlé avec les trois profils.

## 9.2 Recette sur site, avec le matériel de l'exposition

1. Chaque modèle d'appareil : allumage, extinction, volume, entrée, état lu.
2. Les scènes Ouvrir et Fermer complètes, chronométrées.
3. La coupure de courant du poste Cadence, puis sa reprise.
4. Le lancement et la relance des applications sur un PC de l'exposition.
5. L'envoi d'un e-mail d'alerte par la messagerie du site.
6. L'accès à distance par le VPN.
7. L'installation en service sur le système du poste retenu.
8. La mesure réelle de consommation par les multiprises.
9. Une personne non formée ouvre et ferme l'exposition sans aide.

# 10. Évolutions possibles

- Prise en charge de nouveaux modèles d'appareils au fil des expositions.
- Programmation à distance du calendrier de secours des multiprises, si le fabricant le permet.
