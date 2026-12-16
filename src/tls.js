import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

/** Noms et adresses de la machine, pour que le certificat soit valable où que la tablette se connecte. */
function sans(extra = []) {
  const s = new Set(['DNS:localhost', 'IP:127.0.0.1', `DNS:${os.hostname()}`, `DNS:${os.hostname()}.local`]);
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) s.add(`IP:${a.address}`);
  for (const e of extra) s.add(/^\d+\.\d+\.\d+\.\d+$/.test(e) ? `IP:${e}` : `DNS:${e}`);
  return [...s];
}

// ── certificat auto-signé produit en pur Node (DER écrit à la main) : sert quand openssl est absent, typiquement sous Windows ──
const der = (tag, ...parts) => { const b = Buffer.concat(parts); const n = b.length;
  const len = n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]);
  return Buffer.concat([Buffer.from([tag]), len, b]); };
const seq = (...p) => der(0x30, ...p), set = (...p) => der(0x31, ...p);
const oid = (s) => { const a = s.split('.').map(Number); const out = [a[0] * 40 + a[1]];
  for (const v of a.slice(2)) { const t = []; let x = v; t.unshift(x & 127); while ((x >>= 7)) t.unshift((x & 127) | 128); out.push(...t); } return der(0x06, Buffer.from(out)); };
const utc = (d) => der(0x17, Buffer.from(d.toISOString().replace(/^\d\d(\d\d)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d).*$/, '$1$2$3$4$5$6Z')));
const utf8 = (t) => der(0x0c, Buffer.from(t));
const pem = (label, buf) => `-----BEGIN ${label}-----\n${buf.toString('base64').replace(/(.{64})/g, '$1\n')}\n-----END ${label}-----\n`;

/** Certificat auto-signé RSA 2048 / SHA-256 ; names = ['DNS:x', 'IP:1.2.3.4', …]. Renvoie { key, cert } en PEM. */
export function selfSigned(names, days = 800, now = new Date()) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sigAlg = seq(oid('1.2.840.113549.1.1.11'), Buffer.from([0x05, 0x00]));
  const name = seq(set(seq(oid('2.5.4.3'), utf8('Cadence'))));
  const serial = crypto.randomBytes(16); serial[0] &= 0x7f; if (serial[0] === 0) serial[0] = 1;
  const gn = names.map((n) => n.startsWith('IP:') ? der(0x87, Buffer.from(n.slice(3).split('.').map(Number))) : der(0x82, Buffer.from(n.slice(4))));
  const ext = (id, val, critical = false) => seq(oid(id), ...(critical ? [Buffer.from([0x01, 0x01, 0xff])] : []), der(0x04, val));
  const exts = seq(
    ext('2.5.29.19', seq(), true),                                  // CA : non
    ext('2.5.29.15', Buffer.from([0x03, 0x02, 0x05, 0xa0]), true),    // signature numérique, chiffrement de clé
    ext('2.5.29.37', seq(oid('1.3.6.1.5.5.7.3.1'))),                // authentification serveur
    ext('2.5.29.17', seq(...gn)));
  const tbs = seq(der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), sigAlg, name,
    seq(utc(new Date(now - 3600_000)), utc(new Date(+now + days * 86400_000))), name,
    publicKey.export({ type: 'spki', format: 'der' }), der(0xa3, exts));
  const sig = crypto.sign('sha256', tbs, privateKey);
  const cert = seq(tbs, sigAlg, der(0x03, Buffer.concat([Buffer.from([0]), sig])));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: pem('CERTIFICATE', cert) };
}

/**
 * Certificat HTTPS. Si l'installateur dépose key.pem + cert.pem (autorité interne), ils sont utilisés tels quels.
 * Sinon un certificat auto-signé est créé (800 j) et renouvelé automatiquement à 30 j de l'échéance.
 */
export function ensureCert(dir, extraNames = []) {
  const d = path.join(dir, 'tls');
  fs.mkdirSync(d, { recursive: true });
  const key = path.join(d, 'key.pem'), crt = path.join(d, 'cert.pem'), own = path.join(d, '.auto');
  const expiring = () => {
    try { return new crypto.X509Certificate(fs.readFileSync(crt)).validToDate - Date.now() < 30 * 86400_000; }
    catch { return true; }
  };
  const have = fs.existsSync(key) && fs.existsSync(crt);
  if (!have || (fs.existsSync(own) && expiring())) {
    const names = sans(extraNames);
    try {
      execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '800',
        '-keyout', key, '-out', crt, '-subj', '/CN=Cadence', '-addext', `subjectAltName=${names.join(',')}`],
        { stdio: 'ignore' });
    } catch {   // openssl absent (Windows) : Cadence fabrique le certificat elle-même
      const c = selfSigned(names);
      fs.writeFileSync(key, c.key); fs.writeFileSync(crt, c.cert);
    }
    fs.chmodSync(key, 0o600);
    fs.writeFileSync(own, 'certificat généré par Cadence\n');
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(crt), certPath: crt };
}
