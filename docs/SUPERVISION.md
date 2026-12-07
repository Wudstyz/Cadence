# Supervision : applications, « ping » et relance du matériel

Cadence peut, pour chaque appareil (en général un PC d'exposition) :

1. **lancer des applications au démarrage du poste**, dans l'ordre choisi, avec un délai entre chacune ;
2. **vérifier en permanence qu'elles tournent** ;
3. **les relancer** si elles tombent ;
4. **relancer le poste ou l'appareil seul** si la relance de l'application ne suffit pas, ou si l'appareil lui-même ne répond plus ;
5. **alerter** quand il n'y a plus rien d'automatique à tenter.

Le matériel est supposé **sur le même réseau local que le serveur Cadence** : il est joint par son adresse IP, et les « pings » arrivent sur ce même réseau.

## Échelle de reprise

| Étape | Déclencheur | Action |
|---|---|---|
| 1 | Application muette (2 contrôles de suite) | Arrêt puis relance de l'application (3 fois par heure au maximum) |
| 2 | La relance échoue 2 fois | Relance de l'appareil (étape 3) |
| 3 | Appareil injoignable, « ping » manquant, ou étape 2 | Méthode **commande** (ex. `reboot`) → **extinction puis rallumage** → **coupure de sa prise NETIO**, jusqu'à ce qu'il réponde |
| 4 | 3 relances d'appareil dans la journée | Plus d'action automatique : alerte « intervention nécessaire » |

Rien n'est tenté sur un appareil éteint volontairement, ni en mode maintenance. Chaque action est inscrite au journal.
Les boutons « ▶ ↻ ■ » (applications) et « Relancer l'appareil » de la page Appareils permettent la même chose à la main (profil régisseur ou technicien).

## Réglages (options de l'appareil, onglet Administration → Appareils)

```json
{
  "exec": { "mode": "ssh", "user": "musee", "os": "linux" },
  "apps": [
    { "id": "lecteur", "name": "Lecteur vidéo", "order": 1,
      "start": ["systemctl", "--user", "start", "lecteur"],
      "check": { "type": "process", "name": "lecteur" },
      "delaySec": 10, "restart": { "auto": true, "maxPerHour": 3, "rebootAfter": 2 } },
    { "id": "borne", "name": "Borne interactive", "order": 2,
      "start": ["systemctl", "--user", "start", "borne"],
      "check": { "type": "heartbeat", "timeoutSec": 60 }, "graceSec": 90 }
  ],
  "commands": { "reboot": ["ssh", "-o", "BatchMode=yes", "musee@{host}", "sudo", "reboot"] },
  "watchdog": { "auto": true, "failsBefore": 5, "steps": ["command", "power", "feed"],
                "feed": { "device": "prise-netio-1" }, "stepWaitSec": 120, "maxPerDay": 3,
                "heartbeat": { "timeoutSec": 120 } }
}
```

* **exec** : `ssh` (les commandes partent via SSH par clé, sans mot de passe), `local` (le poste est la machine qui fait tourner Cadence) ou `raw` (commandes telles quelles). `os` : `linux`, `mac` ou `windows`.
* **check.type** : `process` (nom du processus), `tcp` (port), `http` (adresse, code attendu), `command` (code de sortie 0 = vivant), `heartbeat` (l'application envoie un « ping »).
* **watchdog.steps** : méthodes essayées dans l'ordre. `command` = commande nommée `reboot` de l'appareil (ou redémarrage BrightSign) ; `power` = extinction puis rallumage par son propre protocole ; `feed` = coupure de l'alimentation par la prise NETIO `feed.device`.
* **watchdog.heartbeat** : si l'appareil lui-même doit envoyer un « ping » (il n'est relancé que s'il se tait).

## « Ping » de présence

Une application ou un appareil confirme qu'il est vivant en appelant, toutes les 10 à 30 secondes, une adresse secrète propre à lui seul. Les adresses sont affichées dans **Administration → Appareils → Adresses de « ping »** (commande `curl` et PowerShell prêtes à copier).

```bash
curl -k -fsS "https://adresse-cadence:8443/api/heartbeat/pc-salle1/borne?t=JETON"
```

Un jeton n'est valable que pour sa cible. Au démarrage de Cadence, un délai de grâce évite de relancer à tort des applications qui n'ont pas encore eu le temps d'envoyer leur premier « ping ».

## Windows

Lancer les applications par une **tâche planifiée** (`schtasks /run /tn NomDeLaTache`) plutôt que directement par SSH : un programme graphique lancé depuis une session SSH n'apparaît pas à l'écran. Activer le serveur OpenSSH de Windows et mettre `"os": "windows"`.

## Limites connues

* Testé contre des postes simulés ; jamais encore sur un vrai PC (SSH, Windows).
* Un redémarrage du poste suppose que celui-ci revienne seul (démarrage automatique du BIOS, session ouverte automatiquement, applications au démarrage).
