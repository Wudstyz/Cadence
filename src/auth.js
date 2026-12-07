import crypto from 'node:crypto';
import { kvGet, kvSet } from './db.js';

export const ROLES = { agent: 1, regisseur: 2, technicien: 3 };
export const ROLE_LABELS = { agent: 'Agent', regisseur: 'Régisseur', technicien: 'Technicien' };
export const hasRole = (user, min) => !!user && ROLES[user.role] >= ROLES[min];

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${h.toString('hex')}`;
}
export function verifyPassword(pw, stored) {
  const [alg, s, h] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !s || !h) return false;
  const got = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 32, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(got, Buffer.from(h, 'hex'));
}
const DUMMY = hashPassword('000000-dummy');

/** Un code trop facile à deviner est refusé : chiffres tous identiques, suites (123456, 654321), motifs répétés. */
export function weakPin(pin) {
  if (/^(\d)\1{5}$/.test(pin)) return true;
  const d = [...pin].map(Number);
  if (d.every((x, i) => i === 0 || x === (d[i - 1] + 1) % 10) || d.every((x, i) => i === 0 || x === (d[i - 1] + 9) % 10)) return true;
  return /^(\d\d)\1\1$/.test(pin) || /^(\d\d\d)\1$/.test(pin) || ['112233', '445566', '778899', '123321'].includes(pin);
}
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'utilisateur';

export class Auth {
  constructor(db, getSettings) {
    this.db = db; this.getSettings = getSettings; this.fails = new Map(); this.pads = new Map();
    this.secret = kvGet(db, 'pinSecret', null);
    if (!this.secret) { this.secret = crypto.randomBytes(24).toString('hex'); kvSet(db, 'pinSecret', this.secret); }
  }
  count() { return this.db.prepare('SELECT COUNT(*) n FROM users').get().n; }
  #idx(pin) { return crypto.createHmac('sha256', this.secret).update(pin).digest('hex'); }
  #checkPin(pin) {
    if (!/^\d{6}$/.test(String(pin ?? ''))) throw new Error('le code doit comporter exactement 6 chiffres');
    if (weakPin(String(pin))) throw new Error('code trop facile à deviner (suite, chiffres répétés) : choisissez-en un autre');
  }
  /** Un code au hasard, sans être déjà pris ni trop simple. */
  generatePin() {
    for (;;) {
      const pin = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      if (!weakPin(pin) && !this.db.prepare('SELECT 1 FROM users WHERE pin_idx=?').get(this.#idx(pin))) return pin;
    }
  }
  /** Crée un compte : le code (6 chiffres) suffit à identifier la personne et son profil. Rend { username, pin }. */
  createUser({ display, role, pin, username }) {
    const name = String(display || username || '').trim();
    if (!name) throw new Error('nom requis');
    if (!ROLES[role]) throw new Error('profil inconnu');
    pin = pin ? String(pin) : this.generatePin();
    this.#checkPin(pin);
    let base = slug(username || name), u = base, i = 2;
    while (this.db.prepare('SELECT 1 FROM users WHERE username=?').get(u)) u = `${base}-${i++}`;
    try {
      this.db.prepare('INSERT INTO users(username,display,role,hash,pin_idx,created) VALUES(?,?,?,?,?,?)').run(u, name, role, hashPassword(pin), this.#idx(pin), Date.now());
    } catch (e) { throw new Error(/UNIQUE/.test(e.message) ? 'ce code est déjà attribué à quelqu\'un : choisissez-en un autre' : e.message); }
    return { username: u, pin };
  }
  setPin(username, pin) {
    const u = String(username).toLowerCase();
    pin = pin ? String(pin) : this.generatePin();
    this.#checkPin(pin);
    try {
      const r = this.db.prepare('UPDATE users SET hash=?, pin_idx=? WHERE username=?').run(hashPassword(pin), this.#idx(pin), u);
      if (!r.changes) throw new Error('utilisateur inconnu');
    } catch (e) { throw new Error(/UNIQUE/.test(e.message) ? 'ce code est déjà attribué à quelqu\'un : choisissez-en un autre' : e.message); }
    this.db.prepare('DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE username=?)').run(u);
    return { username: u, pin };
  }
  listUsers() { return this.db.prepare('SELECT id,username,display,role,disabled,created FROM users ORDER BY display').all(); }

  // ── clavier mélangé, à usage unique : les chiffres changent de place à chaque touche ──
  /** Prépare 6 dispositions (une par chiffre à saisir). Le client n'envoie que les POSITIONS touchées. */
  newKeypad() {
    const now = Date.now();
    for (const [k, v] of this.pads) if (v.exp < now) this.pads.delete(k);
    while (this.pads.size >= 500) this.pads.delete(this.pads.keys().next().value);
    const id = crypto.randomBytes(12).toString('base64url');
    const layouts = Array.from({ length: 6 }, () => {
      const d = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
      for (let i = 9; i > 0; i--) { const j = crypto.randomInt(0, i + 1); [d[i], d[j]] = [d[j], d[i]]; }
      return d;
    });
    this.pads.set(id, { layouts, exp: now + 180_000 });
    return { id, layouts, setup: this.count() === 0 };
  }
  #pinFromTaps(id, taps) {
    const pad = this.pads.get(String(id)); this.pads.delete(String(id));         // à usage unique
    if (!pad || pad.exp < Date.now()) throw Object.assign(new Error('clavier expiré, recommencez'), { code: 400 });
    if (!Array.isArray(taps) || taps.length !== 6 || taps.some((t) => !Number.isInteger(t) || t < 0 || t > 9)) throw Object.assign(new Error('saisie invalide'), { code: 400 });
    return taps.map((t, i) => pad.layouts[i][t]).join('');
  }

  #lock(ip) {
    const f = this.fails.get(ip);
    if (f && f.until > Date.now()) throw Object.assign(new Error('trop d\'essais, réessayez dans quelques minutes'), { code: 429 });
    return f;
  }
  #miss(ip, f) {
    const n = (f?.n || 0) + 1, locks = f?.locks || 0;
    // 5 erreurs : 5 minutes de blocage, puis 10, 20… (une heure au plus) — 1 million de codes ne se devinent pas à ce rythme
    if (n >= 5) this.fails.set(ip, { n: 0, locks: locks + 1, until: Date.now() + Math.min(60, 5 * 2 ** locks) * 60_000 });
    else this.fails.set(ip, { n, locks, until: 0 });
  }
  #session(u, ip) {
    const token = crypto.randomBytes(32).toString('base64url');
    const ttl = this.getSettings().sessionHours * 3600_000;
    this.db.prepare('INSERT INTO sessions(token,user_id,expires,ip) VALUES(?,?,?,?)').run(this.#h(token), u.id, Date.now() + ttl, ip);
    return { token, user: this.#pub(u), ttl };
  }

  /** Connexion par code. body = { keypad, taps }. Renvoie { token, user, ttl } (le profil découle du code). */
  login({ keypad, taps }, ip) { return this.#loginPin(this.#pinFromTaps(keypad, taps), ip); }
  #loginPin(pin, ip) {
    const f = this.#lock(ip);
    const u = this.db.prepare('SELECT * FROM users WHERE pin_idx=?').get(this.#idx(pin));
    const ok = u && !u.disabled && verifyPassword(pin, u.hash);
    if (!ok) { if (!u) verifyPassword(pin, DUMMY); this.#miss(ip, f); throw Object.assign(new Error('code incorrect'), { code: 401 }); }
    this.fails.delete(ip);
    return this.#session(u, ip);
  }
  /** Premier démarrage : la première personne qui choisit un code devient administrateur (profil technicien). */
  setupFirst({ display, keypad, taps, keypad2, taps2 }, ip) {
    if (this.count() > 0) throw Object.assign(new Error('l\'application est déjà configurée'), { code: 409 });
    const a = this.#pinFromTaps(keypad, taps), b = this.#pinFromTaps(keypad2, taps2);
    if (a !== b) throw Object.assign(new Error('les deux codes ne sont pas identiques'), { code: 400 });
    try { this.createUser({ display: display || 'Administrateur', role: 'technicien', pin: a }); } catch (e) { throw Object.assign(e, { code: 400 }); }
    return this.#loginPin(a, ip);
  }
  #h(t) { return crypto.createHash('sha256').update(t).digest('hex'); }
  #pub(u) { return { id: u.id, username: u.username, display: u.display, role: u.role }; }
  check(token) {
    if (!token) return null;
    const row = this.db.prepare(
      'SELECT s.expires, u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?').get(this.#h(token));
    if (!row || row.expires < Date.now() || row.disabled) return null;
    return this.#pub(row);
  }
  logout(token) { this.db.prepare('DELETE FROM sessions WHERE token=?').run(this.#h(token)); }
  purge() { this.db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()); }
}
