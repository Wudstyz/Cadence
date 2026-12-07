import { openTcp, tcpProbe, udpSend, sleep, clamp } from '../util.js';

/**
 * Équipement réseau à commandes configurables : lecteurs BrightSign / WaveSystem, amplis, DSP…
 * options.commands = { power_on, power_off, volume, mute_on, mute_off, pause, resume, input, <autres> }
 * chaque commande : { proto:'tcp'|'udp'|'http', payload:"texte", hex:"AA 11 …", url, method, headers, body, port }
 * « {value} » est remplacé par la valeur (volume : mise à l'échelle par options.volumeMap {min,max}).
 * options.probe : { proto:'tcp', port } pour savoir si l'appareil répond ; false pour désactiver.
 */
export class Generic {
  static caps = ['power', 'volume', 'mute', 'pause', 'resume', 'input', 'command'];
  constructor(def) { this.def = def; this.o = def.options || {}; this.last = null; }
  has(c) { return !!this.o.commands?.[c]; }

  async #send(name, value) {
    const c = this.o.commands?.[name];
    if (!c) throw new Error(`commande « ${name} » non configurée`);
    const sub = (s) => String(s).replaceAll('{value}', value ?? '').replaceAll('{host}', this.def.host);
    const proto = c.proto || 'tcp', port = c.port || this.def.port;
    if (proto === 'http') {
      const r = await fetch(sub(c.url), { method: c.method || 'GET', headers: c.headers, body: c.body ? sub(c.body) : undefined, signal: AbortSignal.timeout(4000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    }
    const data = c.hex ? Buffer.from(sub(c.hex).replace(/[\s,]|0x/gi, ''), 'hex') : Buffer.from(sub(c.payload ?? ''), 'utf8');
    if (proto === 'udp') return udpSend(this.def.host, port, data);
    const conn = await openTcp(this.def.host, port, 3000);
    try { conn.write(data); await sleep(c.waitMs ?? 200); } finally { conn.close(); }
  }
  async status() {
    const p = this.o.probe === undefined ? { proto: 'tcp', port: this.def.port } : this.o.probe;
    let up = true;
    if (p && p.port) up = await tcpProbe(this.def.host, p.port, 1500);
    if (!up) throw new Error('ne répond pas');
    return { power: this.last ?? 'unknown', online: true };
  }
  async power(on) { await this.#send(on ? 'power_on' : 'power_off'); this.last = on ? 'on' : 'off'; }
  async volume(v) {
    const m = this.o.volumeMap || { min: 0, max: 100 };
    await this.#send('volume', Math.round(m.min + (clamp(v, 0, 100) / 100) * (m.max - m.min)));
  }
  async mute(on) { await this.#send(on ? 'mute_on' : 'mute_off'); }
  async pause() { await this.#send('pause'); }
  async resume() { await this.#send('resume'); }
  async input(v) { await this.#send('input', v); }
  async command(name, v) { await this.#send(name, v); }
}
