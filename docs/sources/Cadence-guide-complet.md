---
title: "Cadence — Guide complet"
subtitle: "Utilisation pas à pas, pour chaque profil"
author: "Prestacom Audiovisuel"
date: "7 décembre 2026 — version 0.1.0"
lang: fr
---

# Avant de commencer

Cadence est la régie de l'exposition : elle allume, éteint et surveille le matériel audiovisuel. Ce guide explique comment s'en servir, du geste le plus simple au réglage le plus technique.

Il est organisé par profil. Lisez la partie qui vous concerne :

| Vous êtes | Lisez |
|------------------------------|----------------------------------------------------------------------|
| Agent d'accueil | Parties 1 et 2 |
| Régisseur | Parties 1 à 3 |
| Technicien | Tout le guide |

Le même guide, en plus court, se trouve dans l'application : onglet **Aide**.

Cadence est un logiciel propriétaire de Prestacom Audiovisuel.

# Partie 1 — Se connecter

## 1.1 Ouvrir Cadence

- **Sur la tablette** : ouvrez le navigateur à l'adresse donnée par le technicien (elle ressemble à `https://192.168.1.10:8443`).
- **Sur le Mac** : ouvrez l'application Cadence.

À la première connexion d'une tablette, le navigateur peut afficher un avertissement de sécurité : c'est normal, le certificat est propre à l'installation. Acceptez-le une fois.

## 1.2 Saisir son code

1. Un clavier de dix chiffres apparaît.
2. Touchez les six chiffres de votre code.
3. **Les chiffres changent de place après chaque touche.** C'est voulu : quelqu'un qui regarde vos doigts ne peut pas deviner votre code.
4. Au sixième chiffre, vous êtes connecté. Votre nom et votre profil s'affichent en haut.

Vous n'avez pas d'identifiant à saisir : le code suffit.

![Le clavier de connexion : deux chiffres saisis, les chiffres ont changé de place.](captures/01-connexion.jpg){width=16cm}


## 1.3 En cas d'erreur

- Code faux : recommencez.
- Après cinq codes faux, la connexion est bloquée quelques minutes (5, puis 10, 20… jusqu'à 60). Attendez, ou demandez un nouveau code au technicien.
- Code oublié : le technicien vous en donne un autre. L'ancien ne peut pas être retrouvé.

## 1.4 Se déconnecter

Bouton **Déconnexion**, en haut à droite. La session se ferme aussi d'elle-même après 12 heures.

# Partie 2 — Pour tout le monde (agent)

## 2.1 L'écran d'accueil

De haut en bas :

- **Le bandeau** : il indique « Ouvert au public » ou « Fermé », et la prochaine ouverture ou fermeture.
- **Les grands boutons** : Ouvrir, Fermer, Maintenance (ce dernier pour le technicien).
- **Son et vidéos** : le volume et la pause.
- **Les salles** : une carte par salle, avec ses appareils et leur état.

![L'accueil : bandeau, grands boutons, son et vidéos, salles. Ici, les appareils ont été allumés à la main un jour de fermeture.](captures/02-accueil.jpg){width=16cm}


## 2.2 Ouvrir l'exposition

En temps normal, **vous n'avez rien à faire** : tout s'allume seul avant l'heure d'ouverture.

Pour ouvrir à la main :

1. Touchez le bouton vert **Ouvrir**.
2. Confirmez.
3. Une barre montre l'avancement. Les appareils s'allument les uns après les autres ; comptez une à deux minutes.

## 2.3 Fermer l'exposition

Même geste avec le bouton violet **Fermer**. Là aussi, la fermeture se fait seule après l'heure de fermeture.

## 2.4 Régler le son

Dans « Son et vidéos », choisissez **Muet**, **Bas**, **Normal** ou **Fort**. Le réglage s'applique à toute l'exposition.

## 2.5 Mettre les vidéos en pause

**Mettre en pause** arrête toutes les vidéos, par exemple pour une annonce ou une visite guidée. **Relancer** les fait repartir.

## 2.6 Comprendre les couleurs

| Pastille | Signification | Que faire |
|------------------------------|----------------------------------------|------------------------------|
| Verte « Allumé » | L'appareil fonctionne. | Rien. |
| Grise « Éteint » | Il est éteint. | Rien, c'est normal hors horaires. |
| Orange, clignotante | Il démarre ou refroidit. | Patienter une à deux minutes. |
| Rouge « injoignable » | Il ne répond plus. | Prévenir le régisseur ou le technicien. |

Un bandeau rouge en haut de l'accueil signale un problème en cours.

## 2.7 Voir les horaires

L'onglet **Calendrier** montre les trois prochaines semaines : jours ouverts, horaires, fermetures.

![Le calendrier des trois prochaines semaines.](captures/04-calendrier.jpg){width=16cm}


## 2.8 L'onglet Aide

Il rappelle chaque geste, étape par étape. Les boutons « Y aller » vous amènent au bon écran.

![L'onglet Aide.](captures/07-aide.jpg){width=16cm}


# Partie 3 — Pour le régisseur

## 3.1 Commander un seul appareil

Onglet **Appareils**. Chaque ligne est un appareil, avec son état et ses boutons :

- **Allumer**, **Éteindre** ;
- le volume, le son coupé, la pause : seulement sur les appareils qui les ont (une multiprise n'a que Allumer et Éteindre) ;
- **⟲ Redémarrer** : relance cet appareil seulement, sans toucher aux autres. Utile quand un écran ou un PC est bloqué.

![L'onglet Appareils : une ligne par appareil.](captures/03-appareils.jpg){width=16cm}


## 3.2 Commander une salle entière

Sur l'Accueil, dans la carte de la salle : **Tout allumer** ou **Tout éteindre**.

## 3.3 Modifier les horaires

Onglet **Calendrier**.

Pour un jour particulier (jour férié, soirée, fermeture exceptionnelle), ajoutez une **exception datée** : choisissez la date, indiquez « Fermé » ou des horaires particuliers, donnez-lui un nom, puis **Ajouter l'exception**.

La semaine type (les horaires habituels de chaque jour) est réglée par le technicien, voir 4.9.

Les appareils s'allument un peu avant l'ouverture et s'éteignent un peu après la fermeture ; ces marges sont réglées par le technicien.

## 3.4 Suivre la consommation

Onglet **Consommation**.

1. Choisissez le mois.
2. Le tableau donne, par appareil : les kilowattheures, les heures allumées, et la source (mesurée par une multiprise, ou estimée).
3. Les boutons **CSV** et **PDF** téléchargent le rapport.

Un rapport est aussi enregistré automatiquement à la fin de chaque mois.

## 3.5 Quand un problème est signalé

1. Lisez le bandeau rouge : il nomme l'appareil.
2. Onglet Appareils : essayez **⟲ Redémarrer** sur cet appareil.
3. S'il reste rouge, vérifiez sur place qu'il est branché et sous tension.
4. Prévenez le technicien.

Cadence essaie d'abord de régler le problème seule : elle renvoie la commande, relance l'application, puis redémarre l'appareil.

# Partie 4 — Pour le technicien

## 4.1 Première mise en service

1. Installez Cadence sur le poste de la régie (voir 4.12).
2. Ouvrez l'adresse du poste dans un navigateur.
3. **La première personne qui se présente choisit son nom et son code à 6 chiffres : elle devient l'administrateur.** Faites-le vous-même, avant de communiquer l'adresse.
4. Confirmez le code une seconde fois.

Les codes trop simples (six chiffres identiques, suites) sont refusés.

## 4.2 Ajouter un appareil

Réglages → **Appareils** → « Ajouter un appareil ».

1. **Quel appareil ?** Touchez la tuile qui correspond : Vidéoprojecteur, Écran Samsung, Écran LG, Ordinateur, Waves EVP380, BrightSign, Biamp Tesira, Q-SYS, Denon / Marantz… Les réglages se remplissent tout seuls. Un encadré indique la fiabilité du modèle :
   - ✅ commandes vérifiées dans la documentation du fabricant ;
   - 🟡 commandes connues, à essayer sur votre appareil ;
   - ⚠️ à compléter avec le manuel.

![Ajouter un appareil : la tuile choisie, puis le nom, la zone et l'adresse.](captures/09-ajouter-appareil.jpg){width=16cm}

2. **Où est-il ?** Donnez un nom (« Projecteur salle 1 »), la zone (la salle) et son adresse sur le réseau (IP).
3. **Ses réglages.** Quelques champs en clair, selon l'appareil :

| Appareil | Champs |
|------------------------------|----------------------------------------------------------------------|
| Vidéoprojecteur | Mot de passe, s'il en demande un. |
| Écran Samsung ou LG | Numéro de l'écran (ID), réglé dans son menu. |
| Multiprise NETIO | Numéro de la prise, identifiant et mot de passe. |
| Ordinateur | Adresse MAC, adresse de diffusion, nom d'utilisateur, système. |
| BrightSign | Mot de passe (par défaut : le numéro de série). |
| Lecteur Waves | Numéro du lecteur (81 = n° 1). |
| Tous | Image affichée, consommation allumé et en veille, prise de mesure. |

4. **Enregistrer l'appareil.**
5. Dans la liste, touchez **Tester** : un message vert confirme que l'appareil répond.

![La liste des appareils : Présent, Tester, Modifier, Supprimer.](captures/08-reglages-appareils.jpg){width=16cm}


« Réglages avancés » contient les commandes exactes envoyées à l'appareil. N'y touchez que si un modèle doit être complété avec son manuel.

## 4.3 Appareil présent ou absent

Dans la liste, la case **Présent** indique que l'appareil est réellement installé. Décochez-la quand un appareil est retiré pour une exposition : il reste en mémoire mais Cadence l'ignore (aucune commande, aucune alerte).

## 4.4 Créer ou modifier une scène

Réglages → **Scènes**.

Une scène est une suite d'actions lancée d'un seul bouton. Chaque étape se lit comme une phrase :

| Colonne | Question |
|------------------------------|----------------------------------------------------------------------|
| Sur quoi ? | Tous les appareils, une zone, ou un appareil. « ＋ et aussi… » en ajoute un autre dans la même étape. |
| Faire quoi ? | Allumer, éteindre, régler le volume, couper ou remettre le son, pause, lecture, changer d'entrée, commande spéciale. |
| Puis attendre (s) | Le temps à laisser avant l'étape suivante. |
| Écart entre appareils (s) | Pour ne pas tout allumer à la même seconde. |

Les flèches changent l'ordre ; la croix supprime l'étape. « Ajouter une attente » insère une pause seule.

![La scène « Ouvrir » : chaque étape se lit de gauche à droite.](captures/10-scene.jpg){width=16cm}


Exemple d'ouverture : allumer la multiprise, attendre 10 secondes ; allumer le PC, attendre 20 secondes ; allumer les projecteurs avec 5 secondes d'écart.

En haut du formulaire : le nom du bouton, son image, à quoi sert la scène (ouverture, fermeture, maintenance, autre) et qui peut la lancer.

## 4.5 Donner un code à quelqu'un

Réglages → **Comptes** → « Ajouter une personne ».

1. Saisissez son nom.
2. Choisissez son profil : Agent, Régisseur ou Technicien.
3. Laissez le code vide pour qu'il soit tiré au hasard, ou saisissez-en un.
4. Touchez **Créer**. Le code s'affiche **une seule fois**, en grand. Communiquez-le à la personne.

![Réglages → Comptes.](captures/11-comptes.jpg){width=16cm}


Dans la liste, vous pouvez changer un profil, désactiver un compte, ou donner un **nouveau code**.

## 4.6 Lancer et surveiller les applications d'un poste

Pour chaque ordinateur, Cadence peut lancer des applications au démarrage, dans l'ordre choisi, vérifier qu'elles tournent, et les relancer.

Cinq façons de vérifier : le processus existe, un port répond, une page web répond, une commande réussit, ou l'application envoie un « ping ».

**Le « ping »** : Réglages → Appareils affiche, en bas, une adresse secrète par application. L'application (ou un petit script) l'appelle toutes les 10 à 30 secondes. Tant qu'elle appelle, elle est considérée comme vivante.

Si une application ne répond plus : Cadence la relance (3 fois par heure au plus), puis redémarre l'appareil (3 fois par jour au plus), puis alerte.

Le réglage détaillé est décrit dans `SUPERVISION.md`.

## 4.7 Alertes par e-mail

Réglages → **Alertes**.

1. Cochez « Envoyer les alertes par e-mail ».
2. Saisissez les destinataires et l'adresse d'expédition.
3. Renseignez le serveur de messagerie du site : adresse, port, chiffrement (aucun, STARTTLS ou TLS), identifiant et mot de passe si demandés.
4. Réglez le délai avant le premier e-mail (5 minutes par défaut) et le rappel.
5. **Enregistrer et envoyer un essai.**

Un e-mail part quand un problème dure, puis un autre au retour à la normale. Sans internet, il faut un serveur de messagerie joignable sur le réseau du site.

![Réglages → Alertes.](captures/13-alertes.jpg){width=16cm}


## 4.8 Calendrier de secours des multiprises

Réglages → **Secours**.

Si le poste Cadence tombe en panne, chaque multiprise NETIO peut allumer et éteindre ses prises seule, grâce à son planning interne.

1. L'écran affiche les **horaires à saisir** dans chaque multiprise, calculés d'après la semaine type.
2. « Ouvrir sa page web » ouvre l'interface de la multiprise : saisissez-y ces horaires, une fois.
3. De retour dans Cadence : **armez** le secours, pour toutes les multiprises ou une seule.

Cadence ne peut pas écrire les horaires dans la multiprise à distance ; elle peut seulement les activer et les désactiver. Les exceptions datées n'y figurent pas.

![Réglages → Secours : les horaires à recopier dans chaque multiprise.](captures/12-secours.jpg){width=16cm}


## 4.9 Semaine type et réglages généraux

**La semaine type** se règle dans l'onglet Calendrier, en bas : pour chaque jour, cochez s'il est ouvert, puis saisissez l'heure d'ouverture et de fermeture. Pour fermer après minuit, saisissez 24:30 ou 26:00 (2 h le lendemain). Terminez par **Enregistrer**.

![La semaine type, en bas de l'onglet Calendrier.](captures/05-semaine-type.jpg){width=16cm}

**Les réglages généraux** : Réglages → **Général**.

![Réglages → Général.](captures/14-general.jpg){width=16cm}


| Réglage | Rôle |
|------------------------------|----------------------------------------------------------------------|
| Nom de l'exposition | Affiché en haut et dans les rapports. |
| Allumer combien de minutes avant l'ouverture ? | 30 par défaut. |
| Éteindre combien de minutes après la fermeture ? | 10 par défaut. |
| Scène lancée à l'ouverture, à la fermeture | À choisir dans un menu parmi vos scènes. |
| Tout éteindre d'office à | Sécurité si on a oublié de fermer (23 h 45). |
| Rester connecté combien d'heures ? | 12 heures. |
| Garder le journal combien de mois ? | 12 mois ; au-delà, archivage en CSV. |
| Réseaux autorisés à se connecter | Pour limiter l'accès au VPN et aux tablettes. |
| Niveaux sonores | Un curseur par niveau (Muet, Bas, Normal, Fort) ; on peut en ajouter ou en supprimer. |
| Allumer et éteindre automatiquement | Décochez pour tout faire à la main. |

## 4.10 Sauvegarder et changer d'exposition

Réglages → Général → **Configuration**.

- **Exporter** : un fichier contenant appareils, scènes, calendrier et réglages. Les comptes, le journal et le mot de passe de messagerie n'y sont pas.
- **Importer (fusionner)** : ajoute le contenu du fichier à l'existant.
- **Importer (remplacer)** : remplace tous les appareils et scènes.

Exportez après chaque changement important.

## 4.11 Le journal

Onglet **Journal** : chaque action, avec la date, la personne, l'adresse et le résultat. Un champ de recherche filtre la liste. **Exporter CSV** télécharge le journal ; **Vérifier l'intégrité** contrôle qu'aucune ligne n'a été modifiée.

![L'onglet Journal.](captures/06-journal.jpg){width=16cm}


## 4.12 Installer Cadence

Sur le poste de la régie, avec Node.js 22 installé :

| Système | Commande |
|------------------------------|----------------------------------------------------------------------|
| Mac | `sudo ./deploy/macos/install.sh` |
| Linux | `sudo ./deploy/linux/install.sh` |
| Windows | `.\deploy\windows\install.ps1` (PowerShell administrateur) |

Cadence démarre alors avec la machine et se relance seule. L'application Mac se construit avec `./build_app.sh` ; à sa première ouverture, macOS demande une confirmation car elle n'est pas signée.

Pour essayer sans matériel : `npm run demo` lance des appareils simulés.

## 4.13 Mode maintenance

Lancez la scène **Maintenance** : le planning automatique se met en pause, rien ne s'allumera ni ne s'éteindra seul. Quand vous avez fini, touchez **Reprendre le planning** dans le bandeau de l'Accueil.

# Partie 5 — Questions fréquentes

**Rien ne s'est allumé ce matin.**
Vérifiez le Calendrier : le jour est-il ouvert ? Vérifiez sur l'Accueil qu'aucun bandeau n'indique le mode maintenance. Sinon, touchez **Ouvrir**.

**Un projecteur reste orange.**
Il chauffe ou refroidit. Un projecteur qui vient de s'éteindre refuse de se rallumer pendant une à deux minutes.

**Un appareil est rouge.**
Il ne répond pas sur le réseau : vérifiez son alimentation et son câble, puis **⟲ Redémarrer**.

**Il y a eu une coupure de courant.**
Cadence redémarre seule. En pleine journée, elle rejoue l'ouverture.

**Je n'arrive plus à me connecter.**
Après cinq codes faux, attendez quelques minutes. Sinon, demandez un nouveau code.

**L'administrateur a perdu son code.**
Sur le poste Cadence, en ligne de commande : `node src/cli.js setcode <identifiant>`.

**La tablette affiche un avertissement de sécurité.**
Le certificat est propre à l'installation. Acceptez-le une fois.

**L'heure affichée est fausse.**
Cadence suit l'heure de la machine. Sans internet, il faut une source de temps locale : prévenez le technicien.

# Ce qu'il faut savoir

À la version 0.1.0, Cadence a été vérifiée par 58 tests automatiques et face à des appareils simulés. Elle n'a pas encore été essayée sur le matériel réel : la première installation doit commencer par tester chaque appareil avec le bouton **Tester**.
