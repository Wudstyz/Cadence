import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { kvGet, kvSet } from './db.js';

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
  /**
   * Archive les mois entiers plus anciens que keepMonths dans <dossier>/journal/journal-AAAA-MM.csv (avec le maillon de
   * chaque ligne), puis les retire de la base. Le dernier maillon archivé sert d'ancre : la chaîne reste vérifiable.
   */
  rotate(dir, keepMonths = 12, now = new Date()) {
    if (!(keepMonths > 0)) return [];
    const cutoff = new Date(now.getFullYear(), now.getMonth() - keepMonths, 1).getTime();
    const rows = this.db.prepare('SELECT * FROM audit WHERE ts<? ORDER BY id').all(cutoff);
    if (!rows.length) return [];
    const out = path.join(dir, 'journal'); fs.mkdirSync(out, { recursive: true });
    const q = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    const byMonth = new Map();
    for (const r of rows) { const d = new Date(r.ts), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; if (!byMonth.has(k)) byMonth.set(k, []); byMonth.get(k).push(r); }
    for (const [k, list] of byMonth) {
      const f = path.join(out, `journal-${k}.csv`);
      const head = fs.existsSync(f) ? '' : '\ufeffid;date;utilisateur;profil;adresse;action;cible;detail;ok;maillon\r\n';
      fs.appendFileSync(f, head + list.map((r) => [r.id, new Date(r.ts).toISOString(), q(r.user), q(r.role), q(r.ip), q(r.action), q(r.target), q(r.detail), r.ok, r.hash].join(';')).join('\r\n') + '\r\n');
    }
    const last = rows.at(-1);
    this.db.exec('BEGIN');
    try { kvSet(this.db, 'auditAnchor', { hash: last.hash, id: last.id, ts: last.ts }); this.db.prepare('DELETE FROM audit WHERE id<=?').run(last.id); this.db.exec('COMMIT'); }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
    return [...byMonth.keys()];
  }
  /** Revérifie toute la chaîne. Renvoie { ok, count, brokenAt }. */
  verify() {
    let prev = kvGet(this.db, 'auditAnchor', { hash: '' }).hash, count = 0; // les lignes archivées sont représentées par leur dernier maillon
    for (const r of this.db.prepare('SELECT * FROM audit ORDER BY id').iterate()) {
      if (Audit.digest(prev, { ...r, ok: !!r.ok }) !== r.hash) return { ok: false, count, brokenAt: r.id };
      prev = r.hash; count++;
    }
    return { ok: true, count };
  }
}
