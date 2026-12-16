import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { selfSigned, ensureCert } from '../src/tls.js';

test('certificat auto-signé en pur Node : valide, signé, noms et adresses présents', () => {
  const { key, cert } = selfSigned(['DNS:localhost', 'DNS:regie.musee.local', 'IP:127.0.0.1', 'IP:192.168.1.10']);
  const x = new crypto.X509Certificate(cert);
  assert.equal(x.subject, 'CN=Cadence');
  assert.ok(x.verify(x.publicKey), 'signature valide');
  assert.ok(x.checkHost('localhost') && x.checkHost('regie.musee.local'));
  assert.ok(x.checkIP('127.0.0.1') && x.checkIP('192.168.1.10'));
  assert.ok(!x.checkHost('autre.exemple'));
  const days = (x.validToDate - x.validFromDate) / 86400_000;
  assert.ok(days > 799 && days < 802, `durée ${days} j`);
  assert.ok(x.keyUsage?.includes('1.3.6.1.5.5.7.3.1'), 'authentification serveur');
  assert.equal(new crypto.X509Certificate(cert).checkPrivateKey(crypto.createPrivateKey(key)), true);
});

test('sans openssl, ensureCert fabrique le certificat et un serveur HTTPS l\'accepte', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cad-tls-'));
  const oldPath = process.env.PATH; process.env.PATH = dir;     // aucune commande trouvable
  let c; try { c = ensureCert(dir); } finally { process.env.PATH = oldPath; }
  assert.ok(fs.existsSync(path.join(dir, 'tls', '.auto')));
  const srv = https.createServer({ key: c.key, cert: c.cert }, (q, r) => r.end('ok'));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const body = await new Promise((res, rej) => https.get({ host: '127.0.0.1', port: srv.address().port, ca: c.cert, servername: 'localhost', checkServerIdentity: () => undefined }, (r) => { let d = ''; r.on('data', (x) => d += x); r.on('end', () => res(d)); }).on('error', rej));
  srv.close();
  assert.equal(body, 'ok');
});
