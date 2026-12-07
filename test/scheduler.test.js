import test from 'node:test';
import assert from 'node:assert/strict';
import { makeApp, addSim, addScene, setCalendar, idle } from './helpers.js';
import { DEFAULT_CALENDAR } from '../src/db.js';

function setup() {
  const { app } = makeApp();
  addSim(app, 'pj', 'Projecteur'); addSim(app, 'pc', 'PC');
  addScene(app, 'ouverture', 'Ouvrir', 'open', [{ targets: [{ all: true }], action: 'power', value: 'on' }]);
  addScene(app, 'fermeture', 'Fermer', 'close', [{ targets: [{ all: true }], action: 'power', value: 'off' }]);
  setCalendar(app, DEFAULT_CALENDAR);
  return app;
}
const launched = (app, name) => app.audit.list({ limit: 100 }).filter((r) => r.action === 'scène lancée' && r.target === name).length;
const t = (s) => new Date(`2026-12-08T${s}:00`); // mardi 10h–18h

test('ouvre une fois à l\'heure, jamais deux', async () => {
  const app = setup();
  app.scheduler.tick(t('09:00')); await idle(app);
  assert.equal(launched(app, 'Ouvrir'), 0);
  app.scheduler.tick(t('09:31')); await idle(app);
  app.scheduler.tick(t('09:32')); app.scheduler.tick(t('12:00')); await idle(app);
  assert.equal(launched(app, 'Ouvrir'), 1);
  assert.equal(app.fleet.get('pj').driver.target, 'on');
});

test('ferme après la fermeture, une seule fois', async () => {
  const app = setup();
  app.scheduler.tick(t('09:40')); await idle(app);
  app.scheduler.tick(t('18:05')); await idle(app);
  assert.equal(launched(app, 'Fermer'), 0);
  app.scheduler.tick(t('18:11')); await idle(app);
  app.scheduler.tick(t('18:30')); await idle(app);
  assert.equal(launched(app, 'Fermer'), 1);
  assert.equal(app.fleet.get('pj').driver.target, 'off');
});

test('coupure : redémarrage à 14 h → l\'ouverture manquée est rattrapée', async () => {
  const app = setup();
  app.scheduler.tick(t('14:00')); await idle(app);
  assert.equal(launched(app, 'Ouvrir'), 1);
});

test('redémarrage en pleine journée après ouverture : la scène est rejouée', async () => {
  const app = setup();
  app.scheduler.tick(t('10:00')); await idle(app);
  app.scheduler.now = () => t('11:00');
  assert.equal(app.scheduler.resumeAfterBoot(t('11:00')), true); await idle(app);
  assert.equal(launched(app, 'Ouvrir'), 2);
});

test('journée entièrement manquée : on n\'allume ni n\'éteint rien', async () => {
  const app = setup();
  app.scheduler.tick(t('20:00')); await idle(app);
  assert.equal(launched(app, 'Ouvrir') + launched(app, 'Fermer'), 0);
});

test('maintenance : le planning est suspendu', async () => {
  const app = setup();
  app.scheduler.setMode('maintenance');
  app.scheduler.tick(t('11:00')); await idle(app);
  assert.equal(launched(app, 'Ouvrir'), 0);
  app.scheduler.setMode('auto');
  app.scheduler.tick(t('11:00')); await idle(app);
  assert.equal(launched(app, 'Ouvrir'), 1);
});

test('« Ouvrir » à la main après la fermeture ne déclenche pas une fermeture immédiate', async () => {
  const app = setup();
  app.scheduler.tick(t('10:00')); await idle(app);
  app.scheduler.now = () => t('19:00');
  await app.scheduler.manualRun('ouverture', { user: 'agent1' });
  app.scheduler.tick(t('19:01')); await idle(app);
  assert.equal(launched(app, 'Fermer'), 0);
});

test('filet de sécurité : tout est éteint le soir si oublié', async () => {
  const app = setup();
  app.scheduler.tick(t('10:00')); await idle(app);
  // fermeture auto ratée (ex. mode maintenance oublié puis repris) → le filet agit après 23:45
  app.scheduler.mark('close:2026-12-08', 'test');
  app.scheduler.tick(t('23:50')); await idle(app);
  assert.equal(launched(app, 'Fermer'), 1);
  assert.equal(app.fleet.get('pc').driver.target, 'off');
});

test('relance automatique : un appareil qui ne suit pas l\'ordre est recommandé', async () => {
  const app = setup();
  app.scheduler.tick(t('10:00')); await idle(app);
  const sim = app.fleet.get('pj').driver;
  sim.target = 'off'; // le projecteur a « disjoncté »
  await app.fleet.pollAll();
  app.fleet.desired.get('pj').ts = Date.now() - 10 * 60_000;
  await app.fleet.enforce(); await new Promise((r) => setTimeout(r, 100));
  assert.equal(sim.target, 'on');
});
