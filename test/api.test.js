import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, addSim, addScene, setCalendar, serve, idle } from './helpers.js';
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
  app.auth.createUser({ username: 'agnes', role: 'agent', password: 'motdepasse1' });
  app.auth.createUser({ username: 'regis', role: 'regisseur', password: 'motdepasse2' });
  app.auth.createUser({ username: 'tech', role: 'technicien', password: 'motdepasse3' });
  const srv = await serve(app); opened.push(srv);
  const login = async (u, p) => { const c = srv.client(); const r = await c.call('POST', '/api/login', { username: u, password: p }); return { c, r }; };
  return { app, srv, login };
}

test('connexion obligatoire, en-tête anti-CSRF exigé, mauvais mot de passe refusé', async () => {
  const { srv, login } = await setup();
  assert.equal((await srv.client().call('GET', '/api/state')).status, 401);
  assert.equal((await login('agnes', 'faux')).r.status, 401);
  const { c } = await login('agnes', 'motdepasse1');
  assert.equal((await c.call('POST', '/api/bulk', { action: 'pause' }, { 'x-requested-with': 'autre' })).status, 403);
});

test('blocage après 5 échecs', async () => {
  const { login } = await setup();
  for (let i = 0; i < 5; i++) await login('regis', 'non');
  assert.equal((await login('regis', 'motdepasse2')).r.status, 429);
});

test('droits : agent / régisseur / technicien', async () => {
  const { login, app } = await setup();
  const ag = (await login('agnes', 'motdepasse1')).c, rg = (await login('regis', 'motdepasse2')).c, tc = (await login('tech', 'motdepasse3')).c;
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
  const rg = (await login('regis', 'motdepasse2')).c;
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
  const tc = (await login('tech', 'motdepasse3')).c;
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
  const tc = (await login('tech', 'motdepasse3')).c;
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
  const tc = (await login('tech', 'motdepasse3')).c;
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
