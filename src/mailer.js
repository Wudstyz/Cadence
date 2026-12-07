import net from 'node:net';
import tls from 'node:tls';
import os from 'node:os';

/**
 * Envoi d'e-mails par SMTP, sans dépendance. secure : 'none' (port 25, relais local), 'starttls' (587), 'tls' (465).
 * Authentification LOGIN si user est renseigné. Pensé pour un relais de messagerie du réseau local ou de l'établissement.
 */
export function sendMail({ host, port, secure = 'none', user, pass, rejectUnauthorized = true }, { from, to, subject, text }, timeout = 15000) {
  const rcpt = [].concat(to).filter(Boolean);
  if (!host || !from || !rcpt.length) return Promise.reject(new Error('messagerie non configurée (serveur, expéditeur, destinataires)'));
  port = port || (secure === 'tls' ? 465 : secure === 'starttls' ? 587 : 25);
  const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
  const clean = (s) => String(s).replace(/[\r\n]+/g, ' ');
  return new Promise((resolve, reject) => {
    let sock = secure === 'tls' ? tls.connect({ host, port, servername: host, rejectUnauthorized }) : net.connect({ host, port });
    let buf = '', waiter = null, done = false;
    const fail = (e) => { if (done) return; done = true; try { sock.destroy(); } catch {} reject(e instanceof Error ? e : new Error(String(e))); };
    const timer = setTimeout(() => fail(new Error('serveur de messagerie : délai dépassé')), timeout);
    const onData = (d) => {
      buf += d.toString('utf8');
      for (;;) {
        const m = /^(?:\d{3}-[^\n]*\n)*(\d{3}) [^\n]*\n/.exec(buf);   // réponse complète (multi-lignes comprises)
        if (!m || !waiter) return;
        const reply = m[0]; buf = buf.slice(reply.length);
        const w = waiter; waiter = null; w(Number(m[1]), reply.trim());
      }
    };
    const bind = () => { sock.on('data', onData); sock.on('error', fail); sock.on('close', () => fail(new Error('connexion fermée par le serveur de messagerie'))); };
    bind();
    const expect = (codes) => new Promise((res, rej) => { waiter = (code, reply) => (codes.includes(code) ? res(reply) : rej(new Error(`serveur de messagerie : ${reply.split('\n').pop()}`))); onData(''); });
    const cmd = (line, codes) => { sock.write(line + '\r\n'); return expect(codes); };
    (async () => {
      await expect([220]);
      const name = os.hostname() || 'cadence';
      let caps = await cmd(`EHLO ${name}`, [250]);
      if (secure === 'starttls') {
        if (!/STARTTLS/i.test(caps)) throw new Error('le serveur de messagerie ne propose pas STARTTLS');
        await cmd('STARTTLS', [220]);
        sock.removeAllListeners();
        sock = tls.connect({ socket: sock, servername: host, rejectUnauthorized });
        await new Promise((r, j) => { sock.once('secureConnect', r); sock.once('error', j); });
        bind();
        caps = await cmd(`EHLO ${name}`, [250]);
      }
      if (user) { await cmd('AUTH LOGIN', [334]); await cmd(b64(user), [334]); await cmd(b64(pass || ''), [235]); }
      await cmd(`MAIL FROM:<${clean(from)}>`, [250]);
      for (const r of rcpt) await cmd(`RCPT TO:<${clean(r)}>`, [250, 251]);
      await cmd('DATA', [354]);
      const body = String(text).replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
      const msg = [`From: Cadence <${clean(from)}>`, `To: ${rcpt.map(clean).join(', ')}`, `Subject: =?UTF-8?B?${b64(clean(subject))}?=`, `Date: ${new Date().toUTCString()}`,
        `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@${name}>`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: 8bit', '', body].join('\r\n');
      await cmd(msg + '\r\n.', [250]);
      sock.write('QUIT\r\n');
      done = true; clearTimeout(timer); sock.end(); resolve({ ok: true });
    })().catch((e) => { clearTimeout(timer); fail(e); });
  });
}

/**
 * Alertes par e-mail : un problème qui dure plus de delayMin minutes est signalé une fois (puis rappelé toutes les
 * repeatHours heures tant qu'il dure) ; son retour à la normale aussi. Plusieurs alertes simultanées = un seul message.
 */
export class Notifier {
  constructor({ getSettings, getAlerts, audit, send = sendMail }) {
    this.getSettings = getSettings; this.getAlerts = getAlerts; this.audit = audit; this.send = send;
    this.seen = new Map(); // clé → { first, sent, alert }
  }
  async tick(now = Date.now()) {
    const s = this.getSettings(), cfg = s.alertMail || {};
    if (!cfg.enabled) { this.seen.clear(); return null; }
    const cur = new Map(this.getAlerts().map((a) => [`${a.id}|${a.text}`, a]));
    const fresh = [], gone = [];
    for (const [k, a] of cur) {
      const e = this.seen.get(k) || { first: now, sent: 0, alert: a };
      this.seen.set(k, e);
      const due = now - e.first >= (cfg.delayMin ?? 5) * 60_000;
      const repeat = (cfg.repeatHours ?? 24) > 0 && e.sent && now - e.sent >= cfg.repeatHours * 3600_000;
      if (due && (!e.sent || repeat)) fresh.push(e);
    }
    for (const [k, e] of this.seen) if (!cur.has(k)) { if (e.sent) gone.push(e); this.seen.delete(k); }
    if (!fresh.length && !gone.length) return null;
    const line = (a) => `- ${a.name} : ${a.text}`;
    const text = [
      fresh.length ? `Problème${fresh.length > 1 ? 's' : ''} en cours :\n${fresh.map((e) => line(e.alert)).join('\n')}` : '',
      gone.length ? `Revenu à la normale :\n${gone.map((e) => line(e.alert)).join('\n')}` : '',
      `\n${s.siteName} — ${new Date(now).toLocaleString('fr-FR')}\nMessage automatique de Cadence.`].filter(Boolean).join('\n\n');
    const subject = fresh.length ? `[Cadence] ${s.siteName} : ${fresh.length === 1 ? `${fresh[0].alert.name} — ${fresh[0].alert.text}` : `${fresh.length} problèmes`}` : `[Cadence] ${s.siteName} : retour à la normale`;
    try {
      await this.send(cfg.smtp || {}, { from: cfg.from, to: cfg.to, subject, text });
      for (const e of fresh) e.sent = now;
      this.audit.write({ source: 'alertes', action: 'alerte envoyée', detail: `${subject} → ${[].concat(cfg.to).join(', ')}` });
    } catch (e) {
      for (const g of gone) this.seen.set(`${g.alert.id}|${g.alert.text}#fin`, { ...g, first: now }); // on ne perd pas l'information
      if (!this.lastErr || now - this.lastErr > 3600_000) { this.lastErr = now; this.audit.write({ source: 'alertes', action: 'alerte non envoyée', detail: e.message, ok: false }); }
    }
    return { subject, text };
  }
}
