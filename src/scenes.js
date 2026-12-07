import { EventEmitter } from 'node:events';
import { sleep, timeScale } from './util.js';

/**
 * Une scène = suite d'étapes. Chaque étape : { targets:[{device|zone|type|all}], action, value, wait, stagger, label }
 *  - wait    : secondes d'attente APRÈS l'étape (ex. laisser monter une multiprise avant d'allumer les PC)
 *  - stagger : secondes entre deux appareils de l'étape (évite l'appel de courant de 10 projecteurs en même temps)
 *  - action  : power | volume | mute | pause | resume | input | command | volumePreset | wait
 * La valeur de « volumePreset » est le nom d'un niveau préréglé (Bas, Normal…).
 */
export class SceneRunner extends EventEmitter {
  constructor({ db, fleet, audit, getSettings }) {
    super();
    this.db = db; this.fleet = fleet; this.audit = audit; this.getSettings = getSettings;
    this.current = null; // { id, name, step, total, started, abort }
  }
  list() {
    return this.db.prepare('SELECT * FROM scenes ORDER BY sort, name').all().map((r) => ({
      id: r.id, name: r.name, kind: r.kind, minRole: r.min_role, icon: r.icon, steps: JSON.parse(r.steps || '[]'),
    }));
  }
  get(id) { const s = this.list().find((x) => x.id === id); if (!s) throw new Error(`scène inconnue : ${id}`); return s; }
  status() { return this.current && { id: this.current.id, name: this.current.name, step: this.current.step, total: this.current.total, label: this.current.label, started: this.current.started }; }
  cancel(actor = {}) {
    if (!this.current) return false;
    this.current.abort.abort();
    this.audit.write({ ...actor, action: 'scène annulée', target: this.current.name });
    return true;
  }

  volumeLevel(deviceDef, name) {
    const own = deviceDef.volumePresets?.[name];
    return own ?? this.getSettings().volumePresets?.[name];
  }

  /** Lance une scène ; une scène en cours est annulée (la dernière demande gagne). Renvoie un résumé. */
  async run(id, actor = {}) {
    const scene = this.get(id);
    if (this.current) this.current.abort.abort();
    const abort = new AbortController();
    const run = { id, name: scene.name, step: 0, total: scene.steps.length, started: Date.now(), abort, label: '' };
    this.current = run;
    this.audit.write({ ...actor, action: 'scène lancée', target: scene.name });
    this.emit('start', scene);
    const failures = [];
    try {
      for (const [i, st] of scene.steps.entries()) {
        if (abort.signal.aborted) throw new Error('annulé');
        run.step = i + 1; run.label = st.label || `${st.action} ${st.value ?? ''}`.trim();
        failures.push(...await this.#step(st, actor, abort.signal));
        if (st.wait) await sleep(st.wait * 1000 * timeScale(), abort.signal); // « wait » après l'étape (y compris l'étape pure d'attente)
      }
      this.audit.write({ ...actor, action: 'scène terminée', target: scene.name, ok: !failures.length, detail: failures.length ? `${failures.length} échec(s) : ${failures.slice(0, 5).join(' ; ')}` : '' });
      return { ok: !failures.length, failures };
    } catch (e) {
      if (e.message !== 'annulé') this.audit.write({ ...actor, action: 'scène interrompue', target: scene.name, ok: false, detail: e.message });
      return { ok: false, cancelled: e.message === 'annulé', failures };
    } finally {
      if (this.current === run) this.current = null;
      this.emit('end', scene);
    }
  }

  async #step(st, actor, signal) {
    if (st.action === 'wait') return [];
    const cap = st.action === 'volumePreset' ? 'volume' : st.action;
    const ids = this.fleet.targets(st.targets?.length ? st.targets : [{ all: true }], cap);
    const act = { ...actor, source: actor.source || `scène ${this.current?.name}` };
    const jobs = ids.map(async (id, k) => {
      if (st.stagger) await sleep(k * st.stagger * 1000 * timeScale(), signal);
      if (signal.aborted) throw new Error('annulé');
      const dev = this.fleet.get(id).def;
      try {
        if (st.action === 'volumePreset') {
          const lvl = this.volumeLevel(dev.options, st.value);
          if (lvl == null) return;
          if (lvl === 0 && this.fleet.get(id).caps.includes('mute') && st.muteOnZero) await this.fleet.exec(id, 'mute', true, act);
          return await this.fleet.exec(id, 'volume', lvl, act);
        }
        await this.fleet.exec(id, st.action, st.value, act);
      } catch (e) { return `${dev.name} (${e.message})`; }
    });
    const res = await Promise.all(jobs);
    return res.filter(Boolean);
  }
}
