import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers.js';
import { createApp } from '../src/app.js';
import { serve } from './helpers.js';

/** Un poste simulé : des processus « vivants » dans un tableau, des commandes qui les lancent ou les tuent. */
function lab({ apps, watchdog, extra = {} }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-sup-'));
  const procs = new Set(); const calls = []; let bootable = true;
  const run = async (argv) => {
    calls.push(argv.join(' '));
    const [cmd, ...a] = argv;
    if (cmd === 'pgrep') { if (procs.has(a.at(-1))) return '1'; throw new Error('aucun'); }
    if (cmd === 'pkill') { procs.delete(a.at(-1)); return ''; }
    if (cmd === 'launch') { if (bootable) procs.add(a[0]); else throw new Error('échec du lancement'); return ''; }
    if (cmd === 'reboot') { procs.clear(); return ''; }
    return '';
  };
  const app = createApp({ dataDir: dir, secure: false, supervisorDeps: { run, probe: async () => false } });
  app.db.prepare('INSERT INTO devices(id,name,type,zone,host,port,options,sort) VALUES(?,?,?,?,?,?,?,0)')
    .run('pc1', 'PC salle 1', 'sim', 'S1', '10.0.0.5', null, JSON.stringify({ transitionSec: 0, bootGraceSec: 0, exec: { mode: 'raw', os: 'linux' }, apps, watchdog, commands: { reboot: ['reboot'] }, ...extra }));
  app.fleet.reload();
  return { app, procs, calls, setBootable: (b) => { bootable = b; }, sup: app.supervisor };
}
const proc = (name, order, extra = {}) => ({ id: name, name, order, start: ['launch', name], check: { type: 'process', name }, delaySec: 1, ...extra });
async function up(app) { await app.fleet.exec('pc1', 'power', true, { source: 't' }); await app.fleet.poll('pc1'); }
async function ticks(sup, n) { for (let i = 0; i < n; i++) { await sup.tick(); await new Promise((r) => setTimeout(r, 5)); } }

test('supervision : les applications démarrent dans l\'ordre choisi quand le poste est prêt', async () => {
  const L = lab({ apps: [proc('lecteur', 2), proc('meteo', 1), proc('inutile', 3, { enabled: false })] });
  await up(L.app);
  await ticks(L.sup, 8);
  const launches = L.calls.filter((c) => c.startsWith('launch'));
  assert.deepEqual(launches, ['launch meteo', 'launch lecteur']);   // ordre 1 puis 2 ; l'application désactivée n'est pas lancée
  assert.ok(L.procs.has('meteo') && L.procs.has('lecteur') && !L.procs.has('inutile'));
});

test('supervision : une application tombée est relancée, puis le poste redémarre si elle ne repart pas', async () => {
  const L = lab({ apps: [proc('lecteur', 1, { waitUpSec: 1, restart: { rebootAfter: 2 } })], watchdog: { auto: true, steps: ['power'], offSec: 0, stepWaitSec: 1 } });
  await up(L.app); await ticks(L.sup, 4);
  assert.ok(L.procs.has('lecteur'));
  L.procs.delete('lecteur');                                         // l'application plante
  await ticks(L.sup, 6);
  assert.ok(L.procs.has('lecteur'), 'relancée toute seule');
  assert.ok(L.app.audit.list({ limit: 50 }).some((r) => r.action === 'application relancée' && r.ok));
  // elle ne repart plus : relance ratée deux fois → redémarrage du poste
  L.setBootable(false); L.procs.delete('lecteur'); L.calls.length = 0;
  await ticks(L.sup, 12);
  assert.ok(L.app.audit.list({ limit: 80 }).some((r) => r.action === 'relance appareil' && /ne repart pas/.test(r.detail)), 'le poste a été relancé');
});

test('supervision : « ping » de l\'application — sans battement elle est relancée, avec battement tout va bien', async () => {
  const L = lab({ apps: [{ id: 'borne', name: 'Borne', order: 1, start: ['launch', 'borne'], check: { type: 'heartbeat', timeoutSec: 5 }, graceSec: 30, waitUpSec: 0, delaySec: 0 }] });
  await up(L.app);
  L.sup.startedAt -= 60_000_000;                                      // Cadence tourne depuis longtemps
  await ticks(L.sup, 3);
  const n1 = L.calls.filter((c) => c === 'launch borne').length;
  assert.ok(n1 >= 1, 'lancée au démarrage du poste');
  // elle envoie son ping régulièrement : plus aucune relance
  for (let i = 0; i < 6; i++) { L.sup.beat('pc1', 'borne'); await ticks(L.sup, 1); }
  assert.equal(L.calls.filter((c) => c === 'launch borne').length, n1);
  // le ping s'arrête (application gelée) : relance
  await new Promise((r) => setTimeout(r, 90));
  await ticks(L.sup, 5);
  assert.ok(L.calls.filter((c) => c === 'launch borne').length > n1);
});

test('supervision : adresse de ping — jeton obligatoire, un jeton ne vaut que pour son appareil', async () => {
  const L = lab({ apps: [{ id: 'borne', name: 'Borne', check: { type: 'heartbeat' }, start: ['launch', 'borne'] }], watchdog: { heartbeat: { timeoutSec: 60 } } });
  const S = await serve(L.app);
  const c = S.client();
  const t = L.sup.token('pc1', 'borne');
  assert.equal((await c.call('GET', `/api/heartbeat/pc1/borne?t=${t}`)).status, 200);
  assert.ok(L.sup.lastBeat('pc1', 'borne') > 0);
  assert.equal((await c.call('GET', '/api/heartbeat/pc1/borne?t=faux')).status, 403);
  assert.equal((await c.call('GET', `/api/heartbeat/pc1/_device?t=${t}`)).status, 403);   // jeton d'une autre cible
  assert.equal((await c.call('GET', `/api/heartbeat/inconnu/borne?t=${t}`)).status, 403);
  S.close();
});

test('supervision : un appareil muet est relancé seul — sa propre commande échoue, puis on coupe sa prise ; limite par jour', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-sup-'));
  const app = createApp({ dataDir: dir, secure: false });
  const add = (id, o) => app.db.prepare('INSERT INTO devices(id,name,type,zone,host,port,options,sort) VALUES(?,?,?,?,?,?,?,0)').run(id, id, 'sim', 'Z', '', null, JSON.stringify({ transitionSec: 0, ...o }));
  add('ecran', { watchdog: { auto: true, failsBefore: 1, steps: ['power', 'feed'], feed: { device: 'prise' }, offSec: 0, stepWaitSec: 1, maxPerDay: 2 } });
  add('prise', {});
  app.fleet.reload();
  await app.fleet.exec('ecran', 'power', true, { source: 't' });
  const it = app.fleet.get('ecran'), prise = app.fleet.get('prise');
  const real = it.driver.status.bind(it.driver); let frozen = true;
  it.driver.status = async () => { if (frozen) throw new Error('muet'); return real(); };   // gelé : ne répond plus à rien
  prise.driver.power = async (on) => { if (on) frozen = false; };                          // le courant revient : il redémarre
  await app.fleet.poll('ecran');
  assert.equal(it.state.online, false);
  await app.supervisor.tick();
  assert.equal(it.state.online, true, 'revenu après la coupure de sa prise');
  const log = app.audit.list({ limit: 40 }).map((r) => `${r.action} ${r.detail}`);
  assert.ok(log.some((l) => /méthode « power » : ÉCHEC/.test(l)), 'la commande de l\'appareil a d\'abord été tentée');
  assert.ok(log.some((l) => /revenu après « feed »/.test(l)));
  // il se gèle de nouveau : une 2e relance est permise, la 3e du jour déclenche « intervention nécessaire »
  for (let i = 0; i < 3; i++) { frozen = true; await app.fleet.poll('ecran'); app.supervisor.rt.get('ecran').settleUntil = 0; await app.supervisor.tick(); }
  assert.ok(app.supervisor.alerts().some((x) => /épuisées/.test(x.text)));
});

test('supervision : relance manuelle d\'un appareil par l\'API, droits et appareil volontairement éteint', async () => {
  const L = lab({ apps: [], watchdog: { steps: ['power'], offSec: 0, stepWaitSec: 1 } });
  const S = await serve(L.app);
  L.app.auth.createUser({ username: 'agent', display: 'A', role: 'agent', password: 'agent-pass-123' });
  L.app.auth.createUser({ username: 'regie', display: 'R', role: 'regisseur', password: 'regie-pass-123' });
  const a = S.client(); await a.call('POST', '/api/login', { username: 'agent', password: 'agent-pass-123' });
  assert.equal((await a.call('POST', '/api/devices/pc1/restart')).status, 403);
  const r = S.client(); await r.call('POST', '/api/login', { username: 'regie', password: 'regie-pass-123' });
  await L.app.fleet.exec('pc1', 'power', false, { source: 't' });
  const off = await r.call('POST', '/api/devices/pc1/restart');
  assert.equal(off.status, 400); assert.match(off.json.error, /éteint volontairement/);
  await up(L.app);
  const ok = await r.call('POST', '/api/devices/pc1/restart');
  assert.equal(ok.json.ok, true);
  const st = (await r.call('GET', '/api/state')).json;
  assert.equal(st.supervision.pc1.restartable, true);
  S.close();
});
