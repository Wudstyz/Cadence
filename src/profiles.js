/**
 * Bibliothèque de modèles : pré-remplit le type, le port et les commandes d'un appareil.
 * status : 'documente' = trames reprises d'un manuel constructeur ; 'a-valider' = syntaxe connue mais à confirmer sur
 * l'appareil réel ; 'a-completer' = le constructeur ne publie pas (ou nous n'avons pas trouvé) la syntaxe : à remplir.
 */
export const PROFILES = [
  { id: 'pjlink', brand: 'Projecteurs (Epson, Panasonic, NEC, Sony, Optoma, Barco, Christie, BenQ, Hitachi…)', label: 'Vidéoprojecteur PJLink classe 1/2', type: 'pjlink', status: 'documente',
    note: 'Norme PJLink (JBMIA) : un seul pilote pour presque toutes les marques. Activer « PJLink » et régler le mot de passe dans le menu réseau du projecteur.',
    options: { password: '', watts: 300, standbyWatts: 0.5 } },
  { id: 'samsung-mdc', brand: 'Samsung', label: 'Écran Samsung professionnel (MDC)', type: 'samsung', status: 'documente',
    note: 'Gamme QMx / QBx / QHx / OHx. « MDC » doit être activé (menu Réseau → Contrôle MDC). displayId 0 = écran seul ; 254 = tous.',
    options: { displayId: 0, watts: 150, standbyWatts: 0.5 } },
  { id: 'lg-signage', brand: 'LG', label: 'Écran LG professionnel (séries UH, UL, US, SM, SH, SE, LS, WS…)', type: 'lg', status: 'a-valider',
    note: 'Même jeu de commandes « série » (ka, kf, ke, xb, kd, km) sur toute la gamme. Régler le Set ID de l\'écran (0 = tous, sinon 1-99) ; sur TCP le port par défaut est 9761. Certains modèles exigent que « Contrôle réseau » soit activé.',
    options: { setId: 0, watts: 150, standbyWatts: 0.5 } },
  { id: 'waves-eventplayer-mk2', brand: 'Waves System', label: 'EventPlayer mkII / MicroPlayer (lecteur audio) via convertisseur série ↔ IP', type: 'generic', status: 'documente', port: 4001,
    note: 'Manuel ID-AL « Protocole de la liaison série RS232 » : trame de 3 octets (statut 80h+n° lecteur, commande, donnée), 19200 bauds 8N1. Le lecteur n\'a pas de commande d\'extinction : on l\'alimente par une prise NETIO. Pas de pause (seulement Stop) ; pas de mute dédié (volume 0). « Ouvrir » un dossier = envoi du numéro de dossier (0-999). Adresse du lecteur : variable address (81 = lecteur n°1, 80 = tous). Nécessite un convertisseur RS-232 ↔ Ethernet (ex. Moxa NPort, USR-TCP232) ; mettre son port TCP ici.',
    options: { vars: { address: '81' }, probe: { proto: 'tcp', port: 4001 }, volumeMap: { min: 0, max: 64 }, watts: 15,
      commands: { resume: { proto: 'tcp', hex: '{address} 02 01' }, pause: { proto: 'tcp', hex: '{address} 02 02' }, volume: { proto: 'tcp', hex: '{address} 03 {hex}' }, input: { proto: 'tcp', hex: '{address} {bank} {rest}' },
        next: { proto: 'tcp', hex: '{address} 02 03' }, prev: { proto: 'tcp', hex: '{address} 02 04' }, next_folder: { proto: 'tcp', hex: '{address} 02 06' }, prev_folder: { proto: 'tcp', hex: '{address} 02 07' } } } },
  { id: 'waves-evp', brand: 'Waves System', label: 'EVP380 / VP330 / VP320 (lecteurs vidéo) — à compléter', type: 'generic', status: 'a-completer',
    note: 'Ces lecteurs ont un serveur TCP/IP, une API REST et un serveur PJLink (pour leur projecteur), mais la syntaxe n\'est pas publiée sur le site : demander le « manuel de programmation » à Waves System et remplir les commandes (exemples à remplacer). Le serveur PJLink, lui, se pilote déjà avec le modèle PJLink.',
    options: { _note: 'Commandes à reprendre du manuel Waves System', probe: { proto: 'tcp', port: 80 }, commands: { resume: { proto: 'http', method: 'GET', url: 'http://{host}/<à compléter>' }, pause: { proto: 'http', method: 'GET', url: 'http://{host}/<à compléter>' } }, watts: 30 } },
  { id: 'brightsign', brand: 'BrightSign', label: 'Lecteur BrightSign (DWS + messages UDP)', type: 'brightsign', status: 'a-valider',
    note: 'Redémarrage via le Diagnostic Web Server ; pause / lecture via les messages UDP prévus dans la présentation.',
    options: { dws: { user: 'admin', password: '<numéro de série du lecteur>' }, commands: { pause: { proto: 'udp', port: 5000, payload: '<message défini dans la présentation>' }, resume: { proto: 'udp', port: 5000, payload: '<message défini dans la présentation>' } }, watts: 15 } },
  { id: 'biamp-tesira', brand: 'Biamp', label: 'Biamp Tesira (texte TTP, bloc Niveau)', type: 'generic', status: 'a-valider', port: 23,
    note: 'Tesira Text Protocol : une ligne par commande, réponse « +OK ». variable instance = nom (« Instance ID ») du bloc de niveau dans Tesira ; channel = n° de voie. Volume en dB (de -60 à 0 ici).',
    options: { vars: { instance: 'Level1', channel: '1' }, probe: { proto: 'tcp', port: 23 }, volumeMap: { min: -60, max: 0 }, watts: 40,
      commands: { volume: { proto: 'tcp', payload: '{instance} set level {channel} {value}\n' }, mute_on: { proto: 'tcp', payload: '{instance} set mute {channel} true\n' }, mute_off: { proto: 'tcp', payload: '{instance} set mute {channel} false\n' } } } },
  { id: 'generic-udp', brand: 'Autre', label: 'Équipement réseau — modèle vierge (UDP / TCP / HTTP)', type: 'generic', status: 'a-completer',
    note: 'Pour tout appareil dont vous avez le manuel : chaînes de texte ou octets hexadécimaux. Jetons : {value}, {hex}, {host}, et vos propres variables dans « vars ».',
    options: { _note: 'Chaînes à reprendre du manuel de l\'appareil (exemples à remplacer)', probe: { proto: 'tcp', port: 80 }, volumeMap: { min: 0, max: 100 }, commands: { power_on: { proto: 'udp', port: 5000, payload: 'power on\n' }, power_off: { proto: 'udp', port: 5000, payload: 'power off\n' }, pause: { proto: 'udp', port: 5000, payload: 'pause\n' }, resume: { proto: 'udp', port: 5000, payload: 'play\n' }, volume: { proto: 'udp', port: 5000, payload: 'volume {value}\n' } }, watts: 20 } },
];
