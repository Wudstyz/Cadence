const BUCKET = 300; // secondes : une ligne par appareil et par tranche de 5 min (≈ 1,3 M lignes pour 30 appareils sur 5 mois)

/** Mesure de la consommation : puissance mesurée (prises NETIO) sinon estimée (puissance nominale × état). */
export class Energy {
  constructor({ db, fleet }) {
    this.db = db; this.fleet = fleet; this.acc = new Map(); this.bucket = this.#b(Date.now());
    this.ins = db.prepare('INSERT OR REPLACE INTO energy(ts,device_id,avg_w,on_frac) VALUES(?,?,?,?)');
  }
  #b(t) { return Math.floor(t / 1000 / BUCKET) * BUCKET; }

  #watts(it, items) {
    const o = it.def.options, s = it.state;
    const on = s.power === 'on' || s.power === 'warming';
    if (o.meter) { const m = items.get(o.meter)?.state; if (m?.watts != null) return m.watts; }
    else if (s.watts != null) return s.watts;
    if (s.power === 'unknown' || o.watts == null) return null;
    return on ? o.watts : (o.standbyWatts ?? 0);
  }

  sample(now = Date.now()) {
    const b = this.#b(now);
    if (b !== this.bucket) { this.flush(); this.bucket = b; }
    const items = this.fleet.items;
    const metersUsed = new Set([...items.values()].map((i) => i.def.options.meter).filter(Boolean));
    for (const [id, it] of items) {
      if (metersUsed.has(id)) continue; // la prise est comptée via l'appareil qu'elle alimente
      const w = this.#watts(it, items);
      if (w == null) continue;
      const a = this.acc.get(id) || { sum: 0, on: 0, n: 0 };
      a.sum += w; a.on += (it.state.power === 'on' || it.state.power === 'warming') ? 1 : 0; a.n++;
      this.acc.set(id, a);
    }
  }
  flush() {
    for (const [id, a] of this.acc) if (a.n) this.ins.run(this.bucket, id, a.sum / a.n, a.on / a.n);
    this.acc.clear();
  }
}
export const BUCKET_SECONDS = BUCKET;
