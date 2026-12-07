import { EventEmitter } from 'node:events';
import { makeDriver, capsOf } from './drivers/index.js';
import { kvGet, kvSet } from './db.js';
import { sleep, timeScale } from './util.js';

const ACTIONS = ['power', 'volume', 'mute', 'pause', 'resume', 'input', 'command'];
const isOn = (v) => v === true || v === 'on' || v === 1 || v === '1';

/** Le parc d'appareils : état, commandes sérialisées par appareil, relances, état « voulu » qui se ré-impose seul. */
export class Fleet extends EventEmitter {
  constructor({ db, audit, getSettings }) {
    super();
    this.db = db; this.audit = audit; this.getSettings = getSettings;
    this.items = new Map();
    this.desired = new Map(Object.entries(kvGet(db, 'desired', {})));
    this.mode = 'auto';
  }

  reload() {
    const next = new Map();
    // Seuls les appareils déclarés « présents » existent pour le reste du système (sondage, scènes, alertes, mesures).
    for (const r of this.db.prepare('SELECT * FROM devices WHERE enabled=1 ORDER BY sort, name').all()) {
      const def = { id: r.id, name: r.name, type: r.type, zone: r.zone || '', host: r.host || '', port: r.port || null, options: JSON.parse(r.options || '{}'), sort: r.sort };
      const prev = this.items.get(r.id);
      next.set(r.id, {
        def, driver: makeDriver(def), caps: capsOf(def),
        state: prev?.state || { power: 'unknown', online: null, error: null, updated: 0, fails: 0 },
        chain: Promise.resolve(), budget: prev?.budget || { n: 0, t: 0 },
      });
    }
    this.items = next;
    // un appareil retiré puis remis ne doit pas hériter d'un ancien ordre
    let changed = false;
    for (const id of [...this.desired.keys()]) if (!next.has(id)) { this.desired.delete(id); changed = true; }
    if (changed) kvSet(this.db, 'desired', Object.fromEntries(this.desired));
  }

  get(id) { const it = this.items.get(id); if (!it) throw new Error(`appareil inconnu : ${id}`); return it; }
  list() {
    return [...this.items.values()].map((it) => ({
      id: it.def.id, name: it.def.name, zone: it.def.zone, type: it.def.type, caps: it.caps,
      state: it.state, desired: this.desired.get(it.def.id)?.power || null,
      volumePresets: it.def.options.volumePresets || null, icon: it.def.options.icon || it.def.options.simulates || null, commands: Object.keys(it.def.options.commands || {}),
    }));
  }
  zones() { return [...new Set([...this.items.values()].map((i) => i.def.zone).filter(Boolean))]; }

  /** spec : {device} | {zone} | {type} | {all:true} (ou tableau de specs) → ids filtrés par capacité */
  targets(spec, cap) {
    const specs = Array.isArray(spec) ? spec : [spec];
    const out = new Set();
    for (const s of specs) {
      for (const it of this.items.values()) {
        const d = it.def;
        if (s.all || (s.device && s.device === d.id) || (s.zone && s.zone === d.zone) || (s.type && s.type === d.type)) out.add(d.id);
      }
    }
    return [...out].filter((id) => !cap || this.items.get(id).caps.includes(cap));
  }

  #enqueue(it, fn) {
    const p = it.chain.then(fn, fn);
    it.chain = p.catch(() => {});
    return p;
  }

  /** Exécute une commande avec relances. actor = { user, role, ip, source } pour le journal. */
  exec(id, action, value, actor = {}) {
    const it = this.get(id);
    if (!ACTIONS.includes(action)) return Promise.reject(new Error(`action inconnue : ${action}`));
    if (!it.caps.includes(action)) return Promise.reject(new Error(`${it.def.name} ne gère pas « ${action} »`));
    return this.#enqueue(it, async () => {
      const drv = it.driver;
      const call = () => {
        switch (action) {
          case 'power': return drv.power(isOn(value));
          case 'volume': return drv.volume(Number(value));
          case 'mute': return drv.mute(isOn(value));
          case 'pause': return drv.pause();
          case 'resume': return drv.resume();
          case 'input': return drv.input(value);
          case 'command': return drv.command(String(value));
        }
      };
      let err;
      for (let i = 0; i < 3; i++) {
        try {
          await call();
          err = null;
          break;
        } catch (e) {
          err = e;
          if (e.busy) break;
          await sleep(1500 * (i + 1) * timeScale());
        }
      }
      const detail = `${action}${value !== undefined && value !== null && action !== 'pause' && action !== 'resume' ? ' ' + value : ''}`;
      this.audit.write({ ...actor, user: actor.user || actor.source || 'système', action: 'commande', target: it.def.name, detail: err ? `${detail} — ÉCHEC : ${err.message}` : detail, ok: !err });
      if (err) { this.#fail(it, err); throw err; }
      if (action === 'power') this.#want(id, isOn(value) ? 'on' : 'off');
      await sleep(400 * timeScale());
      await this.#pollNow(it).catch(() => {});
    });
  }

  #want(id, power) {
    this.desired.set(id, { power, ts: Date.now() });
    kvSet(this.db, 'desired', Object.fromEntries(this.desired));
  }

  #fail(it, e) {
    const s = it.state;
    const was = s.online;
    s.fails = (s.fails || 0) + 1; s.error = e.message; s.online = false; s.power = 'unknown'; s.updated = Date.now();
    if (!s.offlineSince) s.offlineSince = Date.now();
    if (was !== false) { this.audit.write({ action: 'appareil injoignable', target: it.def.name, detail: e.message, ok: false }); this.emit('change', it.def.id); }
  }

  async #pollNow(it) {
    const s = it.state;
    try {
      const r = await it.driver.status();
      const wasOffline = s.online === false;
      Object.assign(s, { power: r.power, online: true, error: null, fails: 0, updated: Date.now(), volume: r.volume, mute: r.mute, watts: r.watts, detail: r.detail || {} });
      s.offlineSince = null;
      if (wasOffline) this.audit.write({ action: 'appareil de retour', target: it.def.name });
    } catch (e) { this.#fail(it, e); }
  }
  poll(id) { const it = this.get(id); return this.#enqueue(it, () => this.#pollNow(it)); }

  async pollAll(concurrency = 8) {
    const ids = [...this.items.keys()];
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, async () => {
      while (i < ids.length) await this.poll(ids[i++]).catch(() => {});
    }));
  }

  /**
   * Auto-réparation : si l'état voulu (dernière commande de mise en/hors tension) diffère de l'état réel
   * depuis plus de 90 s, la commande est renvoyée (8 essais par heure et par appareil au maximum).
   */
  async enforce() {
    if (this.mode !== 'auto') return;
    for (const [id, it] of this.items) {
      const want = this.desired.get(id);
      if (!want || it.def.options.enforce === false || !it.caps.includes('power')) continue;
      const p = it.state.power;
      if (p === 'warming' || p === 'cooling' || p === want.power) continue;
      if (p === 'unknown' && (it.state.online !== false || want.power === 'off')) continue; // on ne s'acharne pas sur un appareil éteint et muet
      if (Date.now() - want.ts < 90_000 * timeScale()) continue;
      const b = it.budget;
      if (Date.now() - b.t > 3600_000) { b.t = Date.now(); b.n = 0; }
      if (b.n >= 8) continue;
      b.n++;
      want.ts = Date.now();
      this.exec(id, 'power', want.power === 'on', { source: 'auto-réparation' }).catch(() => {});
    }
  }

  /** Alertes à afficher : appareils muets, ou qui ne suivent pas l'ordre donné. */
  alerts() {
    const n = this.getSettings().offlineAlertAfter;
    const out = [];
    for (const it of this.items.values()) {
      const s = it.state, want = this.desired.get(it.def.id);
      // un appareil voulu éteint qui ne répond plus (écran en veille profonde, PC arrêté) est normal : pas d'alerte
      if (s.online === false && s.fails >= n && want?.power !== 'off') out.push({ id: it.def.id, name: it.def.name, level: 'erreur', text: `injoignable : ${s.error}` });
      else if (want && it.caps.includes('power') && (s.power === 'on' || s.power === 'off') && s.power !== want.power && Date.now() - want.ts > 300_000)
        out.push({ id: it.def.id, name: it.def.name, level: 'attention', text: `devrait être ${want.power === 'on' ? 'allumé' : 'éteint'}` });
      else if (s.detail?.fault) out.push({ id: it.def.id, name: it.def.name, level: 'attention', text: `défaut signalé (${s.detail.fault})` });
    }
    return out;
  }
}
