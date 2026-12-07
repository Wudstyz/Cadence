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
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '800',
      '-keyout', key, '-out', crt, '-subj', '/CN=Cadence', '-addext', `subjectAltName=${sans(extraNames).join(',')}`],
      { stdio: 'ignore' });
    fs.chmodSync(key, 0o600);
    fs.writeFileSync(own, 'certificat généré par Cadence\n');
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(crt), certPath: crt };
}
