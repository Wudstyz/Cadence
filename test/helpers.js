import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { kvSet } from '../src/db.js';

process.env.REGIE_TIMESCALE = '0.001'; // attentes quasi nulles

export function makeApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-test-'));
  const app = createApp({ dataDir: dir, secure: false });
  return { app, dir };
}

export function addSim(app, id, name, zone = 'Z', options = {}) {
  app.db.prepare('INSERT OR REPLACE INTO devices(id,name,type,zone,host,port,options,sort) VALUES(?,?,?,?,?,?,?,0)')
    .run(id, name, 'sim', zone, '', null, JSON.stringify({ transitionSec: 0, ...options }));
  app.fleet.reload();
}
export function addScene(app, id, name, kind, steps, minRole = 'agent') {
  app.db.prepare('INSERT OR REPLACE INTO scenes(id,name,kind,min_role,steps,sort,icon) VALUES(?,?,?,?,?,0,\'\')').run(id, name, kind, minRole, JSON.stringify(steps));
}
export const setCalendar = (app, cal) => kvSet(app.db, 'calendar', cal);

export async function idle(app, ms = 3000) {
  const t = Date.now();
  while (app.scenes.current && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 20));
}

/** Petit client HTTP vers le gestionnaire de l'appli (serveur éphémère). */
export async function serve(app) {
  const srv = http.createServer(app.handler);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const client = (cookie = '') => ({
    async call(method, p, body, extra = {}) {
      const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'cadence', cookie, ...extra }, body: body ? JSON.stringify(body) : undefined });
      const sc = r.headers.get('set-cookie');
      if (sc) cookie = sc.split(';')[0];
      const text = await r.text();
      let json; try { json = JSON.parse(text); } catch { json = null; }
      return { status: r.status, json, text, headers: r.headers };
    },
  });
  return { base, client, close: () => srv.close() };
}

/** Connexion par code sur le clavier mélangé : on « touche » la position où s'affiche chaque chiffre. */
export async function pinLogin(srv, pin, client = srv.client()) {
  const k = (await client.call('GET', '/api/keypad')).json;
  const taps = [...pin].map((d, i) => k.layouts[i].indexOf(+d));
  const r = await client.call('POST', '/api/login', { keypad: k.id, taps });
  return { c: client, r, keypad: k };
}
