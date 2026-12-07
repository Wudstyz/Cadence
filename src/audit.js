import crypto from 'node:crypto';

/** Journal nominatif, chaîné par hachage : toute modification a posteriori est détectable. */
export class Audit {
  constructor(db) {
    this.db = db;
    this.last = db.prepare('SELECT hash FROM audit ORDER BY id DESC LIMIT 1').get()?.hash || '';
    this.ins = db.prepare('INSERT INTO audit(ts,user,role,ip,action,target,detail,ok,hash) VALUES(?,?,?,?,?,?,?,?,?)');
  }
  static digest(prev, r) {
    return crypto.createHash('sha256')
      .update([prev, r.ts, r.user ?? '', r.role ?? '', r.ip ?? '', r.action, r.target ?? '', r.detail ?? '', r.ok ? 1 : 0].join('\u0001'))
      .digest('hex');
  }
  write({ user, source, role = '', ip = '', action, target = '', detail = '', ok = true }) {
    user = user || source || 'système'; // les actions du planning ou de l'auto-réparation portent leur origine
    const r = { ts: Date.now(), user, role, ip, action, target, detail: String(detail).slice(0, 500), ok };
    const hash = Audit.digest(this.last, r);
    this.ins.run(r.ts, r.user, r.role, r.ip, r.action, r.target, r.detail, ok ? 1 : 0, hash);
    this.last = hash;
  }
  list({ limit = 200, offset = 0, q = '', from = 0, to = Infinity } = {}) {
    const like = `%${q}%`;
    return this.db.prepare(
      `SELECT * FROM audit WHERE ts>=? AND ts<=? AND (?='' OR user LIKE ? OR action LIKE ? OR target LIKE ? OR detail LIKE ?)
       ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(from, Number.isFinite(to) ? to : 9e15, q, like, like, like, like, limit, offset);
  }
  /** Revérifie toute la chaîne. Renvoie { ok, count, brokenAt }. */
  verify() {
    let prev = '', count = 0;
    for (const r of this.db.prepare('SELECT * FROM audit ORDER BY id').iterate()) {
      if (Audit.digest(prev, { ...r, ok: !!r.ok }) !== r.hash) return { ok: false, count, brokenAt: r.id };
      prev = r.hash; count++;
    }
    return { ok: true, count };
  }
}
