import { kvGet, kvSet } from './db.js';
import { planFor, activePlan, startOfDay, addDays, toMin } from './calendar.js';
import { ymd } from './util.js';

/**
 * Planificateur : exécute seul les scènes d'ouverture et de fermeture selon le calendrier du musée.
 * Sans état en mémoire : tout ce qui a été fait est inscrit en base (sched_log), donc une coupure de courant
 * ne fait ni oublier une ouverture, ni la rejouer deux fois.
 */
export class Scheduler {
  constructor({ db, fleet, scenes, audit, getSettings, getCalendar, now = () => new Date() }) {
    Object.assign(this, { db, fleet, scenes, audit, getSettings, getCalendar, now });
    this.fleet.mode = this.mode();
    this.warned = new Set();
  }
  mode() { return kvGet(this.db, 'mode', 'auto'); }
  setMode(m, actor = {}) {
    if (this.mode() === m) return;
    kvSet(this.db, 'mode', m); this.fleet.mode = m;
    this.audit.write({ ...actor, action: 'mode', target: m === 'auto' ? 'automatique' : 'maintenance', detail: m === 'auto' ? 'le planning reprend la main' : 'le planning est suspendu' });
  }
  has(key) { return !!this.db.prepare('SELECT 1 FROM sched_log WHERE key=?').get(key); }
  mark(key, source) {
    this.db.prepare('INSERT OR REPLACE INTO sched_log(key,ts,source) VALUES(?,?,?)').run(key, Date.now(), source);
  }
  #purge() { this.db.prepare('DELETE FROM sched_log WHERE ts<?').run(Date.now() - 90 * 86400_000); }

  plan(now = this.now()) { return activePlan(now, this.getCalendar(), this.getSettings()); }
  todayPlan(now = this.now()) { return planFor(startOfDay(now), this.getCalendar(), this.getSettings()); }

  #launch(sceneId, source) {
    try { this.scenes.get(sceneId); } catch (e) {
      if (!this.warned.has(sceneId)) { this.warned.add(sceneId); this.audit.write({ action: 'planning', target: sceneId, detail: e.message, ok: false }); }
      return;
    }
    this.scenes.run(sceneId, { source }).catch(() => {});
  }

  /** À appeler toutes les ~10 s. `now` est injectable pour les tests. */
  tick(now = this.now()) {
    const s = this.getSettings();
    if (!s.autoEnabled || this.mode() !== 'auto') return;
    const cal = this.getCalendar();
    for (const d of [addDays(startOfDay(now), -1), startOfDay(now)]) {
      const p = planFor(d, cal, s);
      if (!p) continue;
      const ko = `open:${p.day}`, kc = `close:${p.day}`;
      if (now >= p.closeAt) {
        if (!this.has(ko) && !this.has(kc)) this.mark(kc, 'journée passée sans ouverture : rien à faire');
        else if (this.has(ko) && !this.has(kc)) { this.mark(kc, 'planning'); this.#launch(s.closeScene, 'planning'); }
      } else if (now >= p.openAt && !this.has(ko)) {
        this.mark(ko, 'planning'); this.#launch(s.openScene, 'planning');
      }
    }
    // Filet de sécurité : encore des appareils voulus allumés alors que le musée est fermé
    if (s.safetyCloseTime && !this.plan(now)) {
      const t = new Date(startOfDay(now).getTime() + toMin(s.safetyCloseTime) * 60_000), k = `safety:${ymd(now)}`;
      if (now >= t && !this.has(k)) {
        this.mark(k, 'planning');
        if ([...this.fleet.desired.values()].some((d) => d.power === 'on')) {
          this.audit.write({ action: 'filet de sécurité', detail: 'appareils encore allumés hors horaires : fermeture' });
          this.#launch(s.closeScene, 'filet de sécurité');
        }
      }
    }
    if (Math.random() < 0.01) this.#purge();
  }

  /** Après un redémarrage de la machine en pleine journée : on rejoue l'ouverture pour tout remettre en ordre. */
  resumeAfterBoot(now = this.now()) {
    const s = this.getSettings();
    if (!s.autoEnabled || this.mode() !== 'auto') return false;
    const p = this.plan(now);
    if (p && this.has(`open:${p.day}`) && !this.has(`close:${p.day}`)) {
      this.audit.write({ action: 'reprise', detail: 'redémarrage pendant les horaires : l\'ouverture est rejouée' });
      this.#launch(s.openScene, 'reprise après redémarrage');
      return true;
    }
    // Coupure pendant la fermeture : la journée est finie mais des appareils sont encore voulus allumés → on termine
    if (!p && [...this.fleet.desired.values()].some((d) => d.power === 'on')) {
      const cal = this.getCalendar();
      for (const d of [addDays(startOfDay(now), -1), startOfDay(now)]) {
        const q = planFor(d, cal, s);
        if (q && now >= q.closeAt && this.has(`open:${q.day}`) && this.has(`close:${q.day}`)) {
          this.audit.write({ action: 'reprise', detail: 'redémarrage pendant ou après la fermeture : la fermeture est terminée' });
          this.#launch(s.closeScene, 'reprise après redémarrage');
          return true;
        }
      }
    }
    return false;
  }

  /** Lancement manuel d'une scène (tablette, bureau) : tient le planning au courant pour qu'il ne contredise pas. */
  manualRun(id, actor = {}) {
    const sc = this.scenes.get(id), now = this.now(), s = this.getSettings();
    if (sc.kind === 'open' || sc.kind === 'close') {
      this.setMode('auto', actor);
      const p = this.plan(now) || this.todayPlan(now);
      const day = p?.day || ymd(now);
      if (sc.kind === 'open') {
        this.mark(`open:${day}`, 'manuel');
        if (p && now >= p.closeAt) this.mark(`close:${day}`, 'manuel hors horaires'); // ne pas refermer aussitôt
      } else this.mark(`close:${day}`, 'manuel');
    } else if (sc.kind === 'maintenance') this.setMode('maintenance', actor);
    return this.scenes.run(id, actor);
  }
}
