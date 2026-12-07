import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, addSim, addScene, setCalendar, serve, idle } from './helpers.js';
import { createApp } from '../src/app.js';
import { DEFAULT_CALENDAR, kvSet } from '../src/db.js';
import { hoursFor } from '../src/calendar.js';
import { monthReport, ensureMonthlyReports } from '../src/report.js';
import fs from 'node:fs';
import path from 'node:path';

const opened = [];
after(() => opened.forEach((s) => s.close()));

function rng(seed) { let s = seed; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }

test('5 mois simulés avec coupures de courant : une ouverture et une fermeture par jour ouvré, jamais plus', async () => {
  const { app: first, dir } = makeApp();
  addSim(first, 'pj', 'Projecteur'); addSim(first, 'pc', 'PC');
  addScene(first, 'ouverture', 'Ouvrir', 'open', [{ targets: [{ all: true }], action: 'power', value: 'on' }]);
  addScene(first, 'fermeture', 'Fermer', 'close', [{ targets: [{ all: true }], action: 'power', value: 'off' }]);
  const cal = { weekly: DEFAULT_CALENDAR.weekly, exceptions: [
    { date: '2026-12-25', closed: true, label: 'Noël' }, { date: '2026-12-31', open: '10:00', close: '23:00', label: 'Soirée' },
    { from: '2027-02-15', to: '2027-02-19', open: '09:00', close: '19:00', label: 'Vacances' }] };
  setCalendar(first, cal);

  const rand = rng(42);
  let app = first, outages = 0, expectedDays = 0;
  const start = new Date('2026-12-08T00:00:00');
  for (let day = 0; day < 150; day++) {
    const d0 = new Date(start.getFullYear(), start.getMonth(), start.getDate() + day);
    if (hoursFor(d0, cal) && !hoursFor(d0, cal).closed) expectedDays++;
    for (let m = 6 * 60; m < 24 * 60; m += 10) {
      const now = new Date(d0.getTime() + m * 60_000);
      app.scheduler.now = () => now;
      if (rand() < 0.004) { // coupure de courant : on repart de la base, comme après un redémarrage
        outages++;
        app.db.close();
        app = createApp({ dataDir: dir, secure: false });
        app.scheduler.now = () => now;
        app.scheduler.resumeAfterBoot(now);
      }
      app.scheduler.tick(now);
      if (app.scenes.current) await idle(app);
    }
  }
  await idle(app);
  const planned = (name) => app.audit.list({ limit: 100000 }).filter((r) => r.action === 'scène lancée' && r.target === name && r.user === 'planning').length;
  assert.ok(outages >= 3, `au moins quelques coupures simulées (${outages})`);
  assert.equal(planned('Ouvrir'), expectedDays);
  assert.equal(planned('Fermer'), expectedDays);
  assert.equal(app.audit.verify().ok, true);
  // la base ne grossit pas de façon déraisonnable
  assert.ok(app.db.prepare('SELECT COUNT(*) n FROM audit').get().n < 20000);
  assert.ok(app.db.prepare('SELECT COUNT(*) n FROM sched_log').get().n < 1000);
  app.db.close();
});

test('coupure PENDANT la fermeture : au redémarrage, la fermeture est terminée', async () => {
  const { app: a, dir } = makeApp();
  addSim(a, 'pj', 'Projecteur'); addSim(a, 'pc', 'PC');
  addScene(a, 'ouverture', 'Ouvrir', 'open', [{ targets: [{ all: true }], action: 'power', value: 'on' }]);
  addScene(a, 'fermeture', 'Fermer', 'close', [{ targets: [{ all: true }], action: 'power', value: 'off' }]);
  setCalendar(a, DEFAULT_CALENDAR);
  const t = (s) => new Date(`2026-12-08T${s}:00`); // mardi
  a.scheduler.tick(t('10:00')); await idle(a);
  a.scheduler.mark('close:2026-12-08', 'planning'); // la fermeture a démarré…
  a.db.close(); // …puis coupure avant qu'elle n'éteigne quoi que ce soit
  const b = createApp({ dataDir: dir, secure: false });
  for (const id of ['pj', 'pc']) b.fleet.get(id).driver.target = 'on'; // les vrais appareils sont restés allumés pendant la coupure
  b.scheduler.now = () => t('18:20');
  b.scheduler.resumeAfterBoot(t('18:20')); await idle(b);
  assert.equal(b.fleet.get('pj').driver.target, 'off');
  assert.equal(b.fleet.get('pc').driver.target, 'off');
});

test('mesure de consommation de bout en bout : échantillonnage → base → rapport', async () => {
  const { app } = makeApp();
  addSim(app, 'pj', 'Projecteur', 'Salle 1', { watts: 300, standbyWatts: 1 });
  await app.fleet.exec('pj', 'power', 'on', { user: 't' });
  const t0 = Math.floor(new Date('2026-11-10T10:00:00').getTime() / 1000 / 300) * 300 * 1000;
  for (let i = 0; i < 60; i++) app.energy.sample(t0 + i * 60_000); // 1 h, un relevé par minute
  app.energy.sample(t0 + 61 * 60_000); app.energy.flush();
  const rep = monthReport(app.db, app.fleet, '2026-11', new Date('2026-12-01'));
  const pj = rep.rows.find((r) => r.id === 'pj');
  assert.ok(pj, 'une ligne pour le projecteur');
  // résolution de 5 min : une tranche partielle compte en entier (≤ 300 W × 5 min = 0,025 kWh d'écart)
  assert.ok(Math.abs(pj.kwh - 0.3) <= 0.026, `0,3 kWh attendus (±1 tranche), obtenu ${pj.kwh}`);
});

test('filtrage par adresse : seul le réseau autorisé (VPN) passe', async () => {
  const { app } = makeApp();
  const srv = await serve(app); opened.push(srv);
  assert.equal((await srv.client().call('GET', '/api/health')).status, 200);
  kvSet(app.db, 'settings', { ...app.settings(), allowedCidrs: ['10.8.0.0/24'] });
  assert.equal((await srv.client().call('GET', '/api/health')).status, 403);
  kvSet(app.db, 'settings', { ...app.settings(), allowedCidrs: ['10.8.0.0/24', '127.0.0.0/8'] });
  assert.equal((await srv.client().call('GET', '/api/health')).status, 200);
});

test('un appareil éteint qui ne répond plus la nuit ne déclenche ni alerte ni acharnement', async () => {
  const { app } = makeApp();
  addSim(app, 'ecran', 'Écran', 'Z', { failing: true });
  app.fleet.desired.set('ecran', { power: 'off', ts: Date.now() - 3600_000 });
  for (let i = 0; i < 5; i++) await app.fleet.poll('ecran');
  assert.deepEqual(app.fleet.alerts(), [], 'écran éteint et injoignable : normal');
  app.fleet.desired.set('ecran', { power: 'on', ts: Date.now() - 3600_000 });
  assert.equal(app.fleet.alerts().length, 1, 'écran censé être allumé et injoignable : alerte');
});

test('rapports mensuels : écrits seuls en fin de mois, mois manqués rattrapés, jamais réécrits', async () => {
  const { app, dir } = makeApp();
  addSim(app, 'pj', 'Projecteur', 'Salle 1', { watts: 300 });
  const ins = app.db.prepare('INSERT INTO energy VALUES(?,?,?,?)');
  for (const day of ['2026-10-12T10:00:00', '2026-11-12T10:00:00']) ins.run(Math.floor(new Date(day) / 1000 / 300) * 300, 'pj', 300, 1);
  assert.deepEqual(ensureMonthlyReports(app.db, app.fleet, dir, 'Musée', new Date('2026-11-15T12:00:00')), ['2026-10']); // novembre n'est pas fini
  assert.deepEqual(ensureMonthlyReports(app.db, app.fleet, dir, 'Musée', new Date('2026-12-03T12:00:00')), ['2026-11']); // octobre existe déjà
  assert.deepEqual(ensureMonthlyReports(app.db, app.fleet, dir, 'Musée', new Date('2026-12-04T12:00:00')), []);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'rapports')).sort(), ['consommation-2026-10.csv', 'consommation-2026-10.pdf', 'consommation-2026-11.csv', 'consommation-2026-11.pdf']);
});
