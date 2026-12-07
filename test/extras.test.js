import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { makeApp, addSim, serve, pinLogin, setCalendar } from './helpers.js';
import { sendMail, Notifier } from '../src/mailer.js';
import { kvSet, DEFAULT_CALENDAR } from '../src/db.js';

const opened = [];
after(() => opened.forEach((s) => { s.closeAllConnections?.(); s.close(); }));

/** Faux serveur de messagerie : enregistre les messages reçus. */
function fakeSmtp({ auth = false } = {}) {
  const mails = [];
  const srv = net.createServer((s) => {
    let data = false, buf = '', cur = { rcpt: [] }, step = 0;
    s.write('220 faux ESMTP\r\n');
    s.on('data', (d) => {
      buf += d.toString();
      if (data) { const i = buf.indexOf('\r\n.\r\n'); if (i < 0) return; cur.body = buf.slice(0, i); buf = buf.slice(i + 5); data = false; mails.push(cur); cur = { rcpt: [] }; s.write('250 OK\r\n'); }
      let i; while (!data && (i = buf.indexOf('\r\n')) >= 0) {
        const l = buf.slice(0, i); buf = buf.slice(i + 2);
        if (step === 1) { cur.user = Buffer.from(l, 'base64').toString(); step = 2; s.write('334 UGFzc3dvcmQ6\r\n'); continue; }
        if (step === 2) { step = 0; const ok = Buffer.from(l, 'base64').toString() === 'secret'; s.write(ok ? '235 OK\r\n' : '535 identifiants refusés\r\n'); continue; }
        if (/^EHLO/.test(l)) s.write('250-faux\r\n250 AUTH LOGIN\r\n');
        else if (/^AUTH LOGIN/.test(l)) { step = 1; s.write('334 VXNlcm5hbWU6\r\n'); }
        else if (/^MAIL FROM/.test(l)) { if (auth && !cur.user) s.write('530 authentification requise\r\n'); else { cur.from = l; s.write('250 OK\r\n'); } }
        else if (/^RCPT TO/.test(l)) { cur.rcpt.push(l.slice(9, -1)); s.write('250 OK\r\n'); }
        else if (l === 'DATA') { data = true; s.write('354 go\r\n'); }
        else if (l === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
      }
    });
  });
  opened.push(srv);
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ port: srv.address().port, mails })));
}

test('messagerie : envoi SMTP (accents, plusieurs destinataires, identifiants) et erreurs lisibles', async () => {
  const S = await fakeSmtp({ auth: true });
  const smtp = { host: '127.0.0.1', port: S.port, secure: 'none', user: 'cadence', pass: 'secret' };
  await sendMail(smtp, { from: 'cadence@musee.fr', to: ['a@musee.fr', 'b@musee.fr'], subject: 'Écran éteint', text: 'Ligne 1\n.ligne commençant par un point\nFin' });
  assert.deepEqual(S.mails[0].rcpt, ['a@musee.fr', 'b@musee.fr']);
  assert.match(S.mails[0].body, /Subject: =\?UTF-8\?B\?/);
  assert.ok(S.mails[0].body.includes('\r\n..ligne commençant par un point\r\n'));
  await assert.rejects(sendMail({ ...smtp, pass: 'faux' }, { from: 'c@m.fr', to: ['a@m.fr'], subject: 's', text: 't' }), /identifiants refusés/);
  await assert.rejects(sendMail({ ...smtp, user: '' }, { from: 'c@m.fr', to: ['a@m.fr'], subject: 's', text: 't' }), /authentification requise/);
  await assert.rejects(sendMail({ host: '' }, { from: 'c@m.fr', to: ['a@m.fr'], subject: 's', text: 't' }), /non configurée/);
});

test('alertes : un problème qui dure est signalé une fois, rappelé, puis son retour à la normale est annoncé', async () => {
  const sent = []; let alerts = [];
  const cfg = { siteName: 'Musée', alertMail: { enabled: true, smtp: { host: 'x' }, from: 'c@m.fr', to: ['r@m.fr'], delayMin: 5, repeatHours: 24 } };
  const n = new Notifier({ getSettings: () => cfg, getAlerts: () => alerts, audit: { write() {} }, send: async (_s, m) => { sent.push(m); } });
  const t0 = 1_800_000_000_000, min = 60_000;
  alerts = [{ id: 'pj', name: 'Projecteur', level: 'erreur', text: 'injoignable : muet' }];
  await n.tick(t0); await n.tick(t0 + 4 * min);
  assert.equal(sent.length, 0, 'pas d\'alerte pour une coupure brève');
  await n.tick(t0 + 6 * min);
  assert.equal(sent.length, 1); assert.match(sent[0].subject, /Projecteur — injoignable/);
  await n.tick(t0 + 60 * min);
  assert.equal(sent.length, 1, 'pas de répétition avant le délai de rappel');
  await n.tick(t0 + 25 * 60 * min);
  assert.equal(sent.length, 2, 'rappel après 24 h');
  alerts = [];
  await n.tick(t0 + 26 * 60 * min);
  assert.equal(sent.length, 3); assert.match(sent[2].subject, /retour à la normale/);
  // problème réglé avant le délai : aucun message
  alerts = [{ id: 'pc', name: 'PC', level: 'attention', text: 'x' }]; await n.tick(t0 + 30 * 60 * min); alerts = []; await n.tick(t0 + 30 * 60 * min + 2 * min);
  assert.equal(sent.length, 3);
  cfg.alertMail.enabled = false; alerts = [{ id: 'pj', name: 'P', text: 'y' }]; await n.tick(t0 + 99 * 60 * min); await n.tick(t0 + 199 * 60 * min);
  assert.equal(sent.length, 3, 'désactivé : rien ne part');
});

test('alertes : réglages par l\'API — le mot de passe ne ressort jamais, message d\'essai', async () => {
  const mails = [];
  const { createApp } = await import('../src/app.js');
  const dir = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'cadence-x-'));
  const app = createApp({ dataDir: dir, secure: false, mailSend: async (smtp, m) => { if (!smtp.host) throw new Error('messagerie non configurée'); mails.push({ smtp, m }); } });
  app.auth.createUser({ display: 'T', role: 'technicien', pin: '158276' });
  const srv = await serve(app); opened.push(srv);
  const { c } = await pinLogin(srv, '158276');
  assert.equal((await c.call('POST', '/api/admin/alerts/test')).status, 400);
  await c.call('PUT', '/api/admin/settings', { alertMail: { enabled: true, from: 'c@m.fr', to: ['r@m.fr', ' '], smtp: { host: '10.0.0.9', port: 25, secure: 'none', user: 'u', pass: 'motsecret' } } });
  const got = (await c.call('GET', '/api/admin/settings')).json;
  assert.equal(got.alertMail.smtp.pass, ''); assert.equal(got.alertMail.smtp.hasPass, true); assert.deepEqual(got.alertMail.to, ['r@m.fr']);
  assert.ok(!(await c.call('GET', '/api/admin/config')).text.includes('motsecret'), 'absent de l\'export');
  await c.call('PUT', '/api/admin/settings', { alertMail: { delayMin: 2, smtp: { host: '10.0.0.9' } } });   // sans mot de passe : l'ancien est conservé
  assert.equal((await c.call('POST', '/api/admin/alerts/test')).status, 200);
  assert.equal(mails[0].smtp.pass, 'motsecret'); assert.match(mails[0].m.subject, /essai/);
});

test('journal : archivage des vieux mois en CSV, la chaîne reste vérifiable et toute altération est détectée', async () => {
  const { app, dir } = makeApp();
  const A = app.audit;
  const real = Date.now;
  const at = (iso, fn) => { Date.now = () => new Date(iso).getTime(); try { fn(); } finally { Date.now = real; } };
  at('2025-09-10T10:00:00', () => { A.write({ user: 'a', action: 'vieux 1' }); A.write({ user: 'a', action: 'vieux; avec "guillemets"' }); });
  at('2025-10-03T10:00:00', () => A.write({ user: 'b', action: 'vieux 3' }));
  at('2026-11-20T10:00:00', () => A.write({ user: 'c', action: 'récent' }));
  assert.equal(A.verify().ok, true);
  const months = A.rotate(dir, 12, new Date('2026-12-07T12:00:00'));
  assert.deepEqual(months, ['2025-09', '2025-10']);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'journal')).sort(), ['journal-2025-09.csv', 'journal-2025-10.csv']);
  const csv = fs.readFileSync(path.join(dir, 'journal', 'journal-2025-09.csv'), 'utf8');
  assert.ok(csv.includes('"vieux; avec ""guillemets"""')); assert.equal(csv.trim().split('\r\n').length, 3);
  assert.deepEqual(A.list({ limit: 10 }).map((r) => r.action), ['récent']);
  const v = A.verify(); assert.equal(v.ok, true); assert.equal(v.count, 1);
  A.write({ user: 'd', action: 'après archivage' });
  assert.equal(A.verify().ok, true);
  assert.deepEqual(A.rotate(dir, 12, new Date('2026-12-07T12:00:00')), [], 'rien à refaire');
  assert.deepEqual(A.rotate(dir, 0, new Date('2030-01-01')), [], '0 = jamais d\'archivage');
  app.db.prepare("UPDATE audit SET detail='trafiqué' WHERE action='récent'").run();
  assert.equal(A.verify().ok, false);
});

test('secours NETIO : horaires à saisir (avance, retard, après minuit), armement de toutes les prises, à propos', async () => {
  const { app } = makeApp();
  const seen = [];
  const strip = http.createServer((req, res) => { if (req.method === 'POST') { let b = ''; req.on('data', (x) => b += x); req.on('end', () => { seen.push(JSON.parse(b).Outputs[0]); res.end('{}'); }); } else res.end(JSON.stringify({ Outputs: [{ ID: 1, State: 1 }, { ID: 2, State: 1 }] })); });
  opened.push(strip); await new Promise((r) => strip.listen(0, '127.0.0.1', r));
  const add = (id, outlet) => app.db.prepare('INSERT INTO devices(id,name,type,zone,host,port,options,sort) VALUES(?,?,?,?,?,?,?,0)').run(id, id, 'netio', 'Tech', '127.0.0.1', strip.address().port, JSON.stringify({ outlet }));
  add('prise-1', 1); add('prise-2', 2); addSim(app, 'pj', 'Projecteur');
  app.fleet.reload();
  setCalendar(app, { weekly: { tue: { open: '10:00', close: '18:00' }, fri: { open: '10:00', close: '26:00' }, sat: { open: '00:10', close: '18:00' } }, exceptions: [{ date: '2026-12-25', closed: true }] });
  app.auth.createUser({ display: 'T', role: 'technicien', pin: '158276' }); app.auth.createUser({ display: 'A', role: 'agent', pin: '482915' });
  const srv = await serve(app); opened.push(srv);
  const tc = (await pinLogin(srv, '158276')).c, ag = (await pinLogin(srv, '482915')).c;
  assert.equal((await ag.call('GET', '/api/admin/backup')).status, 403);
  const b = (await tc.call('GET', '/api/admin/backup')).json;
  const day = (k) => b.weekly.find((d) => d.dow === k);
  assert.equal(day('mon').closed, true);
  assert.deepEqual([day('tue').on, day('tue').off], ['09:30', '18:10']);
  assert.deepEqual([day('fri').off, day('fri').offDay], ['02:10', 'Samedi']);           // fermeture à 2 h du matin
  assert.deepEqual([day('sat').on, day('sat').onDay], ['23:40', 'Vendredi']);            // allumage la veille
  assert.equal(b.exceptions, 1); assert.deepEqual(b.strips.map((x) => [x.id, x.outlet, x.armed]), [['prise-1', 1, null], ['prise-2', 2, null]]);
  const r = (await tc.call('POST', '/api/admin/backup', { armed: true })).json;
  assert.ok(r.results.every((x) => x.ok)); assert.deepEqual(seen, [{ ID: 1, Action: 21 }, { ID: 2, Action: 21 }]);
  await tc.call('POST', '/api/admin/backup', { armed: false, ids: ['prise-2', 'pj'] });   // « pj » n'est pas une multiprise : ignoré
  assert.deepEqual(seen.at(-1), { ID: 2, Action: 20 }); assert.equal(seen.length, 3);
  assert.deepEqual((await tc.call('GET', '/api/admin/backup')).json.strips.map((x) => x.armed), [true, false]);
  const about = (await ag.call('GET', '/api/about')).json;
  assert.equal(about.author, 'Prestacom Audiovisuel'); assert.match(about.license, /propriétaire/); assert.match(about.copyright, /Prestacom Audiovisuel\. Tous droits réservés/);
  assert.equal(about.version, JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version);
});
