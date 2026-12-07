import net from 'node:net';
import dgram from 'node:dgram';
import { execFile } from 'node:child_process';

/** Facteur de temps (tests / démo) : REGIE_TIMESCALE=0.1 divise les attentes par 10. */
export const timeScale = () => Number(process.env.REGIE_TIMESCALE || 1);

export const sleep = (ms, signal) =>
  new Promise((res, rej) => {
    if (signal?.aborted) return rej(new Error('annulé'));
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); rej(new Error('annulé')); }, { once: true });
  });

/** Connexion TCP avec lecture « en attente d'un motif ». */
export function openTcp(host, port, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port });
    let buf = Buffer.alloc(0), err = null, closed = false;
    const waiters = new Set();
    const wake = () => { for (const w of [...waiters]) w(); };
    sock.setNoDelay(true);
    const ct = setTimeout(() => sock.destroy(new Error('connexion expirée')), timeout);
    sock.on('data', (d) => { buf = Buffer.concat([buf, d]); wake(); });
    sock.on('error', (e) => { err = e; clearTimeout(ct); reject(e); wake(); });
    sock.on('close', () => { closed = true; wake(); });
    sock.on('connect', () => {
      clearTimeout(ct);
      resolve({
        write: (d) => sock.write(d),
        /** fn(buffer) → nombre d'octets à consommer (0 = pas encore). */
        read(fn, ms = timeout) {
          return new Promise((res, rej) => {
            const cleanup = () => { clearTimeout(t); waiters.delete(check); };
            const check = () => {
              const n = fn(buf);
              if (n > 0) { cleanup(); const out = buf.subarray(0, n); buf = buf.subarray(n); res(out); return true; }
              if (err || closed) { cleanup(); rej(err || new Error('connexion fermée')); return true; }
              return false;
            };
            const t = setTimeout(() => { cleanup(); rej(new Error('pas de réponse')); }, ms);
            if (!check()) waiters.add(check);
          });
        },
        close: () => sock.destroy(),
      });
    });
  });
}

/** Lit une ligne terminée par CR et/ou LF. */
export const readLine = async (c, ms) =>
  (await c.read((b) => {
    let s = 0;
    while (s < b.length && (b[s] === 10 || b[s] === 13)) s++;
    for (let k = s; k < b.length; k++) if (b[k] === 10 || b[k] === 13) return k + 1;
    return 0;
  }, ms)).toString('latin1').trim();

export function tcpProbe(host, port, ms = 1500) {
  return new Promise((res) => {
    const s = net.createConnection({ host, port });
    const done = (ok) => { s.destroy(); res(ok); };
    s.setTimeout(ms, () => done(false));
    s.on('connect', () => done(true));
    s.on('error', () => done(false));
  });
}

export function udpSend(host, port, data, { broadcast = false } = {}) {
  return new Promise((res, rej) => {
    const s = dgram.createSocket('udp4');
    s.on('error', (e) => { s.close(); rej(e); });
    s.bind(0, () => {
      if (broadcast) s.setBroadcast(true);
      s.send(data, port, host, (e) => { s.close(); e ? rej(e) : res(); });
    });
  });
}

/** Lance une commande (tableau argv, jamais de shell). {host} etc. sont substitués. */
export function runCommand(argv, vars = {}, timeout = 20000) {
  if (!Array.isArray(argv) || !argv.length) return Promise.reject(new Error('commande non configurée'));
  const a = argv.map((s) => String(s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''));
  return new Promise((res, rej) =>
    execFile(a[0], a.slice(1), { timeout, windowsHide: true }, (e, so, se) =>
      e ? rej(new Error((String(se || e.message)).trim().slice(0, 200))) : res(String(so).trim())));
}

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Requête HTTP(S) avec authentification « digest » (RFC 7616, MD5) et, au besoin, certificat auto-signé accepté
 * pour CETTE requête seulement (lecteurs BrightSign : leur serveur local utilise un certificat auto-signé).
 */
export async function httpRequest(url, { method = 'GET', headers = {}, body, digest, insecureTls = false, timeout = 4000 } = {}) {
  const u = new URL(url);
  const lib = await import(u.protocol === 'https:' ? 'node:https' : 'node:http');
  const crypto = await import('node:crypto');
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const once = (extra) => new Promise((res, rej) => {
    const req = lib.request(u, { method, headers: { ...headers, ...extra }, timeout, ...(insecureTls ? { rejectUnauthorized: false } : {}) }, (r) => {
      const chunks = []; r.on('data', (d) => chunks.push(d));
      r.on('end', () => res({ status: r.statusCode, headers: r.headers, text: Buffer.concat(chunks).toString() }));
    });
    req.on('timeout', () => req.destroy(new Error('pas de réponse')));
    req.on('error', rej);
    if (body) req.write(body);
    req.end();
  });
  let r = await once({});
  if (r.status === 401 && digest && /^Digest/i.test(r.headers['www-authenticate'] || '')) {
    const ch = Object.fromEntries([...r.headers['www-authenticate'].matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]+))/g)].map((m) => [m[1], m[2] ?? m[3]]));
    const uri = u.pathname + u.search, cnonce = crypto.randomBytes(8).toString('hex'), nc = '00000001';
    const ha1 = md5(`${digest.user}:${ch.realm}:${digest.password}`), ha2 = md5(`${method}:${uri}`);
    const qop = ch.qop ? 'auth' : null;
    const resp = qop ? md5(`${ha1}:${ch.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${ch.nonce}:${ha2}`);
    const auth = `Digest username="${digest.user}", realm="${ch.realm}", nonce="${ch.nonce}", uri="${uri}", algorithm=MD5, response="${resp}"` +
      (qop ? `, qop=auth, nc=${nc}, cnonce="${cnonce}"` : '') + (ch.opaque ? `, opaque="${ch.opaque}"` : '');
    r = await once({ authorization: auth });
  }
  return r;
}
