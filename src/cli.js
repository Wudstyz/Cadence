#!/usr/bin/env node
import path from 'node:path';
import readline from 'node:readline';
import { openDb, kvSet, getSettings } from './db.js';
import { Audit } from './audit.js';
import { Auth } from './auth.js';

const dataDir = path.resolve(process.env.CADENCE_DATA || process.env.REGIE_DATA || './data');
const [cmd, ...args] = process.argv.slice(2);

function ask(q, hidden = false) {
  return new Promise((res) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); };
    rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); res(a); });
  });
}

const HELP = `Cadence — commandes
  adduser <nom> <agent|regisseur|technicien> [code à 6 chiffres]   (sans code : un code est tiré au hasard)
  setcode <identifiant> [code à 6 chiffres]
  users
  verify-journal          vérifie que le journal n'a pas été modifié
  backup <fichier.db>     copie cohérente de la base (à chaud)
  seed-demo               installe des appareils simulés, des scènes et un calendrier d'exemple
Variables : CADENCE_DATA (dossier de données, défaut ./data)`;

const db = openDb(dataDir);
const auth = new Auth(db, () => getSettings(db));
const audit = new Audit(db);

switch (cmd) {
  case 'adduser': {
    const [name, role, pin] = args;
    if (!name || !role) { console.log(HELP); process.exit(1); }
    const r = auth.createUser({ display: name, role, pin });
    audit.write({ user: 'cli', action: 'compte créé', target: r.username, detail: role });
    console.log(`Compte « ${name} » créé (${role}). Identifiant ${r.username} — code : ${r.pin}`); break;
  }
  case 'setcode': {
    const [u, pin] = args;
    const r = auth.setPin(u, pin);
    audit.write({ user: 'cli', action: 'code changé', target: u });
    console.log(`Nouveau code de ${u} : ${r.pin}`); break;
  }
  case 'users': for (const u of auth.listUsers()) console.log(`${u.username.padEnd(20)} ${u.role}${u.disabled ? ' (désactivé)' : ''}`); break;
  case 'verify-journal': { const r = audit.verify(); console.log(r.ok ? `Journal intact (${r.count} lignes).` : `JOURNAL ALTÉRÉ à la ligne ${r.brokenAt}.`); process.exit(r.ok ? 0 : 2); }
  case 'backup': {
    if (!args[0]) { console.log(HELP); process.exit(1); }
    db.exec(`VACUUM INTO '${path.resolve(args[0]).replace(/'/g, "''")}'`); console.log(`Sauvegarde : ${args[0]}`); break;
  }
  case 'seed-demo': {
    const dev = db.prepare('INSERT OR REPLACE INTO devices(id,name,type,zone,host,port,options,sort) VALUES(?,?,?,?,?,?,?,?)');
    const sim = (id, name, zone, o, s) => dev.run(id, name, 'sim', zone, '', null, JSON.stringify(o), s);
    sim('multiprise', 'Multiprise régie', 'Technique', { simulates: 'power', transitionSec: 3, watts: 5, measure: true }, 1);
    sim('pc-1', 'PC salle 1', 'Salle 1', { simulates: 'pc', transitionSec: 15, watts: 90, standbyWatts: 1 }, 2);
    sim('lecteur-1', 'Lecteur BrightSign salle 1', 'Salle 1', { simulates: 'video', transitionSec: 5, watts: 15 }, 3);
    sim('ampli-1', 'Ampli salle 1', 'Salle 1', { simulates: 'amp', transitionSec: 2, watts: 60, standbyWatts: 2 }, 4);
    sim('pj-1', 'Projecteur salle 1', 'Salle 1', { simulates: 'projector', transitionSec: 30, watts: 300, standbyWatts: 0.5 }, 5);
    sim('pj-2', 'Projecteur salle 2', 'Salle 2', { simulates: 'projector', transitionSec: 30, watts: 300, standbyWatts: 0.5 }, 6);
    sim('ecran-2', 'Écran salle 2', 'Salle 2', { simulates: 'screen', transitionSec: 4, watts: 140, standbyWatts: 0.5, volumePresets: { Bas: 15, Normal: 30, Fort: 50, Muet: 0 } }, 7);
    sim('ecran-0', 'Écran d\'accueil', 'Accueil', { simulates: 'screen', transitionSec: 4, watts: 120, standbyWatts: 0.5 }, 8);
    const D = (id) => ({ device: id });
    const sc = db.prepare('INSERT OR REPLACE INTO scenes(id,name,kind,min_role,steps,sort,icon) VALUES(?,?,?,?,?,?,?)');
    sc.run('ouverture', 'Ouvrir', 'open', 'agent', JSON.stringify([
      { label: 'Alimentation', targets: [D('multiprise')], action: 'power', value: 'on', wait: 10 },
      { label: 'PC', targets: [D('pc-1')], action: 'power', value: 'on', wait: 20 },
      { label: 'Son et lecteurs', targets: [D('ampli-1'), D('lecteur-1')], action: 'power', value: 'on', stagger: 2, wait: 5 },
      { label: 'Projecteurs', targets: [D('pj-1'), D('pj-2')], action: 'power', value: 'on', stagger: 5 },
      { label: 'Écrans', targets: [D('ecran-0'), D('ecran-2')], action: 'power', value: 'on', wait: 5 },
      { label: 'Niveau sonore Normal', targets: [{ all: true }], action: 'volumePreset', value: 'Normal' },
      { label: 'Reprise des vidéos', targets: [{ all: true }], action: 'resume' },
    ]), 1, '☀️');
    sc.run('fermeture', 'Fermer', 'close', 'agent', JSON.stringify([
      { label: 'Pause des vidéos', targets: [{ all: true }], action: 'pause' },
      { label: 'Projecteurs et écrans', targets: [D('pj-1'), D('pj-2'), D('ecran-0'), D('ecran-2')], action: 'power', value: 'off', stagger: 2, wait: 40 },
      { label: 'PC, son, lecteurs', targets: [D('pc-1'), D('ampli-1'), D('lecteur-1')], action: 'power', value: 'off', wait: 20 },
      { label: 'Alimentation', targets: [D('multiprise')], action: 'power', value: 'off' },
    ]), 2, '🌙');
    sc.run('maintenance', 'Maintenance', 'maintenance', 'technicien', JSON.stringify([
      { label: 'Alimentation', targets: [D('multiprise')], action: 'power', value: 'on', wait: 10 },
      { label: 'PC', targets: [D('pc-1')], action: 'power', value: 'on' },
    ]), 3, '🔧');
    kvSet(db, 'settings', { ...getSettings(db), siteName: 'Musée de démonstration' });
    audit.write({ user: 'cli', action: 'jeu de démonstration installé' });
    let demo = '';
    if (auth.count() === 0) demo = ` Compte de démonstration « Administrateur » : code ${auth.createUser({ display: 'Administrateur', role: 'technicien', pin: '246813' }).pin}.`;
    console.log('Démo prête (appareils simulés).' + demo + (demo ? '' : ' Au premier lancement, choisissez votre code.')); break;
  }
  default: console.log(HELP);
}
