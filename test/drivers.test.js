import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import { PJLink } from '../src/drivers/pjlink.js';
import { SamsungMDC, mdcPacket } from '../src/drivers/samsung.js';
import { LGDisplay } from '../src/drivers/lg.js';
import { Netio } from '../src/drivers/netio.js';
import { magicPacket } from '../src/drivers/pc.js';
import { Generic } from '../src/drivers/generic.js';

const servers = [];
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } }); // jamais de serveur oublié si un test échoue
const listen = (srv) => new Promise((r) => { servers.push(srv); srv.listen(0, '127.0.0.1', () => r(srv.address().port)); });

function fakePJLink({ password = null } = {}) {
  const log = []; let power = 0;
  const srv = net.createServer((s) => {
    const rand = '12345678'; let authed = !password;
    s.write(password ? `PJLINK 1 ${rand}\r` : 'PJLINK 0\r');
    let buf = '';
    s.on('data', (d) => {
      buf += d.toString();
      let i; while ((i = buf.indexOf('\r')) >= 0) {
        let line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (password && !authed) {
          const want = crypto.createHash('md5').update(rand + password).digest('hex');
          if (!line.startsWith(want)) { s.write('PJLINK ERRA\r'); s.end(); return; }
          line = line.slice(32); authed = true;
        }
        log.push(line);
        const m = line.match(/^%1(\w{4}) (.*)$/);
        if (m[1] === 'POWR') { if (m[2] === '?') s.write(`%1POWR=${power}\r`); else { power = m[2] === '1' ? 1 : 0; s.write('%1POWR=OK\r'); } }
        else if (m[1] === 'AVMT') s.write(m[2] === '?' ? '%1AVMT=30\r' : '%1AVMT=OK\r');
        else if (m[1] === 'LAMP') s.write('%1LAMP=1234 1\r');
        else if (m[1] === 'ERST') s.write('%1ERST=000000\r');
        else s.write(`%1${m[1]}=ERR1\r`);
      }
    });
  });
  return { srv, log };
}

test('PJLink sans mot de passe : allumer, interroger', async () => {
  const f = fakePJLink(); const port = await listen(f.srv);
  const p = new PJLink({ host: '127.0.0.1', port, options: {} });
  assert.equal((await p.status()).power, 'off');
  await p.power(true);
  const st = await p.status();
  assert.equal(st.power, 'on'); assert.equal(st.detail.lampHours, 1234); assert.equal(st.mute, false);
  f.srv.close();
});

test('PJLink avec mot de passe (condensat MD5) et refus si faux', async () => {
  const f = fakePJLink({ password: 'secret' }); const port = await listen(f.srv);
  const ok = new PJLink({ host: '127.0.0.1', port, options: { password: 'secret' } });
  assert.equal((await ok.status()).power, 'off');
  const bad = new PJLink({ host: '127.0.0.1', port, options: { password: 'faux' } });
  await assert.rejects(bad.status());
  f.srv.close();
});

test('Samsung MDC : paquet et réponse', async () => {
  assert.deepEqual([...mdcPacket(0x11, 0, [1])], [0xaa, 0x11, 0x00, 0x01, 0x01, 0x13]);
  let seen;
  const srv = net.createServer((s) => s.on('data', (d) => {
    seen = [...d];
    const body = [0xff, 0x00, 0x03, 0x41, d[1], 0x01];
    s.write(Buffer.from([0xaa, ...body, body.reduce((a, b) => a + b, 0) & 0xff]));
  }));
  const port = await listen(srv);
  const d = new SamsungMDC({ host: '127.0.0.1', port, options: { displayId: 0 } });
  const st = await d.status();
  assert.equal(st.power, 'on');
  await d.power(false); assert.equal(seen[1], 0x11); assert.equal(seen[4], 0);
  await d.volume(40); assert.equal(seen[1], 0x12); assert.equal(seen[4], 40);
  srv.close();
});

test('LG : commandes ka / kf', async () => {
  const seen = [];
  const srv = net.createServer((s) => s.on('data', (d) => { const l = d.toString().trim(); seen.push(l); const [c, id, v] = l.split(' '); s.write(`${c[1]} ${id} OK${v === 'ff' ? '01' : v}x\r`); }));
  const port = await listen(srv);
  const d = new LGDisplay({ host: '127.0.0.1', port, options: {} });
  assert.equal((await d.status()).power, 'on');
  await d.power(false); await d.volume(50);
  assert.ok(seen.includes('ka 00 00')); assert.ok(seen.includes('kf 00 32'));
  srv.close();
});

test('NETIO : état, mesure et commande de prise (API JSON)', async () => {
  const state = { Outputs: [{ ID: 1, State: 0, Load: 0 }, { ID: 2, State: 1, Load: 342 }] };
  let auth;
  const srv = http.createServer((req, res) => {
    auth = req.headers.authorization;
    if (req.method === 'POST') { let b = ''; req.on('data', (x) => b += x); req.on('end', () => { for (const o of JSON.parse(b).Outputs) state.Outputs.find((x) => x.ID === o.ID).State = o.Action; res.end('{}'); }); }
    else res.end(JSON.stringify(state));
  });
  const port = await listen(srv);
  const def = { host: '127.0.0.1', port, options: { outlet: 2, user: 'u', password: 'p' } };
  const n = new Netio(def);
  const st = await n.status();
  assert.equal(st.power, 'on'); assert.equal(st.watts, 342);
  assert.equal(auth, 'Basic ' + Buffer.from('u:p').toString('base64'));
  await n.power(false);
  assert.equal((await n.status()).power, 'off');
  srv.close();
});

test('Wake-on-LAN : paquet magique', () => {
  const p = magicPacket('AA:BB:CC:DD:EE:FF');
  assert.equal(p.length, 102); assert.deepEqual([...p.subarray(0, 6)], Array(6).fill(255)); assert.deepEqual([...p.subarray(96)], [0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff]);
  assert.throws(() => magicPacket('pas une mac'));
});

test('équipement générique : commande TCP avec valeur et mise à l\'échelle du volume', async () => {
  let got = '';
  const srv = net.createServer((s) => s.on('data', (d) => { got += d; }));
  const port = await listen(srv);
  const g = new Generic({ host: '127.0.0.1', port, options: { probe: false, volumeMap: { min: 0, max: 200 }, commands: { volume: { proto: 'tcp', payload: 'VOL {value}\r\n' }, power_on: { proto: 'tcp', hex: '41 42 0d' } } } });
  await g.volume(50); await g.power(true);
  assert.ok(got.includes('VOL 100\r\n')); assert.ok(got.includes('AB\r'));
  await assert.rejects(g.pause(), /non configurée/);
  srv.close();
});

test('BrightSign : DWS en authentification digest, puis redémarrage', async () => {
  const { BrightSign } = await import('../src/drivers/brightsign.js');
  const crypto = await import('node:crypto');
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const seen = [];
  const srv = http.createServer((req, res) => {
    const a = req.headers.authorization;
    if (!a) { res.writeHead(401, { 'www-authenticate': 'Digest realm="BrightSign", qop="auth", nonce="abc123", opaque="xyz"' }); return res.end(); }
    const f = Object.fromEntries([...a.matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]+))/g)].map((m) => [m[1], m[2] ?? m[3]]));
    const want = md5(`${md5('admin:BrightSign:serie123')}:abc123:${f.nc}:${f.cnonce}:auth:${md5(`${req.method}:${req.url}`)}`);
    if (f.response !== want) { res.writeHead(401); return res.end(); }
    seen.push(`${req.method} ${req.url}`);
    res.end(JSON.stringify({ data: { result: { status: 'active', success: true } } }));
  });
  const port = await listen(srv);
  const mk = (pw) => new BrightSign({ host: '127.0.0.1', port: 1, options: { dws: { user: 'admin', password: pw, http: true, port } } });
  // http:true évite TLS dans le test ; le chemin digest est celui utilisé avec HTTPS
  assert.equal((await mk('serie123').status()).online, true);
  await mk('serie123').command('reboot');
  assert.deepEqual(seen, ['GET /api/v1/health', 'PUT /api/v1/control/reboot']);
  await assert.rejects(mk('mauvais').status(), /refusé/);
});

test('PJLink : repli sur la coupure d\'image seule (11/10) si 31/30 est refusé', async () => {
  const log = [];
  const srv = net.createServer((s) => { s.write('PJLINK 0\r'); s.on('data', (d) => { const l = d.toString().trim(); log.push(l); s.write(l.startsWith('%1AVMT 3') ? '%1AVMT=ERR2\r' : '%1AVMT=OK\r'); }); });
  const port = await listen(srv);
  await new PJLink({ host: '127.0.0.1', port, options: {} }).mute(true);
  assert.deepEqual(log, ['%1AVMT 31', '%1AVMT 11']);
});

test('NETIO : armer / désarmer le planning interne (Action 21 / 20)', async () => {
  const actions = [];
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (x) => b += x); req.on('end', () => { if (b) actions.push(JSON.parse(b).Outputs[0].Action); res.end('{"Outputs":[{"ID":3,"State":1}]}'); }); });
  const port = await listen(srv);
  const n = new Netio({ host: '127.0.0.1', port, options: { outlet: 3 } });
  await n.command('backupOn'); await n.command('backupOff');
  assert.deepEqual(actions, [21, 20]);
  await assert.rejects(n.command('autre'), /inconnue/);
});

test('modèles : Waves System EventPlayer mkII — trames exactes du manuel (81 21 16, 81 03 0E, 81 02 01)', async () => {
  const { PROFILES } = await import('../src/profiles.js');
  const prof = PROFILES.find((p) => p.id === 'waves-eventplayer-mk2');
  const frames = [];
  const srv = net.createServer((s) => s.on('data', (d) => frames.push(d.toString('hex'))));
  const port = await listen(srv);
  const g = new Generic({ host: '127.0.0.1', port, options: { ...prof.options, probe: false } });
  await g.input(278);      // dossier 278 → banque 2, reste 22
  await g.volume(22);      // 22 % de 64 = 14 → 0E
  await g.resume();        // lecture
  await g.pause();         // stop
  await g.input(5);        // banque 0
  await g.input(900);      // banque 7
  await g.command('next_folder');
  assert.deepEqual(frames, ['812116', '81030e', '810201', '810202', '810105', '817104', '810206']);
  srv.close();
});

test('modèles : chaque modèle a un type connu et des commandes bien formées', async () => {
  const { PROFILES } = await import('../src/profiles.js');
  const { TYPES, capsOf } = await import('../src/drivers/index.js');
  for (const p of PROFILES) {
    assert.ok(TYPES[p.type], p.id);
    assert.ok(['documente', 'a-valider', 'a-completer'].includes(p.status), p.id);
    assert.ok(p.note && p.label && p.brand, p.id);
    JSON.parse(JSON.stringify(p.options));
    if (p.type === 'generic') for (const [k, c] of Object.entries(p.options.commands || {})) assert.ok(c.proto && (c.hex || c.payload !== undefined || c.url), `${p.id}/${k}`);
  }
  const tes = PROFILES.find((p) => p.id === 'biamp-tesira');
  let got = '';
  const srv = net.createServer((s) => s.on('data', (d) => { got += d; }));
  const port = await listen(srv);
  const g = new Generic({ host: '127.0.0.1', port, options: { ...tes.options, probe: false } });
  await g.volume(50); await g.mute(true);
  assert.equal(got, 'Level1 set level 1 -30\nLevel1 set mute 1 true\n');
  assert.ok(capsOf({ type: 'generic', options: PROFILES.find((p) => p.id === 'waves-eventplayer-mk2').options }).includes('pause'));
  srv.close();
});

test('LG : coupure d\'image (kd) et verrouillage télécommande (km)', async () => {
  const seen = [];
  const srv = net.createServer((s) => s.on('data', (d) => { const t = d.toString().trim(); seen.push(t); s.write(`${t[1]} 00 OK${t.slice(-2)}x\r`); }));
  const port = await listen(srv);
  const lg = new LGDisplay({ host: '127.0.0.1', port, options: { setId: 0 } });
  await lg.command('screenMute', 'on'); await lg.command('remoteLock', 'off');
  assert.deepEqual(seen, ['kd 00 01', 'km 00 00']);
  await assert.rejects(lg.command('nope'), /inconnue/);
  srv.close();
});

test('modèles : Waves System EVP380 / VP330 — trames de l\'assistance Waves (81 41 7C, 82 02 0C, 81 03 3C)', async () => {
  const { PROFILES } = await import('../src/profiles.js');
  const frames = [];
  const srv = net.createServer((s) => s.on('data', (d) => frames.push(d.toString('hex'))));
  const port = await listen(srv);
  const evp = PROFILES.find((p) => p.id === 'waves-evp380'), vp = PROFILES.find((p) => p.id === 'waves-vp330');
  assert.equal(evp.port, 65079); assert.equal(vp.port, 65079);
  const g = new Generic({ host: '127.0.0.1', port, options: { ...evp.options, probe: false } });
  await g.input(636); await g.volume(60); await g.power(false); await g.power(true); await g.pause(); await g.resume(); await g.mute(true); await g.mute(false); await g.command('projector_on');
  assert.deepEqual(frames, ['81417c', '81033c', '81020c', '81020d', '81020e', '81020f', '810211', '810212', '810216']);
  frames.length = 0;
  const g2 = new Generic({ host: '127.0.0.1', port, options: { ...vp.options, vars: { address: '82' }, probe: false } });
  await g2.power(false); await g2.command('play');
  assert.deepEqual(frames, ['82020c', '820201']);
  await assert.rejects(g2.mute(true), /non configurée/);            // pas de muet sur VP320 / VP330
  srv.close();
});

test('modèles : Denon / Marantz (MV sur 2 chiffres) et Q-SYS ECP', async () => {
  const { PROFILES } = await import('../src/profiles.js');
  let got = '';
  const srv = net.createServer((s) => s.on('data', (d) => { got += d; }));
  const port = await listen(srv);
  const dm = new Generic({ host: '127.0.0.1', port, options: { ...PROFILES.find((p) => p.id === 'denon-marantz').options, probe: false } });
  await dm.power(true); await dm.volume(10); await dm.volume(100); await dm.mute(true); await dm.input('CD'); await dm.power(false);
  assert.equal(got, 'PWON\rMV07\rMV70\rMUON\rSICD\rPWSTANDBY\r');
  got = '';
  const q = new Generic({ host: '127.0.0.1', port, options: { ...PROFILES.find((p) => p.id === 'qsys-ecp').options, probe: false } });
  await q.volume(50); await q.mute(true);
  assert.equal(got, 'csv "GainMusee" -30\ncsv "MuteMusee" 1\n');
  srv.close();
});
