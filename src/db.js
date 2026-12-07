import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, zone TEXT DEFAULT '',
  host TEXT DEFAULT '', port INTEGER, options TEXT DEFAULT '{}', sort INTEGER DEFAULT 0, enabled INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS scenes (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT DEFAULT 'custom', min_role TEXT DEFAULT 'regisseur',
  steps TEXT DEFAULT '[]', sort INTEGER DEFAULT 0, icon TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, display TEXT DEFAULT '',
  role TEXT NOT NULL, hash TEXT NOT NULL, disabled INTEGER DEFAULT 0, created INTEGER);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL, ip TEXT);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, user TEXT, role TEXT, ip TEXT,
  action TEXT NOT NULL, target TEXT, detail TEXT, ok INTEGER DEFAULT 1, hash TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS audit_ts ON audit(ts);
CREATE TABLE IF NOT EXISTS sched_log (key TEXT PRIMARY KEY, ts INTEGER, source TEXT);
CREATE TABLE IF NOT EXISTS energy (
  ts INTEGER NOT NULL, device_id TEXT NOT NULL, avg_w REAL, on_frac REAL, PRIMARY KEY (ts, device_id));
`;

export function openDb(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'cadence.db'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;');
  db.exec(SCHEMA);
  // migration : colonne « matériel présent » ajoutée après la première version
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'pin_idx')) db.exec('ALTER TABLE users ADD COLUMN pin_idx TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_pin ON users(pin_idx)');
  if (!db.prepare('PRAGMA table_info(devices)').all().some((c) => c.name === 'enabled')) db.exec('ALTER TABLE devices ADD COLUMN enabled INTEGER DEFAULT 1');
  return db;
}

export const kvGet = (db, key, dflt = null) => {
  const r = db.prepare('SELECT value FROM kv WHERE key=?').get(key);
  return r ? JSON.parse(r.value) : dflt;
};
export const kvSet = (db, key, val) =>
  db.prepare('INSERT INTO kv(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, JSON.stringify(val));

export const DEFAULT_SETTINGS = {
  siteName: 'Exposition',
  openLeadMin: 30,          // la scène d'ouverture démarre N min avant l'ouverture au public
  closeLagMin: 10,          // la scène de fermeture démarre N min après la fermeture
  openScene: 'ouverture',
  closeScene: 'fermeture',
  autoEnabled: true,
  safetyCloseTime: '23:45', // filet de sécurité : tout éteindre si encore allumé hors horaires
  volumePresets: { Muet: 0, Bas: 25, Normal: 45, Fort: 65 },
  pollSeconds: 30,
  offlineAlertAfter: 3,
  allowedCidrs: [],         // ex. ["10.8.0.0/24", "192.168.1.0/24"] ; vide = pas de filtrage
  sessionHours: 12,
  journalKeepMonths: 12,    // au-delà, le journal est archivé en CSV (dossier journal/) ; 0 = jamais
  alertMail: { enabled: false, smtp: { host: '', port: 25, secure: 'none', user: '', pass: '' }, from: '', to: [], delayMin: 5, repeatHours: 24 },
};
export const DEFAULT_CALENDAR = {
  weekly: {
    mon: null,
    tue: { open: '10:00', close: '18:00' }, wed: { open: '10:00', close: '18:00' },
    thu: { open: '10:00', close: '21:00', label: 'Nocturne' },
    fri: { open: '10:00', close: '18:00' }, sat: { open: '10:00', close: '18:00' }, sun: { open: '10:00', close: '18:00' },
  },
  exceptions: [],
};

export const getSettings = (db) => ({ ...DEFAULT_SETTINGS, ...kvGet(db, 'settings', {}) });
export const getCalendar = (db) => {
  const c = kvGet(db, 'calendar', null) || DEFAULT_CALENDAR;
  return { weekly: c.weekly || {}, exceptions: c.exceptions || [] };
};
