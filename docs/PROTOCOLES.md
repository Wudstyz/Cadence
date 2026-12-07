# Protocoles : ce qui est vérifié, ce qui reste à valider sur le matériel

Cadence parle à chaque famille d'appareils dans son protocole natif. Ce document dit, pour chacune, **d'où vient l'information**, **ce qui est testé** et **ce qui doit être validé sur place**. Il n'y a aucune « certification » possible sans le matériel : les pilotes sont testés contre des faux appareils qui reproduisent les échanges décrits par les constructeurs, et chaque appareil peut être essayé sur place avec le bouton **Tester** (Réglages → Appareils) ou la liste de contrôle en fin de document.

Légende : ✅ lu dans la documentation du constructeur · 🟡 cohérent avec la documentation mais non confirmé par une source officielle lue · ⚠️ à valider sur le matériel avant d'y compter.

| Famille | Protocole | Statut |
|---|---|---|
| Vidéoprojecteurs | PJLink classe 1, TCP 4352 | ✅ (essais sur faux projecteur) |
| Écrans Samsung | MDC, TCP 1515 | ✅ trame et port · 🟡 codes d'entrée |
| Écrans LG | commandes `ka` `kf` `ke` `xb` | 🟡 · ⚠️ port et activation du contrôle IP |
| Multiprises NETIO | API JSON `/netio.json` | ✅ lu dans la spécification v2.6 |
| PC Windows / Linux | Wake-on-LAN, SSH / `net rpc` | ✅ standard · ⚠️ commande d'arrêt propre à chaque PC |
| Lecteurs BrightSign | API locale DWS (HTTPS, digest) + messages UDP | ✅ DWS · ⚠️ messages UDP définis par la présentation |
| Lecteurs Waves System | trames de 3 octets : TCP 65079 (EVP380, VP320, VP330) ou RS-232 (EventPlayer) | ✅ commandes publiées par Waves System |
| Amplis | Biamp Tesira, Q-SYS (ECP), Denon / Marantz ; autres : à saisir depuis le manuel | 🟡 syntaxe documentée, à valider sur l'appareil |

## Vidéoprojecteurs : PJLink classe 1 ✅

- TCP **4352**, commandes terminées par un retour chariot (CR). Le projecteur accueille par `PJLINK 0` (sans mot de passe) ou `PJLINK 1 <nombre>` (avec) ; le premier envoi de la session est alors préfixé du condensat **MD5(nombre + mot de passe)**. `PJLINK ERRA` = mot de passe refusé.
- Commandes utilisées : `POWR` (0 veille, 1 marche, 2 refroidissement, 3 chauffe), `AVMT` (30/31 image + son, **10/11 image seule**, 20/21 son seul), `INPT`, `LAMP` (heures de lampe), `ERST` (défauts). Réponses d'erreur `ERR1` à `ERR4` ; `ERR3` pendant la chauffe ou le refroidissement : Cadence réessaie plus tard (état « voulu »).
- La spécification ne définit pas le nombre de contrôleurs simultanés : on suppose **un seul** ; Cadence sérialise donc ses échanges avec chaque projecteur.
- Cadence tente `AVMT 31/30` puis se replie sur `11/10` si le projecteur ne gère que la coupure d'image.
- Pas de volume absolu en classe 1 : le niveau sonore d'un projecteur ne se règle pas par PJLink.
- Sources : documentations Epson, Barco et Sony (modes d'emploi réseau), notes de la spécification v1.04 de la JBMIA. La spécification officielle n'a pas été téléchargée telle quelle.

## Écrans Samsung : MDC ✅

- TCP **1515**. Trame : `0xAA`, commande, identifiant d'écran, longueur, données, somme de contrôle (somme des octets après `0xAA`, modulo 256). Réponse : `0xAA 0xFF`, identifiant, longueur, `A` (acquittement) ou `N` (refus), commande, valeurs, somme.
- Commandes : `0x11` alimentation (0/1), `0x12` volume (0–100), `0x13` muet, `0x14` entrée. Requête d'état = même commande sans donnée.
- Identifiant d'écran : le plus souvent `0` ou `1` (menu de l'écran : Accueil → Réglages d'ID) ; `255` ou `254` = tous (comportement non défini avec plusieurs écrans). Réglage Cadence : `displayId`.
- 🟡 **Entrées** : saisir la valeur hexadécimale du manuel MDC du modèle (le champ `input` accepte `"21"` ou `0x21`).
- ⚠️ Le menu de l'écran doit autoriser MDC par le réseau (et non la prise RS-232) ; l'**allumage depuis la veille par le réseau** dépend du modèle et du réglage « veille réseau » : à tester (Wake-on-LAN en secours).
- Sources : documentation MDC Samsung (protocole RS-232 2007), bibliothèque `python-samsung-mdc`.

## Écrans LG 🟡 ⚠️

- Format texte : `[commande 1][commande 2] [identifiant] [donnée]` + retour chariot ; réponse `[commande 2] [identifiant] OK|NG[donnée]x`. `ka` alimentation (00/01), `kf` volume (hexadécimal 00–64), `ke` muet (**00 = son coupé**, 01 = son rétabli), `xb` entrée (valeur donnée par le manuel du modèle ; `90` pour HDMI 1 sur de nombreux modèles, à vérifier). Pendant la lecture d'un média, les commandes autres que `ka` sont parfois refusées (`NG`).
- Lu dans les manuels LG : `ka` et `ke`. `kf` et `xb` appartiennent à la même famille mais n'ont pas été retrouvés dans une source publique.
- ⚠️ Le **port TCP 9761** est documenté pour les téléviseurs LG ; sur les écrans d'affichage dynamique le contrôle IP est souvent désactivé par défaut et sa documentation est sous accord de confidentialité. **Solution robuste** : un convertisseur RS-232 ↔ réseau sur la prise série de l'écran, en renseignant son adresse et son port dans Cadence (le port est modifiable).

## Multiprises NETIO ✅

- Source : *NETIO M2M API Protocols, JSON over HTTP, version 2.6 (24 février 2026)*.
- `GET http://<adresse>/netio.json` pour lire, `POST` du même chemin pour commander. **À activer dans l'interface web** de la multiprise : « M2M API Protocols » → « JSON API », avec des identifiants de lecture et d'écriture distincts possibles (authentification « Basic » ; identifiants par défaut `netio` / `netio`). Port personnalisable.
- Commande d'une prise : `{"Outputs":[{"ID":1,"Action":1}]}` ; `Action` : 0 arrêt, 1 marche, 2 arrêt bref, 3 marche brève, 4 inversion, 5 aucun changement, **20 désarmer / 21 armer le planning interne de la prise**.
- Mesure par prise (`Load` en W, `Current` en mA, `Energy` en Wh) **uniquement sur les modèles à comptage** : PowerPDU 4C, PowerCable REST 101x et 2Kx, PowerBox 4Kx, PowerDIN 4PZ, PowerPDU 8Qx et 8Kx. Sur les autres, Cadence estime la consommation (puissance nominale × temps allumé).
- **Calendrier de secours** : le planning interne se programme dans l'interface web de la multiprise ; Cadence peut l'**armer ou le désarmer** (bouton dans Appareils). Aucune programmation à distance des horaires n'est documentée : à saisir une fois sur place, aux mêmes horaires que le musée.

## PC Windows / Linux ✅ ⚠️

- Réveil : paquet magique Wake-on-LAN (6 × `FF` puis 16 × l'adresse MAC) en diffusion UDP, 3 envois. Nécessite : réveil réseau activé dans le BIOS et la carte réseau, PC relié en Ethernet.
- Arrêt et relance d'application : commandes **configurées par appareil** (tableau d'arguments, jamais de shell), par exemple SSH (`ssh musee@{host} sudo shutdown -h now`, ou `shutdown /s /t 0` sous Windows avec le serveur OpenSSH) ou `net rpc shutdown`. ⚠️ Clé SSH sans mot de passe à déposer sur chaque PC.
- État : sondage TCP d'un port ouvert du PC (22, 3389, 445…).

## Lecteurs BrightSign ✅ ⚠️

- **Supervision et redémarrage** : API locale « DWS », `https://<lecteur>/api/v1/…`, authentification **digest**, identifiant `admin`, mot de passe par défaut = numéro de série. Certificat auto-signé (accepté par Cadence pour ce seul lecteur). `GET /api/v1/health` (supervision), `GET /api/v1/info`, `PUT /api/v1/control/reboot` (redémarrage).
- ⚠️ L'accès local au DWS est **désactivé par défaut** depuis BrightSignOS 9.0.218 / 9.1.75 : à activer sur le lecteur.
- Le DWS **ne propose ni mise hors tension, ni pause / reprise**. Pour la pause / reprise, la présentation du lecteur doit réagir à des messages UDP ou TCP : les chaînes sont celles que vous y avez définies (BrightAuthor:connected) ; saisissez-les dans `commands`. Pour couper un lecteur, l'alimenter par une prise NETIO.
- Source : documentation développeur BrightSign (Local DWS APIs).

## Lecteurs Waves System ✅

- **EVP380, VP320, VP330 (vidéo)** : serveur TCP sur le port **65079** (44830 est réservé à la synchronisation entre lecteurs). Trame de 3 octets : `80h + n° du lecteur` (81 = lecteur 1, 80 = tous), commande, paramètre. Le lecteur **ne répond pas sur TCP** (réception seule ; les réponses n'existent que sur RS-232).
  - Dossier 0-999 : `81 b1 rr` (b = banque de 128, rr = reste) — ex. `81 41 7C` = dossier 636.
  - Transport `81 02 pp` : 01 lecture, 02 stop, 03 / 04 fichier suivant / précédent, 06 / 07 dossier suivant / précédent, **0C veille, 0D réveil, 0E pause, 0F reprise**, 13 / 14 écran HDMI-CEC éteint / allumé, 16 / 17 projecteur PJLink allumé / éteint.
  - EVP380 seulement : **11 muet, 12 rétablir le son** (10 = bascule). Pas de muet sur VP320 / VP330.
  - Volume `81 03 vv`, vv de 00 à 64h (0 à 100).
  - Sources : assistance Waves System, « Advanced RS-232 and TCP/IP control for VP320/VP330 players » et « EVP380 player control commands » ; manuels EVP380 et VP330 (port 65079).
- **EventPlayer mkII / MicroPlayer (audio)** : même principe sur RS-232 (19200 bauds), via un convertisseur série ↔ Ethernet ; volume de 0 à 64 ; ni pause, ni muet, ni veille (manuel ID-AL, chapitre 9).

## Amplis 🟡

- **Biamp Tesira** (TTP, TCP 23) : `Instance set level voie dB`, `Instance set mute voie true|false`.
- **Q-SYS** (ECP, TCP 1702, ligne terminée par LF) : `csv "NomDuContrôle" valeur` sur des *Named Controls* créés dans Q-SYS Designer. Source : aide Q-SYS, « ECP Commands ».
- **Denon / Marantz** (TCP 23, CR) : `PWON`, `PWSTANDBY`, `MVnn`, `MUON`, `MUOFF`, `SIxxx`. L'échelle de volume dépend du modèle (00-98 ou 00-60). Source : protocoles Denon AVR.
- Non intégrés faute de syntaxe vérifiée : Audac (trame `#|X001|web|…`, port 5001 ou 8711 selon le modèle), Yamaha, Extron, Ecler, Crown, Powersoft. À saisir avec le modèle vierge et le manuel.

## Alertes, journal, secours

- **Alertes par e-mail** : SMTP sans dépendance (port 25 sans chiffrement, 587 STARTTLS, 465 TLS, identifiants facultatifs). Sans internet, il faut un serveur de messagerie sur le réseau du musée.
- **Journal** : les mois plus vieux que le délai choisi (12 par défaut) sont archivés dans `journal/journal-AAAA-MM.csv` avec leur maillon ; la chaîne reste vérifiable grâce à une ancre.
- **Secours NETIO** : la spécification JSON v2.6 ne permet que d'**armer (Action 21) ou désarmer (Action 20)** le planning d'une prise, pas d'en envoyer les horaires. L'écran Réglages → Secours affiche donc les horaires à saisir dans la page web de la multiprise et arme / désarme toutes les prises.

## Liste de contrôle sur place (par appareil)

1. **Tester** (Réglages → Appareils) : la réponse arrive en moins de quelques secondes et l'état affiché est le bon.
2. Allumer puis éteindre depuis l'onglet Appareils ; vérifier l'appareil physiquement et le journal.
3. Projecteurs : la scène de fermeture doit **attendre la fin du refroidissement** (durée donnée par le manuel du projecteur) avant de couper la prise qui l'alimente ; Cadence applique le délai que vous y inscrivez, il ne le devine pas.
4. Débrancher l'appareil : une alerte « injoignable » doit apparaître sur l'accueil ; le rebrancher : elle disparaît et le journal note le retour.
5. Couper puis rétablir le courant de la machine Cadence en pleine journée : l'ouverture est rejouée, sans intervention.
6. Couper la connexion internet : rien ne doit changer (Cadence n'en utilise aucune).
7. Multiprise : armer le planning de secours, arrêter Cadence, vérifier que les prises suivent bien l'horaire.

## Modèles prêts à l'emploi (Administration → Appareils → « Modèle »)

Chaque modèle pré-remplit le type, le port et les commandes ; trois niveaux de confiance :
✅ documenté (trames reprises d'un manuel constructeur) · 🟡 syntaxe connue, à valider sur l'appareil · ⚠️ à compléter avec le manuel.

| Modèle | Statut | Source / remarque |
|---|---|---|
| Projecteurs PJLink (Epson, Panasonic, NEC, Sony, Optoma, Barco, Christie, BenQ…) | ✅ | Norme PJLink classe 1/2 |
| Samsung MDC | ✅ | Protocole MDC, port 1515 |
| LG professionnel (UH, UL, US, SM, SH, SE, LS, WS…) | 🟡 | Commandes `ka kf ke xb` + `kd` (image coupée) et `km` (verrouillage) ; Set ID 0-99 ; port TCP 9761 non confirmé par une source publique, à valider |
| Waves System EventPlayer mkII / MicroPlayer | ✅ | Manuel ID-AL « Protocole de la liaison série RS232 » : trame 3 octets `81 02 01` (lecture), `81 02 02` (stop), `81 03 vv` (volume 0-64), `81 b1 rr` (dossier 0-999). Via convertisseur RS-232 ↔ Ethernet. Pas de pause ni de mute dédiés |
| Waves System EVP380 / VP330 / VP320 | ⚠️ | Serveur TCP/IP, API REST et PJLink annoncés, mais syntaxe non publiée : demander le manuel de programmation à Waves System |
| BrightSign | 🟡 | DWS (digest) pour le redémarrage ; messages UDP définis dans la présentation |
| Biamp Tesira (TTP) | 🟡 | `Level1 set level 1 -20` / `set mute 1 true` ; à confirmer sur le projet Tesira (nom d'instance, voie) |
| Modèle vierge | ⚠️ | Texte ou hexadécimal, jetons `{value}` `{hex}` `{host}` + variables `vars` |

Non couverts (à ajouter sur demande, avec le modèle exact et son manuel) : Q-SYS, Extron, Yamaha, QSC, Crestron, lecteurs Waves System récents.
