import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, kvGet, kvSet, getSettings, getCalendar, DEFAULT_SETTINGS } from './db.js';
import { Audit } from './audit.js';
import { Auth, hasRole, ROLES } from './auth.js';
import { Fleet } from './fleet.js';
import { SceneRunner } from './scenes.js';
import { Scheduler } from './scheduler.js';
import { Energy } from './energy.js';
import { TYPES, makeDriver } from './drivers/index.js';
import { PROFILES } from './profiles.js';
import { Supervisor } from './supervisor.js';
import { Notifier, sendMail } from './mailer.js';
import { planFor, startOfDay, addDays, upcoming, validateCalendar, toMin } from './calendar.js';
import { monthReport, reportCsv, reportPdf } from './report.js';

const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const STEP_ACTIONS = ['power', 'volume', 'mute', 'pause', 'resume', 'input', 'command', 'volumePreset', 'wait'];
const slug = /^[a-z0-9][a-z0-9_-]{0,39}$/;

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

function ipAllowed(ip, cidrs) {
  if (!cidrs?.length) return true;
  const v4 = (s) => s.split('.').reduce((a, b) => ((a << 8) | +b) >>> 0, 0);
  const x = ip.replace(/^::ffff:/, '');
  if (x === '::1') return true;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(x)) return false;
  return cidrs.some((c) => {
    const [base, bits = '32'] = c.split('/');
    const mask = +bits === 0 ? 0 : (~0 << (32 - +bits)) >>> 0;
    return (v4(x) & mask) === (v4(base) & mask);
  });
}

export function createApp({ dataDir, certPath = null, secure = true, supervisorDeps = {}, mailSend = sendMail }) {
  const db = openDb(dataDir);
  const settings = () => getSettings(db);
  const calendar = () => getCalendar(db);
  const audit = new Audit(db);
  const auth = new Auth(db, settings);
  const fleet = new Fleet({ db, audit, getSettings: settings });
  fleet.reload();
  const scenes = new SceneRunner({ db, fleet, audit, getSettings: settings });
  const scheduler = new Scheduler({ db, fleet, scenes, audit, getSettings: settings, getCalendar: calendar });
  const energy = new Energy({ db, fleet });
  const supervisor = new Supervisor({ db, fleet, audit, ...supervisorDeps });

  const allAlerts = () => [...fleet.alerts(), ...supervisor.alerts()];
  const notifier = new Notifier({ getSettings: settings, getAlerts: allAlerts, audit, send: mailSend });
  const pkg = JSON.parse(fs.readFileSync(path.join(PUB, '..', 'package.json'), 'utf8'));

  const actorOf = (ctx) => ({ user: ctx.user?.username, role: ctx.user?.role, ip: ctx.ip });

  // ───────────────────────── état envoyé aux tablettes ─────────────────────────
  function nextEvent(now) {
    const s = settings(), cal = calendar();
    const act = scheduler.plan(now);
    if (act && now < act.closePublic) return { kind: 'close', at: act.closePublic.getTime(), label: act.label };
    for (let i = 0; i < 400; i++) {
      const p = planFor(addDays(startOfDay(now), i), cal, s);
      if (p && p.openPublic > now) return { kind: 'open', at: p.openPublic.getTime(), label: p.label };
    }
    return null;
  }
  function state(user) {
    const now = new Date(), s = settings(), act = scheduler.plan(now), today = scheduler.todayPlan(now);
    const tech = hasRole(user, 'technicien');
    return {
      now: now.getTime(), site: s.siteName, mode: scheduler.mode(), autoEnabled: s.autoEnabled,
      open: act ? { openPublic: act.openPublic.getTime(), closePublic: act.closePublic.getTime(), label: act.label } : null,
      today: today ? { open: today.openPublic.getTime(), close: today.closePublic.getTime(), label: today.label } : null,
      next: nextEvent(now),
      devices: fleet.list(), zones: fleet.zones(),
      scenes: scenes.list().filter((x) => hasRole(user, x.minRole)).map((x) => ({ id: x.id, name: x.name, kind: x.kind, icon: x.icon, minRole: x.minRole, ...(tech ? { steps: x.steps } : {}) })),
      running: scenes.status(), alerts: allAlerts(), supervision: supervisor.summary(), presets: Object.keys(s.volumePresets || {}),
      user,
    };
  }

  // ───────────────────────── routes ─────────────────────────
  const R = []; // [method, regex, minRole|null, handler]
  const route = (m, p, role, fn) => R.push([m, new RegExp(`^${p.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), role, fn]);

  route('GET', '/api/health', null, () => ({ ok: true, time: Date.now(), uptime: Math.round(process.uptime()) }));
  route('GET', '/api/keypad', null, () => auth.newKeypad());
  route('POST', '/api/login', null, (c) => {
    try {
      const r = auth.login(c.body, c.ip);
      audit.write({ user: r.user.username, role: r.user.role, ip: c.ip, action: 'connexion' });
      c.setCookie = [r.token, r.ttl];
      return { user: r.user };
    } catch (e) {
      audit.write({ user: '?', ip: c.ip, action: 'connexion refusée', ok: false, detail: e.message });
      throw new HttpError(e.code || 401, e.message);
    }
  });
  // premier démarrage : la première personne qui choisit un code devient l'administrateur
  route('POST', '/api/setup', null, (c) => {
    try {
      const r = auth.setupFirst(c.body, c.ip);
      audit.write({ user: r.user.username, role: r.user.role, ip: c.ip, action: 'compte créé', target: r.user.username, detail: 'administrateur (premier démarrage)' });
      c.setCookie = [r.token, r.ttl];
      return { user: r.user };
    } catch (e) { throw new HttpError(e.code || 400, e.message); }
  });
  route('POST', '/api/logout', 'agent', (c) => { auth.logout(c.token); audit.write({ ...actorOf(c), action: 'déconnexion' }); c.setCookie = ['', 0]; return { ok: true }; });
  route('GET', '/api/me', 'agent', (c) => ({ user: c.user }));
  route('GET', '/api/state', 'agent', (c) => state(c.user));

  route('POST', '/api/scenes/cancel', 'regisseur', (c) => ({ ok: scenes.cancel(actorOf(c)) }));
  route('POST', '/api/scenes/:id/run', 'agent', (c) => {
    const sc = scenes.get(c.params.id);
    if (!hasRole(c.user, sc.minRole)) throw new HttpError(403, 'cette scène est réservée à un profil supérieur');
    scheduler.manualRun(sc.id, { ...actorOf(c), source: 'tablette' }).catch(() => {});
    return { started: true };
  });

  route('POST', '/api/devices/:id/cmd', 'regisseur', async (c) => {
    const { action, value } = c.body;
    if (action === 'command' && !hasRole(c.user, 'technicien')) throw new HttpError(403, 'commande réservée au technicien');
    try { await fleet.exec(c.params.id, action, value, actorOf(c)); } catch (e) { throw new HttpError(502, e.message); }
    return { ok: true };
  });
  // Commande groupée (zone, installation entière) : l'agent n'a que pause / reprise / niveaux sonores
  route('POST', '/api/bulk', 'agent', async (c) => {
    const { target = { all: true }, action, value } = c.body;
    const agentOk = ['pause', 'resume', 'volumePreset'].includes(action);
    if (!agentOk && !hasRole(c.user, 'regisseur')) throw new HttpError(403, 'action réservée au régisseur');
    const cap = action === 'volumePreset' ? 'volume' : action;
    const ids = fleet.targets(target, cap);
    const actor = { ...actorOf(c), source: 'tablette' };
    const fails = [];
    await Promise.all(ids.map(async (id) => {
      try {
        if (action === 'volumePreset') {
          const lvl = scenes.volumeLevel(fleet.get(id).def.options, value);
          if (lvl == null) throw new Error('niveau inconnu');
          await fleet.exec(id, 'volume', lvl, actor);
        } else await fleet.exec(id, action, value, actor);
      } catch (e) { fails.push(`${fleet.get(id).def.name} (${e.message})`); }
    }));
    return { ok: !fails.length, count: ids.length, failures: fails };
  });
  route('POST', '/api/mode', 'regisseur', (c) => {
    if (!['auto', 'maintenance'].includes(c.body.mode)) throw new HttpError(400, 'mode inconnu');
    scheduler.setMode(c.body.mode, actorOf(c)); return { ok: true };
  });

  route('GET', '/api/calendar', 'agent', () => ({ calendar: calendar(), upcoming: upcoming(new Date(), calendar(), 21), settings: { openLeadMin: settings().openLeadMin, closeLagMin: settings().closeLagMin } }));
  route('PUT', '/api/calendar', 'regisseur', (c) => {
    const cur = calendar(), inc = c.body;
    let next = cur;
    if (hasRole(c.user, 'technicien')) next = { weekly: inc.weekly ?? cur.weekly, exceptions: inc.exceptions ?? cur.exceptions };
    else next = { ...cur, exceptions: inc.exceptions ?? cur.exceptions };
    try { validateCalendar(next); } catch (e) { throw new HttpError(400, e.message); }
    kvSet(db, 'calendar', next);
    audit.write({ ...actorOf(c), action: 'calendrier modifié', detail: `${next.exceptions.length} exception(s)` });
    return { ok: true };
  });

  route('GET', '/api/audit', 'technicien', (c) => ({ rows: audit.list({ limit: Math.min(+c.url.searchParams.get('limit') || 200, 1000), offset: +c.url.searchParams.get('offset') || 0, q: c.url.searchParams.get('q') || '' }) }));
  route('GET', '/api/audit/verify', 'technicien', () => audit.verify());
  route('GET', '/api/audit.csv', 'technicien', (c) => {
    const rows = audit.list({ limit: 100000 });
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '﻿' + ['Date;Utilisateur;Profil;Adresse;Action;Cible;Détail;Résultat', ...rows.map((r) => [q(new Date(r.ts).toLocaleString('fr-FR')), q(r.user), q(r.role), q(r.ip), q(r.action), q(r.target), q(r.detail), r.ok ? 'ok' : 'ÉCHEC'].join(';'))].join('\r\n');
    return { raw: csv, type: 'text/csv; charset=utf-8', name: 'journal.csv' };
  });
  route('GET', '/api/report', 'regisseur', (c) => {
    const month = c.url.searchParams.get('month') || new Date().toISOString().slice(0, 7), fmt = c.url.searchParams.get('format') || 'json';
    energy.flush();
    let rep; try { rep = monthReport(db, fleet, month); } catch (e) { throw new HttpError(400, e.message); }
    if (fmt === 'csv') return { raw: reportCsv(rep), type: 'text/csv; charset=utf-8', name: `consommation-${month}.csv` };
    if (fmt === 'pdf') return { raw: reportPdf(rep, settings().siteName), type: 'application/pdf', name: `consommation-${month}.pdf` };
    return rep;
  });

  // ───── administration (technicien) ─────
  const T = 'technicien';
  // ── supervision : applications, relance d'appareil, « ping » de présence ──
  route('GET', '/api/heartbeat/:dev/:app', null, (c) => {
    const { dev, app: a } = c.params;
    if (!fleet.items.has(dev) || !supervisor.tokenOk(dev, a, c.url.searchParams.get('t'))) throw new HttpError(403, 'jeton invalide');
    supervisor.beat(dev, a); return { ok: true };
  });
  route('POST', '/api/devices/:id/restart', 'regisseur', async (c) => {
    try { return { ok: await supervisor.restartDevice(c.params.id, { ...actorOf(c), source: 'manuel' }, 'demande manuelle') }; } catch (e) { throw new HttpError(400, e.message); }
  });
  route('POST', '/api/devices/:id/apps/:app/:action', 'regisseur', async (c) => {
    try { return await supervisor.appAction(c.params.id, c.params.app, c.params.action, { ...actorOf(c), source: 'manuel' }); } catch (e) { throw new HttpError(400, e.message); }
  });
  route('GET', '/api/admin/heartbeats', T, () => {
    const out = [];
    for (const [id, it] of fleet.items) {
      const o = it.def.options;
      if (o.watchdog?.heartbeat) out.push({ device: id, name: it.def.name, app: '_device', label: 'appareil', token: supervisor.token(id, '_device') });
      for (const a of o.apps || []) if (a.check?.type === 'heartbeat') out.push({ device: id, name: it.def.name, app: a.id, label: a.name || a.id, token: supervisor.token(id, a.id) });
    }
    return out;
  });

  route('GET', '/api/admin/profiles', T, () => PROFILES);
  route('GET', '/api/admin/types', T, () => Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, { label: v.label, port: v.port }])));
  route('GET', '/api/admin/cert', T, () => {
    if (!certPath) return { https: false };
    const x = new crypto.X509Certificate(fs.readFileSync(certPath));
    return { https: true, fingerprint: x.fingerprint256, validTo: x.validTo, subjectAltName: x.subjectAltName };
  });
  // le mot de passe de messagerie ne ressort jamais du serveur
  const maskMail = (st) => ({ ...st, alertMail: { ...st.alertMail, smtp: { ...st.alertMail.smtp, pass: '', hasPass: !!st.alertMail.smtp?.pass } } });
  route('GET', '/api/admin/settings', T, () => maskMail(settings()));
  route('PUT', '/api/admin/settings', T, (c) => {
    const cur = settings(), next = { ...cur };
    for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in c.body) next[k] = c.body[k];
    if (c.body.alertMail) {
      const m = c.body.alertMail, smtp = { ...cur.alertMail.smtp, ...(m.smtp || {}) };
      if (!m.smtp?.pass) smtp.pass = m.smtp?.clearPass ? '' : cur.alertMail.smtp?.pass || '';
      delete smtp.hasPass; delete smtp.clearPass;
      next.alertMail = { ...cur.alertMail, ...m, smtp, to: [].concat(m.to ?? cur.alertMail.to).map((x) => String(x).trim()).filter(Boolean) };
    }
    kvSet(db, 'settings', next);
    audit.write({ ...actorOf(c), action: 'réglages modifiés' });
    return { ok: true };
  });
  route('POST', '/api/admin/alerts/test', T, async (c) => {
    const s = settings(), m = s.alertMail;
    try { await mailSend(m.smtp, { from: m.from, to: m.to, subject: `[Cadence] ${s.siteName} : message d'essai`, text: `Ceci est un message d'essai envoyé par Cadence (${s.siteName}).\nSi vous le recevez, les alertes par e-mail fonctionnent.` }); }
    catch (e) { audit.write({ ...actorOf(c), action: 'essai d\'alerte', detail: e.message, ok: false }); throw new HttpError(400, e.message); }
    audit.write({ ...actorOf(c), action: 'essai d\'alerte', detail: [].concat(m.to).join(', ') }); return { ok: true };
  });

  // ── à propos ──
  route('GET', '/api/about', 'agent', () => ({
    name: 'Cadence', version: pkg.version, tagline: 'Régie d\'exposition',
    author: 'Prestacom Audiovisuel', copyright: `© ${new Date().getFullYear() > 2026 ? '2026-' + new Date().getFullYear() : '2026'} Prestacom Audiovisuel. Tous droits réservés.`,
    license: 'Logiciel propriétaire conçu et développé par Prestacom Audiovisuel. Toute copie, diffusion, modification ou utilisation sans autorisation écrite de Prestacom Audiovisuel est interdite.',
    site: settings().siteName, node: process.version, platform: `${process.platform} ${process.arch}`, uptime: Math.round(process.uptime()), devices: fleet.items.size,
  }));

  // ── calendrier de secours des multiprises NETIO ──
  const DOWS = [['mon', 'Lundi'], ['tue', 'Mardi'], ['wed', 'Mercredi'], ['thu', 'Jeudi'], ['fri', 'Vendredi'], ['sat', 'Samedi'], ['sun', 'Dimanche']];
  const hm = (min) => { const m = ((min % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  function backupPlan() {
    const cal = calendar(), s = settings(), marks = kvGet(db, 'netioBackup', {});
    const weekly = DOWS.map(([k, label], i) => {
      const w = cal.weekly?.[k];
      if (!w) return { dow: k, label, closed: true };
      const on = toMin(w.open) - s.openLeadMin, off = toMin(w.close) + s.closeLagMin;
      return { dow: k, label, on: hm(on), off: hm(off), onDay: on < 0 ? DOWS[(i + 6) % 7][1] : label, offDay: off >= 1440 ? DOWS[(i + 1) % 7][1] : label };
    });
    const strips = [...fleet.items.values()].filter((it) => it.def.type === 'netio').map((it) => ({ id: it.def.id, name: it.def.name, zone: it.def.zone, host: it.def.host, port: it.def.port || 80, outlet: it.def.options.outlet ?? 1, online: it.state.online, power: it.state.power, armed: marks[it.def.id]?.armed ?? null, since: marks[it.def.id]?.ts || 0 }));
    return { weekly, exceptions: (cal.exceptions || []).length, strips, openLeadMin: s.openLeadMin, closeLagMin: s.closeLagMin };
  }
  route('GET', '/api/admin/backup', T, () => backupPlan());
  route('POST', '/api/admin/backup', T, async (c) => {
    const armed = !!c.body.armed, marks = kvGet(db, 'netioBackup', {}), results = [];
    const ids = (c.body.ids?.length ? c.body.ids : backupPlan().strips.map((x) => x.id)).filter((id) => fleet.items.get(id)?.def.type === 'netio');
    for (const id of ids) {
      try { await fleet.exec(id, 'command', armed ? 'backupOn' : 'backupOff', actorOf(c)); marks[id] = { armed, ts: Date.now() }; results.push({ id, ok: true }); }
      catch (e) { results.push({ id, ok: false, error: e.message }); }
    }
    kvSet(db, 'netioBackup', marks);
    return { results };
  });

  const devRow = (b, id) => {
    if (!slug.test(id)) throw new HttpError(400, 'identifiant : lettres minuscules, chiffres, - et _ (40 max)');
    if (!b.name?.trim()) throw new HttpError(400, 'nom obligatoire');
    if (!TYPES[b.type]) throw new HttpError(400, 'type d\'appareil inconnu');
    const options = typeof b.options === 'string' ? JSON.parse(b.options || '{}') : (b.options || {});
    return [id, b.name.trim(), b.type, (b.zone || '').trim(), (b.host || '').trim(), b.port ? +b.port : null, JSON.stringify(options), +b.sort || 0, b.enabled === false || b.enabled === 0 ? 0 : 1];
  };
  route('GET', '/api/admin/devices', T, () => db.prepare('SELECT * FROM devices ORDER BY sort,name').all().map((r) => ({ ...r, options: JSON.parse(r.options || '{}') })));
  route('POST', '/api/admin/devices', T, async (c) => {
    let row; try { row = devRow(c.body, c.body.id); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, 'options : JSON invalide'); }
    if (db.prepare('SELECT 1 FROM devices WHERE id=?').get(row[0])) throw new HttpError(409, 'cet identifiant existe déjà');
    db.prepare('INSERT INTO devices(id,name,type,zone,host,port,options,sort,enabled) VALUES(?,?,?,?,?,?,?,?,?)').run(...row);
    audit.write({ ...actorOf(c), action: 'appareil ajouté', target: row[1] });
    fleet.reload(); fleet.poll(row[0]).catch(() => {});
    return { ok: true };
  });
  route('PUT', '/api/admin/devices/:id', T, (c) => {
    let row; try { row = devRow(c.body, c.params.id); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, 'options : JSON invalide'); }
    const r = db.prepare('UPDATE devices SET name=?,type=?,zone=?,host=?,port=?,options=?,sort=?,enabled=? WHERE id=?').run(...row.slice(1), row[0]);
    if (!r.changes) throw new HttpError(404, 'appareil inconnu');
    audit.write({ ...actorOf(c), action: 'appareil modifié', target: row[1] });
    fleet.reload(); fleet.poll(row[0]).catch(() => {});
    return { ok: true };
  });
  route('DELETE', '/api/admin/devices/:id', T, (c) => {
    const r = db.prepare('DELETE FROM devices WHERE id=?').run(c.params.id);
    if (!r.changes) throw new HttpError(404, 'appareil inconnu');
    fleet.desired.delete(c.params.id); kvSet(db, 'desired', Object.fromEntries(fleet.desired));
    audit.write({ ...actorOf(c), action: 'appareil supprimé', target: c.params.id });
    fleet.reload(); return { ok: true };
  });


  // Matériel présent / absent : un appareil absent disparaît du sondage, des scènes, des alertes et des mesures,
  // mais reste déclaré — on le remet en un geste quand le kit revient.
  route('POST', '/api/admin/devices/:id/enabled', T, (c) => {
    const on = c.body.enabled ? 1 : 0;
    const r = db.prepare('UPDATE devices SET enabled=? WHERE id=?').run(on, c.params.id);
    if (!r.changes) throw new HttpError(404, 'appareil inconnu');
    audit.write({ ...actorOf(c), action: on ? 'matériel présent' : 'matériel absent', target: c.params.id });
    fleet.reload(); if (on) fleet.poll(c.params.id).catch(() => {});
    return { ok: true };
  });
  // Essai de connexion sur place (fonctionne même pour un appareil marqué absent)
  route('POST', '/api/admin/devices/:id/test', T, async (c) => {
    const r = db.prepare('SELECT * FROM devices WHERE id=?').get(c.params.id);
    if (!r) throw new HttpError(404, 'appareil inconnu');
    const def = { id: r.id, name: r.name, type: r.type, zone: r.zone, host: r.host, port: r.port, options: JSON.parse(r.options || '{}') };
    const t0 = Date.now();
    try {
      const st = await Promise.race([makeDriver(def).status(), new Promise((_, rej) => setTimeout(() => rej(new Error('délai dépassé (8 s)')), 8000))]);
      audit.write({ ...actorOf(c), action: 'test de connexion', target: r.name, detail: `réponse en ${Date.now() - t0} ms · ${st.power}` });
      return { ok: true, ms: Date.now() - t0, state: st };
    } catch (e) {
      audit.write({ ...actorOf(c), action: 'test de connexion', target: r.name, detail: e.message, ok: false });
      return { ok: false, error: e.message };
    }
  });
  // Configuration complète d'une exposition (appareils, scènes, calendrier, réglages) : à exporter / réimporter
  route('GET', '/api/admin/config', T, () => ({
    raw: JSON.stringify({ format: 'cadence-config', version: 1, exported: new Date().toISOString(), settings: maskMail(settings()), calendar: calendar(),
      devices: db.prepare('SELECT * FROM devices ORDER BY sort,name').all().map((d) => ({ ...d, options: JSON.parse(d.options || '{}') })), scenes: scenes.list() }, null, 2),
    type: 'application/json; charset=utf-8', name: 'cadence-configuration.json' }));
  route('POST', '/api/admin/config', T, (c) => {
    const b = c.body;
    if (b.format !== 'cadence-config') throw new HttpError(400, 'fichier de configuration Cadence attendu');
    const devs = (b.devices || []).map((d) => { try { return devRow(d, d.id); } catch (e) { throw new HttpError(400, `appareil « ${d.id} » : ${e.message}`); } });
    const scs = (b.scenes || []).map((s) => sceneRow(s, s.id));
    if (b.calendar) validateCalendar(b.calendar);
    db.exec('BEGIN');
    try {
      if (c.url.searchParams.get('mode') === 'replace') { db.exec('DELETE FROM devices; DELETE FROM scenes;'); }
      for (const r of devs) db.prepare('INSERT OR REPLACE INTO devices(id,name,type,zone,host,port,options,sort,enabled) VALUES(?,?,?,?,?,?,?,?,?)').run(...r);
      for (const r of scs) db.prepare('INSERT OR REPLACE INTO scenes(id,name,kind,min_role,steps,sort,icon) VALUES(?,?,?,?,?,?,?)').run(...r);
      if (b.calendar) kvSet(db, 'calendar', b.calendar);
      if (b.settings) { const next = { ...settings() }; for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in b.settings) next[k] = b.settings[k]; kvSet(db, 'settings', next); }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit.write({ ...actorOf(c), action: 'configuration importée', detail: `${devs.length} appareil(s), ${scs.length} scène(s)` });
    fleet.reload(); fleet.pollAll().catch(() => {});
    return { ok: true, devices: devs.length, scenes: scs.length };
  });

  const sceneRow = (b, id) => {
    if (!slug.test(id)) throw new HttpError(400, 'identifiant de scène invalide');
    if (!b.name?.trim()) throw new HttpError(400, 'nom obligatoire');
    if (!['open', 'close', 'maintenance', 'custom'].includes(b.kind || 'custom')) throw new HttpError(400, 'type de scène inconnu');
    if (!ROLES[b.minRole || 'regisseur']) throw new HttpError(400, 'profil minimal inconnu');
    const steps = typeof b.steps === 'string' ? JSON.parse(b.steps) : b.steps;
    if (!Array.isArray(steps)) throw new HttpError(400, 'étapes : tableau attendu');
    for (const st of steps) if (!STEP_ACTIONS.includes(st.action)) throw new HttpError(400, `action inconnue : ${st.action}`);
    return [id, b.name.trim(), b.kind || 'custom', b.minRole || 'regisseur', JSON.stringify(steps), +b.sort || 0, b.icon || ''];
  };
  route('GET', '/api/admin/scenes', T, () => scenes.list());
  route('PUT', '/api/admin/scenes/:id', T, (c) => {
    let row; try { row = sceneRow(c.body, c.params.id); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, 'étapes : JSON invalide'); }
    db.prepare(`INSERT INTO scenes(id,name,kind,min_role,steps,sort,icon) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,kind=excluded.kind,min_role=excluded.min_role,steps=excluded.steps,sort=excluded.sort,icon=excluded.icon`).run(...row);
    audit.write({ ...actorOf(c), action: 'scène enregistrée', target: row[1] });
    return { ok: true };
  });
  route('DELETE', '/api/admin/scenes/:id', T, (c) => {
    db.prepare('DELETE FROM scenes WHERE id=?').run(c.params.id);
    audit.write({ ...actorOf(c), action: 'scène supprimée', target: c.params.id }); return { ok: true };
  });

  route('GET', '/api/admin/users', T, () => auth.listUsers());
  route('POST', '/api/admin/users', T, (c) => {
    let r; try { r = auth.createUser({ display: c.body.display, role: c.body.role, pin: c.body.pin }); } catch (e) { throw new HttpError(400, e.message); }
    audit.write({ ...actorOf(c), action: 'compte créé', target: r.username, detail: c.body.role });
    return { ok: true, username: r.username, pin: r.pin };
  });
  route('PUT', '/api/admin/users/:username', T, (c) => {
    const u = c.params.username.toLowerCase();
    let newPin = null;
    if (c.body.pin !== undefined || c.body.resetPin) { try { newPin = auth.setPin(u, c.body.pin || undefined).pin; } catch (e) { throw new HttpError(400, e.message); } }
    if (c.body.role || c.body.disabled !== undefined || c.body.display !== undefined) {
      if (u === c.user.username && (c.body.disabled || (c.body.role && c.body.role !== 'technicien'))) throw new HttpError(400, 'vous ne pouvez pas retirer vos propres droits');
      const cur = db.prepare('SELECT * FROM users WHERE username=?').get(u);
      if (!cur) throw new HttpError(404, 'utilisateur inconnu');
      db.prepare('UPDATE users SET role=?,disabled=?,display=? WHERE username=?').run(c.body.role && ROLES[c.body.role] ? c.body.role : cur.role, c.body.disabled === undefined ? cur.disabled : +!!c.body.disabled, c.body.display ?? cur.display, u);
      if (c.body.disabled) db.prepare('DELETE FROM sessions WHERE user_id=?').run(cur.id);
    }
    audit.write({ ...actorOf(c), action: 'compte modifié', target: u, detail: newPin ? 'nouveau code' : '' }); return { ok: true, ...(newPin ? { pin: newPin } : {}) };
  });

  // ───────────────────────── traitement HTTP ─────────────────────────
  const readBody = (req) => new Promise((res, rej) => {
    const chunks = []; let n = 0;
    req.on('data', (d) => { n += d.length; if (n > 512 * 1024) { rej(new HttpError(413, 'requête trop grande')); req.destroy(); } else chunks.push(d); });
    req.on('end', () => { try { res(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { rej(new HttpError(400, 'JSON invalide')); } });
    req.on('error', rej);
  });
  const cookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).map((p) => p.split('=')).find(([k]) => k === name)?.[1];

  async function handler(req, res) {
    const ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    const headers = {
      'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store',
      'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
      ...(secure ? { 'strict-transport-security': 'max-age=31536000' } : {}),
    };
    const send = (code, body, extra = {}) => { res.writeHead(code, { ...headers, ...extra }); res.end(body); };
    const json = (code, obj, extra) => send(code, JSON.stringify(obj), { 'content-type': 'application/json; charset=utf-8', ...extra });
    try {
      if (!ipAllowed(ip, settings().allowedCidrs)) return json(403, { error: 'adresse non autorisée' });
      const url = new URL(req.url, 'http://cadence');
      if (!url.pathname.startsWith('/api/')) {
        if (url.pathname === '/cert.pem' && certPath) return send(200, fs.readFileSync(certPath), { 'content-type': 'application/x-pem-file', 'content-disposition': 'attachment; filename="cadence.pem"' });
        let f = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const full = path.join(PUB, path.normalize(f));
        if (!full.startsWith(PUB + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return send(404, 'introuvable', { 'content-type': 'text/plain; charset=utf-8' });
        return send(200, fs.readFileSync(full), { 'content-type': MIME[path.extname(full)] || 'application/octet-stream' });
      }
      const r = R.find(([m, re]) => m === req.method && re.test(url.pathname));
      if (!r) return json(404, { error: 'route inconnue' });
      const [, re, role, fn] = r;
      const token = cookie(req, 'cadence_sid');
      const user = auth.check(token);
      if (role && !user) return json(401, { error: 'connexion requise' });
      if (role && !hasRole(user, role)) return json(403, { error: 'droits insuffisants' });
      if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'cadence') return json(403, { error: 'en-tête manquant' });
      const ctx = { req, url, ip, user, token, params: re.exec(url.pathname).groups || {}, body: req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req) };
      const out = await fn(ctx);
      const extra = {};
      if (ctx.setCookie) extra['set-cookie'] = `cadence_sid=${ctx.setCookie[0]}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(ctx.setCookie[1] / 1000)}${secure ? '; Secure' : ''}`;
      if (out?.raw !== undefined) return send(200, out.raw, { 'content-type': out.type, 'content-disposition': `attachment; filename="${out.name}"`, ...extra });
      return json(200, out, extra);
    } catch (e) {
      if (!(e instanceof HttpError)) console.error('[cadence] erreur', e);
      return json(e.code || 500, { error: e instanceof HttpError ? e.message : 'erreur interne' });
    }
  }

  return { db, audit, auth, fleet, scenes, scheduler, energy, supervisor, notifier, handler, settings, calendar };
}
