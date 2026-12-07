import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import crypto from 'node:crypto';
import { createApp } from './app.js';
import { ensureMonthlyReports } from './report.js';
import { ensureCert } from './tls.js';

const dataDir = path.resolve(process.env.CADENCE_DATA || process.env.REGIE_DATA || './data');
const port = Number(process.env.CADENCE_PORT || 8443);
const host = process.env.CADENCE_HOST || '0.0.0.0';
const insecure = process.env.CADENCE_INSECURE === '1'; // HTTP clair : essais en local uniquement
const log = (...a) => console.log(new Date().toISOString(), ...a);

// Un oubli ne doit jamais arrêter la régie : on journalise et on continue (le superviseur relance en dernier recours).
process.on('uncaughtException', (e) => console.error('[cadence] exception', e));
process.on('unhandledRejection', (e) => console.error('[cadence] promesse rejetée', e));

let tls = null;
if (!insecure) {
  try { tls = ensureCert(dataDir); } catch (e) { console.error('[cadence] impossible de préparer le certificat HTTPS (openssl absent ?)', e.message); process.exit(1); }
}
const app = createApp({ dataDir, certPath: tls?.certPath, secure: !insecure });
const { auth, fleet, scheduler, energy, audit, supervisor, notifier } = app;

if (auth.count() === 0) log('Premier démarrage : ouvrez l\'application et choisissez votre code à 6 chiffres — vous serez l\'administrateur.');

const server = insecure ? http.createServer(app.handler) : https.createServer({ key: tls.key, cert: tls.cert, minVersion: 'TLSv1.2' }, app.handler);
server.on('error', (e) => { console.error('[cadence] serveur', e.message); process.exit(1); });
server.listen(port, host, () => {
  log(`Cadence prêt sur ${insecure ? 'http' : 'https'}://${host}:${port}`);
  if (tls) log(`Empreinte SHA-256 du certificat (à comparer au premier accès d'un poste) : ${new crypto.X509Certificate(tls.cert).fingerprint256}`);
});

audit.write({ action: 'démarrage', detail: `Cadence ${process.env.npm_package_version || ''} · ${process.platform}` });

// ── boucles ──
const every = (ms, fn) => setInterval(() => { try { const p = fn(); p?.catch?.((e) => console.error('[cadence]', e)); } catch (e) { console.error('[cadence]', e); } }, ms);
const st = app.settings();
(async () => {
  await fleet.pollAll();
  setTimeout(() => scheduler.resumeAfterBoot(), 5000);
})();
every(st.pollSeconds * 1000, () => fleet.pollAll());
every(10_000, () => scheduler.tick());
every(60_000, () => fleet.enforce());
every(15_000, () => supervisor.tick());
every(60_000, () => notifier.tick());
every(6 * 3600_000, () => { const m = audit.rotate(dataDir, app.settings().journalKeepMonths); if (m.length) audit.write({ action: 'journal archivé', detail: m.join(', ') }); });
every(60_000, () => energy.sample());
every(3600_000, () => auth.purge());
every(3600_000, () => { energy.flush(); const m = ensureMonthlyReports(app.db, fleet, dataDir, app.settings().siteName); if (m.length) audit.write({ action: 'rapport mensuel', detail: `écrit pour ${m.join(', ')}` }); });
every(30_000, () => fs.writeFileSync(path.join(dataDir, 'heartbeat'), String(Date.now()))); // pour un contrôle extérieur

const stop = (sig) => { log(`arrêt (${sig})`); try { energy.flush(); audit.write({ action: 'arrêt', detail: sig }); } catch {} process.exit(0); };
process.on('SIGTERM', () => stop('SIGTERM'));
process.on('SIGINT', () => stop('SIGINT'));
