import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, addSim, addScene, setCalendar, serve, idle, pinLogin } from './helpers.js';
import { DEFAULT_CALENDAR } from '../src/db.js';
import { monthReport, reportCsv, reportPdf } from '../src/report.js';
import { Audit } from '../src/audit.js';

const opened = [];
after(() => opened.forEach((s) => s.close()));

async function setup() {
  const { app } = makeApp();
  addSim(app, 'pj', 'Projecteur', 'Salle 1', { watts: 300, standbyWatts: 1 });
  addSim(app, 'pc', 'PC', 'Salle 1', { watts: 90 });
  addScene(app, 'ouverture', 'Ouvrir', 'open', [{ targets: [{ all: true }], action: 'power', value: 'on' }], 'agent');
  addScene(app, 'special', 'Spéciale', 'custom', [{ targets: [{ zone: 'Salle 1' }], action: 'power', value: 'off' }], 'regisseur');
  setCalendar(app, DEFAULT_CALENDAR);
  app.auth.createUser({ display: 'Agnès', role: 'agent', pin: '482915' });
  app.auth.createUser({ display: 'Régis', role: 'regisseur', pin: '739204' });
  app.auth.createUser({ display: 'Tech', role: 'technicien', pin: '158276' });
  const srv = await serve(app); opened.push(srv);
  const login = async (_nom, pin) => pinLogin(srv, pin);
  return { app, srv, login };
}

test('connexion obligatoire, en-tête anti-CSRF exigé, mauvais code refusé', async () => {
  const { srv, login } = await setup();
  assert.equal((await srv.client().call('GET', '/api/state')).status, 401);
  assert.equal((await login('agnes', '111222')).r.status, 401);
  const { c } = await login('agnes', '482915');
  assert.equal((await c.call('POST', '/api/bulk', { action: 'pause' }, { 'x-requested-with': 'autre' })).status, 403);
});

test('blocage après 5 échecs', async () => {
  const { login } = await setup();
  for (let i = 0; i < 5; i++) await login('regis', '999000');
  assert.equal((await login('regis', '739204')).r.status, 429);
});

test('droits : agent / régisseur / technicien', async () => {
  const { login, app } = await setup();
  const ag = (await login('agnes', '482915')).c, rg = (await login('regis', '739204')).c, tc = (await login('tech', '158276')).c;
  // l'agent voit seulement ses scènes, peut les lancer, pas piloter un appareil ni lire le journal
  assert.deepEqual((await ag.call('GET', '/api/state')).json.scenes.map((s) => s.id), ['ouverture']);
  assert.equal((await ag.call('POST', '/api/scenes/ouverture/run')).status, 200);
  await idle(app);
  assert.equal((await ag.call('POST', '/api/scenes/special/run')).status, 403);
  assert.equal((await ag.call('POST', '/api/devices/pj/cmd', { action: 'power', value: 'off' })).status, 403);
  assert.equal((await ag.call('POST', '/api/bulk', { action: 'power', value: 'off' })).status, 403);
  assert.equal((await ag.call('POST', '/api/bulk', { action: 'pause' })).status, 200);
  assert.equal((await ag.call('GET', '/api/audit')).status, 403);
  assert.equal((await ag.call('GET', '/api/admin/devices')).status, 403);
  // le régisseur commande les appareils et l'agenda, pas la configuration
  assert.equal((await rg.call('POST', '/api/devices/pj/cmd', { action: 'power', value: 'off' })).status, 200);
  assert.equal(app.fleet.get('pj').driver.target, 'off');
  assert.equal((await rg.call('GET', '/api/admin/devices')).status, 403);
  assert.equal((await rg.call('PUT', '/api/calendar', { exceptions: [{ date: '2026-12-25', closed: true }], weekly: {} })).status, 200);
  assert.deepEqual(app.calendar().weekly, DEFAULT_CALENDAR.weekly); // le régisseur ne touche pas à la semaine type
  assert.equal(app.calendar().exceptions.length, 1);
  // le technicien fait tout
  assert.equal((await tc.call('GET', '/api/admin/devices')).status, 200);
  assert.equal((await tc.call('GET', '/api/audit')).status, 200);
});

test('journal nominatif : qui a fait quoi, et falsification détectée', async () => {
  const { login, app } = await setup();
  const rg = (await login('regis', '739204')).c;
  await rg.call('POST', '/api/devices/pc/cmd', { action: 'power', value: 'on' });
  const row = app.audit.list({ limit: 20 }).find((r) => r.action === 'commande' && r.target === 'PC');
  assert.equal(row.user, 'regis'); assert.equal(row.role, 'regisseur'); assert.match(row.detail, /power on/);
  assert.equal(app.audit.verify().ok, true);
  app.db.prepare('UPDATE audit SET user=? WHERE id=?').run('quelqu-un-d-autre', row.id);
  const v = new Audit(app.db).verify();
  assert.equal(v.ok, false); assert.equal(v.brokenAt, row.id);
});

test('matériel absent : ignoré partout, remis en un geste', async () => {
  const { login, app } = await setup();
  const tc = (await login('tech', '158276')).c;
  await tc.call('POST', '/api/admin/devices/pj/enabled', { enabled: false });
  assert.deepEqual((await tc.call('GET', '/api/state')).json.devices.map((d) => d.id), ['pc']);
  await app.scenes.run('ouverture', { user: 't' });
  assert.equal(app.fleet.get('pc').driver.target, 'on');
  assert.throws(() => app.fleet.get('pj'));
  assert.equal(app.db.prepare('SELECT enabled FROM devices WHERE id=?').get('pj').enabled, 0); // toujours déclaré
  await tc.call('POST', '/api/admin/devices/pj/enabled', { enabled: true });
  assert.equal((await tc.call('GET', '/api/state')).json.devices.length, 2);
});

test('installation vide : tout fonctionne sans aucun appareil', async () => {
  const { app } = makeApp();
  addScene(app, 'ouverture', 'Ouvrir', 'open', [{ targets: [{ all: true }], action: 'power', value: 'on' }, { action: 'volumePreset', value: 'Normal' }]);
  const r = await app.scenes.run('ouverture', { user: 't' });
  assert.equal(r.ok, true);
  await app.fleet.pollAll(); app.energy.sample(); app.energy.flush(); await app.fleet.enforce();
  assert.deepEqual(app.fleet.alerts(), []);
});

test('export / import de configuration (fusion et remplacement)', async () => {
  const { login, app } = await setup();
  const tc = (await login('tech', '158276')).c;
  const conf = JSON.parse((await tc.call('GET', '/api/admin/config')).text);
  assert.equal(conf.format, 'cadence-config'); assert.equal(conf.devices.length, 2);
  await tc.call('DELETE', '/api/admin/devices/pj');
  assert.equal((await tc.call('POST', '/api/admin/config?mode=merge', conf)).json.devices, 2);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM devices').get().n, 2);
  assert.equal((await tc.call('POST', '/api/admin/config', { format: 'autre' })).status, 400);
  conf.devices = [{ ...conf.devices[0], type: 'inconnu' }];
  assert.equal((await tc.call('POST', '/api/admin/config?mode=replace', conf)).status, 400);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM devices').get().n, 2); // rien n'a changé après un refus
});

test('essai de connexion d\'un appareil', async () => {
  const { login } = await setup();
  const tc = (await login('tech', '158276')).c;
  const ok = (await tc.call('POST', '/api/admin/devices/pj/test')).json;
  assert.equal(ok.ok, true);
  await tc.call('PUT', '/api/admin/devices/pj', { name: 'Projecteur', type: 'pjlink', host: '127.0.0.1', port: 1, options: {} });
  const ko = (await tc.call('POST', '/api/admin/devices/pj/test')).json;
  assert.equal(ko.ok, false);
});

test('consommation : mesurée / estimée, kWh par appareil, CSV et PDF', async () => {
  const { app } = await setup();
  const t0 = Math.floor(new Date('2026-11-10T10:00:00').getTime() / 1000 / 300) * 300;
  for (let i = 0; i < 12; i++) app.db.prepare('INSERT INTO energy VALUES(?,?,?,?)').run(t0 + i * 300, 'pj', 300, 1); // 1 h à 300 W
  const rep = monthReport(app.db, app.fleet, '2026-11', new Date('2026-12-01T00:00:00'));
  const pj = rep.rows.find((r) => r.id === 'pj');
  assert.ok(Math.abs(pj.kwh - 0.3) < 1e-9); assert.ok(Math.abs(pj.hoursOn - 1) < 1e-9);
  const csv = reportCsv(rep);
  assert.ok(csv.startsWith('﻿')); assert.match(csv, /"Projecteur";"Salle 1";0,30;1,0;300/);
  const pdf = reportPdf(rep, 'Musée', new Date('2026-12-01'));
  assert.equal(pdf.subarray(0, 8).toString(), '%PDF-1.4'); assert.ok(pdf.includes('%%EOF'));
});

test('code PIN : le code donne le profil ; clavier mélangé à usage unique ; mauvais code et blocage', async () => {
  const { srv, app } = await setup();
  const { r, c, keypad } = await pinLogin(srv, '482915');
  assert.equal(r.status, 200); assert.equal(r.json.user.role, 'agent');
  assert.equal((await pinLogin(srv, '739204')).r.json.user.role, 'regisseur');
  assert.equal((await pinLogin(srv, '158276')).r.json.user.role, 'technicien');
  // le clavier : 6 dispositions de 10 chiffres, toutes différentes en général, et chaque chiffre apparaît une fois
  assert.equal(keypad.layouts.length, 6);
  for (const l of keypad.layouts) assert.deepEqual([...l].sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(new Set(keypad.layouts.map((l) => l.join(''))).size > 1, 'les chiffres changent de place');
  // un clavier ne sert qu'une fois (on ne peut pas rejouer les positions interceptées)
  const k = (await srv.client().call('GET', '/api/keypad')).json;
  const taps = [...'482915'].map((d, i) => k.layouts[i].indexOf(+d));
  assert.equal((await srv.client().call('POST', '/api/login', { keypad: k.id, taps })).status, 200);
  assert.equal((await srv.client().call('POST', '/api/login', { keypad: k.id, taps })).status, 400);
  // le code en clair n'est pas accepté : seules des positions de touches
  assert.equal((await srv.client().call('POST', '/api/login', { pin: '482915' })).status, 400);
  // désactiver un compte coupe son code
  app.db.prepare("UPDATE users SET disabled=1 WHERE display='Agnès'").run();
  assert.equal((await pinLogin(srv, '482915')).r.status, 401);
  // blocage par poste après 5 erreurs, même avec le bon code ensuite
  for (let i = 0; i < 4; i++) assert.equal((await pinLogin(srv, '111999')).r.status, 401);   // 4 + le refus du compte désactivé = 5 erreurs
  assert.equal((await pinLogin(srv, '739204')).r.status, 429);
});

test('code PIN : règles (6 chiffres, pas trop simple, unique), génération et administration par le technicien', async () => {
  const { srv, app, login } = await setup();
  const A = app.auth;
  assert.throws(() => A.createUser({ display: 'X', role: 'agent', pin: '12345' }), /6 chiffres/);
  assert.throws(() => A.createUser({ display: 'X', role: 'agent', pin: '12ab56' }), /6 chiffres/);
  for (const weak of ['000000', '123456', '654321', '111111', '121212', '123123']) assert.throws(() => A.createUser({ display: 'X', role: 'agent', pin: weak }), /facile/);
  assert.throws(() => A.createUser({ display: 'Doublon', role: 'agent', pin: '482915' }), /déjà attribué/);
  const g = A.createUser({ display: 'Zoé Martin', role: 'agent' });                 // code tiré au hasard
  assert.match(g.pin, /^\d{6}$/); assert.equal(g.username, 'zoe-martin');
  assert.equal(A.createUser({ display: 'Zoé Martin', role: 'agent' }).username, 'zoe-martin-2');
  // l'administrateur gère les codes depuis son interface ; les autres profils n'y ont pas accès
  const tc = (await login('', '158276')).c, ag = (await login('', '482915')).c;
  assert.equal((await ag.call('POST', '/api/admin/users', { display: 'N', role: 'agent' })).status, 403);
  const made = (await tc.call('POST', '/api/admin/users', { display: 'Nouveau', role: 'regisseur' })).json;
  assert.match(made.pin, /^\d{6}$/);
  assert.equal((await login('', made.pin)).r.json.user.role, 'regisseur');
  const reset = (await tc.call('PUT', `/api/admin/users/${made.username}`, { resetPin: true })).json;
  assert.notEqual(reset.pin, made.pin);
  assert.equal((await login('', made.pin)).r.status, 401);                           // l'ancien code ne marche plus
  assert.equal((await login('', reset.pin)).r.status, 200);
  assert.equal((await tc.call('PUT', `/api/admin/users/${made.username}`, { pin: '739204' })).status, 400); // déjà pris
  // le code n'est jamais stocké en clair
  const row = app.db.prepare('SELECT hash,pin_idx FROM users WHERE username=?').get(made.username);
  assert.ok(!row.hash.includes(reset.pin) && !row.pin_idx.includes(reset.pin));
});

test('premier démarrage : la première personne qui choisit un code devient administrateur, une seule fois', async () => {
  const { app } = (await import('./helpers.js')).makeApp();
  const srv = await serve(app); opened.push(srv);
  const kp = async () => (await srv.client().call('GET', '/api/keypad')).json;
  const press = (k, pin) => [...pin].map((d, i) => k.layouts[i].indexOf(+d));
  assert.equal((await kp()).setup, true);
  // deux saisies différentes : refus
  let a = await kp(), b = await kp();
  assert.equal((await srv.client().call('POST', '/api/setup', { display: 'Camille', keypad: a.id, taps: press(a, '482915'), keypad2: b.id, taps2: press(b, '482916') })).status, 400);
  // code trop simple : refus
  a = await kp(); b = await kp();
  assert.equal((await srv.client().call('POST', '/api/setup', { display: 'Camille', keypad: a.id, taps: press(a, '123456'), keypad2: b.id, taps2: press(b, '123456') })).status, 400);
  // bon code, saisi deux fois : compte technicien créé et connecté
  a = await kp(); b = await kp();
  const c = srv.client();
  const r = await c.call('POST', '/api/setup', { display: 'Camille', keypad: a.id, taps: press(a, '482915'), keypad2: b.id, taps2: press(b, '482915') });
  assert.equal(r.status, 200); assert.equal(r.json.user.role, 'technicien');
  assert.equal((await c.call('GET', '/api/state')).status, 200);
  // plus personne ne peut s'attribuer ce rôle ensuite
  a = await kp(); b = await kp();
  assert.equal((await kp()).setup, false);
  assert.equal((await srv.client().call('POST', '/api/setup', { display: 'Intrus', keypad: a.id, taps: press(a, '739204'), keypad2: b.id, taps2: press(b, '739204') })).status, 409);
  assert.equal(app.auth.count(), 1);
});
