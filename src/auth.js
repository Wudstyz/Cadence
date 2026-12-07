import crypto from 'node:crypto';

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
const DUMMY = hashPassword('dummy-password-for-timing');

export class Auth {
  constructor(db, getSettings) {
    this.db = db; this.getSettings = getSettings; this.fails = new Map();
  }
  count() { return this.db.prepare('SELECT COUNT(*) n FROM users').get().n; }
  createUser({ username, display = '', role, password }) {
    if (!/^[a-z0-9._-]{2,32}$/i.test(username || '')) throw new Error('identifiant invalide (2 à 32 caractères : lettres, chiffres . _ -)');
    if (!ROLES[role]) throw new Error('profil inconnu');
    if (String(password || '').length < 8) throw new Error('mot de passe : 8 caractères minimum');
    this.db.prepare('INSERT INTO users(username,display,role,hash,created) VALUES(?,?,?,?,?)')
      .run(username.toLowerCase(), display || username, role, hashPassword(password), Date.now());
  }
  setPassword(username, password) {
    if (String(password || '').length < 8) throw new Error('mot de passe : 8 caractères minimum');
    const r = this.db.prepare('UPDATE users SET hash=? WHERE username=?').run(hashPassword(password), String(username).toLowerCase());
    if (!r.changes) throw new Error('utilisateur inconnu');
    this.db.prepare('DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE username=?)').run(String(username).toLowerCase());
  }
  listUsers() { return this.db.prepare('SELECT id,username,display,role,disabled,created FROM users ORDER BY username').all(); }

  /** Renvoie { token, user } ou lève une erreur (blocage après 5 échecs : 5 min). */
  login(username, password, ip) {
    const key = `${ip}|${String(username).toLowerCase()}`;
    const f = this.fails.get(key);
    if (f && f.until > Date.now()) throw Object.assign(new Error('trop d\'essais, réessayez dans quelques minutes'), { code: 429 });
    const u = this.db.prepare('SELECT * FROM users WHERE username=?').get(String(username).toLowerCase());
    const ok = verifyPassword(String(password ?? ''), u ? u.hash : DUMMY) && u && !u.disabled;
    if (!ok) {
      const n = (f?.n || 0) + 1;
      this.fails.set(key, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
      throw Object.assign(new Error('identifiant ou mot de passe incorrect'), { code: 401 });
    }
    this.fails.delete(key);
    const token = crypto.randomBytes(32).toString('base64url');
    const ttl = this.getSettings().sessionHours * 3600_000;
    this.db.prepare('INSERT INTO sessions(token,user_id,expires,ip) VALUES(?,?,?,?)').run(this.#h(token), u.id, Date.now() + ttl, ip);
    return { token, user: this.#pub(u), ttl };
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
