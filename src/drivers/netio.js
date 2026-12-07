/** Multiprises NETIO (API JSON /netio.json). Une « prise » = un appareil ; la mesure (W) vient de la prise. */
const cache = new Map();

async function call(def, body) {
  const o = def.options || {};
  const url = `http://${def.host}:${def.port || 80}/netio.json`;
  const headers = { 'content-type': 'application/json' };
  if (o.user) headers.authorization = 'Basic ' + Buffer.from(`${o.user}:${o.password || ''}`).toString('base64');
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(4000) });
  if (r.status === 401 || r.status === 403) throw new Error('accès NETIO refusé (identifiants / API JSON)');
  if (!r.ok) throw new Error(`NETIO : HTTP ${r.status}`);
  return r.json();
}

export class Netio {
  static caps = ['power', 'command'];
  constructor(def) { this.def = def; this.outlet = Number(def.options?.outlet ?? 1); }
  async #read() {
    const k = `${this.def.host}:${this.def.port || 80}`;
    const c = cache.get(k);
    if (c && Date.now() - c.t < 3000) return c.d;
    const d = await call(this.def);
    cache.set(k, { t: Date.now(), d });
    return d;
  }
  async status() {
    const o = (await this.#read()).Outputs?.find((x) => x.ID === this.outlet);
    if (!o) throw new Error(`prise ${this.outlet} introuvable`);
    return { power: o.State ? 'on' : 'off', online: true, watts: o.Load != null ? Number(o.Load) : undefined,
      detail: o.Current != null ? { currentMa: Number(o.Current) } : {} };
  }
  async power(on) {
    cache.delete(`${this.def.host}:${this.def.port || 80}`);
    await call(this.def, { Outputs: [{ ID: this.outlet, Action: on ? 1 : 0 }] });
  }
  /** Planning INTERNE de la multiprise (calendrier de secours, programmé dans son interface web) : armer / désarmer. */
  async command(name) {
    const action = { backupOn: 21, backupOff: 20 }[name];
    if (!action) throw new Error(`commande inconnue : ${name}`);
    cache.delete(`${this.def.host}:${this.def.port || 80}`);
    await call(this.def, { Outputs: [{ ID: this.outlet, Action: action }] });
  }
}
