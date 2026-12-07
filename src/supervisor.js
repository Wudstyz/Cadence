import crypto from 'node:crypto';
import { kvGet, kvSet } from './db.js';
import { runCommand, tcpProbe, sleep, timeScale } from './util.js';

const ms = (s) => s * 1000 * timeScale();
const ON = ['on', 'warming'];

/**
 * Supervision : lancement des applications au démarrage d'un poste, surveillance (processus, port, page web,
 * commande, « ping » envoyé par l'application ou le matériel lui-même), relance, puis escalade :
 *   application → relance de l'application → relance du poste / de l'appareil seul → alerte « intervention nécessaire ».
 *
 * Réglages par appareil (dans ses options) :
 *   exec     : { mode:'ssh'|'local'|'raw', user, os:'linux'|'mac'|'windows' }   (ssh : les commandes sont envoyées via ssh)
 *   apps     : [{ id, name, order, start:[argv], stop:[argv], delaySec, autoStart, check:{type,…}, failsBefore,
 *               restart:{ auto, maxPerHour, rebootAfter, reboot }, waitUpSec, graceSec }]
 *   watchdog : { auto, failsBefore, steps:['command','power','feed'], feed:{device}, offSec, stepWaitSec, maxPerDay,
 *               heartbeat:{ timeoutSec } }
 */
export class Supervisor {
  constructor({ db, fleet, audit, run = runCommand, probe = tcpProbe, fetchFn = fetch }) {
    this.db = db; this.fleet = fleet; this.audit = audit; this.run = run; this.probe = probe; this.fetchFn = fetchFn;
    this.rt = new Map();          // état d'exécution par appareil
    this.beats = new Map();       // « dev:app » → dernier battement de cœur
    this.busy = new Set();
    this.startedAt = Date.now();
    this.secret = kvGet(db, 'hbSecret', null);
    if (!this.secret) { this.secret = crypto.randomBytes(24).toString('hex'); kvSet(db, 'hbSecret', this.secret); }
    this.restarts = kvGet(db, 'sup_restarts', {}); // id → [horodatages] (limite par jour, conservée après redémarrage de Cadence)
  }

  // ── battement de cœur (« ping » reçu) ──
  token(dev, app = '_device') { return crypto.createHmac('sha256', this.secret).update(`${dev}:${app}`).digest('hex').slice(0, 24); }
  tokenOk(dev, app, t) {
    const a = Buffer.from(this.token(dev, app)), b = Buffer.from(String(t || ''));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  beat(dev, app = '_device') { this.beats.set(`${dev}:${app}`, Date.now()); }
  lastBeat(dev, app = '_device') { return this.beats.get(`${dev}:${app}`) || 0; }

  #rt(id) {
    if (!this.rt.has(id)) this.rt.set(id, { onlineSince: null, started: new Set(), hold: 0, settleUntil: 0, apps: new Map(), devFails: 0 });
    return this.rt.get(id);
  }
  #ap(rt, id) {
    if (!rt.apps.has(id)) rt.apps.set(id, { state: 'unknown', since: 0, msg: '', fails: 0, recs: [], failedRec: 0, lastStart: 0 });
    return rt.apps.get(id);
  }

  // ── exécution des commandes sur le poste ──
  #wrap(it, argv) {
    const x = it.def.options.exec || { mode: 'raw' };
    if (x.mode === 'local') return argv;
    if (x.mode === 'ssh') return ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', `${x.user || 'musee'}@{host}`, ...argv];
    return argv;
  }
  #os(it) { return it.def.options.exec?.os || 'linux'; }
  #host(it) { return it.def.options.exec?.mode === 'local' || !it.def.host ? '127.0.0.1' : it.def.host; }
  #exec(it, argv, timeout = 20000) { return this.run(this.#wrap(it, argv), { host: it.def.host }, timeout); }

  async #check(it, a, st) {
    const c = a.check;
    if (!c) return true; // rien à surveiller : on se contente du lancement
    try {
      switch (c.type) {
        case 'process': {
          if (this.#os(it) === 'windows') return (await this.#exec(it, ['tasklist', '/FI', `IMAGENAME eq ${c.name}`, '/NH'])).toLowerCase().includes(String(c.name).toLowerCase());
          await this.#exec(it, ['pgrep', c.match === 'cmdline' ? '-f' : '-x', c.name]); return true;
        }
        case 'tcp': return await this.probe(this.#host(it), c.port, 2000);
        case 'http': {
          const r = await this.fetchFn(String(c.url).replaceAll('{host}', this.#host(it)), { signal: AbortSignal.timeout(4000) });
          return c.expect ? r.status === c.expect : r.status < 400;
        }
        case 'command': await this.#exec(it, c.argv); return true;
        case 'heartbeat': {
          const timeout = ms(c.timeoutSec ?? 60);
          const now = Date.now();
          if (now - this.startedAt < timeout) return true;                       // Cadence vient de démarrer : on attend un battement
          if (now - st.lastStart < ms(a.graceSec ?? 60)) return true;            // l'application vient d'être lancée
          return now - this.lastBeat(it.def.id, a.id) <= timeout;
        }
        default: return true;
      }
    } catch { return false; }
  }

  #log(it, action, detail, ok = true) { this.audit.write({ source: 'supervision', action, target: it.def.name, detail, ok }); }

  async #launch(it, a, st, why) {
    if (!a.start) throw new Error('aucune commande de lancement');
    await this.#exec(it, a.start);
    st.lastStart = Date.now(); st.state = 'starting'; st.since = Date.now();
    this.#log(it, 'application lancée', `${a.name || a.id} (${why})`);
  }
  #stopArgv(it, a) {
    if (a.stop) return a.stop;
    if (a.check?.type === 'process') return this.#os(it) === 'windows' ? ['taskkill', '/IM', a.check.name, '/F'] : ['pkill', a.check.match === 'cmdline' ? '-f' : '-x', a.check.name];
    return null;
  }
  async #waitUp(it, a, st, sec) {
    const end = Date.now() + ms(sec);
    while (Date.now() < end) { if (await this.#check(it, a, st)) return true; await sleep(Math.min(2000 * timeScale(), 200)); }
    return this.#check(it, a, st);
  }
  async #restartApp(it, a, st, why) {
    const stop = this.#stopArgv(it, a);
    if (stop) { await this.#exec(it, stop).catch(() => {}); await sleep(ms(2)); }
    await this.#launch(it, a, st, why);
    const up = await this.#waitUp(it, a, st, a.waitUpSec ?? 30);
    if (up) { st.state = 'up'; st.since = Date.now(); st.msg = ''; st.fails = 0; }
    return up;
  }

  // ── relance d'un appareil seul ──
  canRestart(id) {
    const it = this.fleet.items.get(id); if (!it) return false;
    return this.#steps(it).length > 0;
  }
  #steps(it) {
    const o = it.def.options, wd = o.watchdog || {};
    const all = wd.steps || ['command', 'power', 'feed'];
    return all.filter((s) => (s === 'command' ? (o.commands?.reboot || it.def.type === 'brightsign') : s === 'power' ? it.caps.includes('power') : s === 'feed' ? wd.feed?.device && this.fleet.items.has(wd.feed.device) : false));
  }
  async #waitOnline(it, sec) {
    const end = Date.now() + ms(sec);
    do { await this.fleet.poll(it.def.id).catch(() => {}); if (it.state.online && ON.includes(it.state.power)) return true; await sleep(Math.min(5000 * timeScale(), 500)); } while (Date.now() < end);
    return false;
  }
  /** Relance un appareil, de la méthode la plus douce à la plus ferme, jusqu'à ce qu'il réponde. Rend vrai s'il est revenu. */
  async restartDevice(id, actor = { source: 'supervision' }, reason = 'demande manuelle', { auto = false } = {}) {
    const it = this.fleet.get(id);
    if (this.busy.has(id)) throw new Error('une relance est déjà en cours');
    const wd = it.def.options.watchdog || {};
    const steps = this.#steps(it);
    if (!steps.length) throw new Error(`${it.def.name} ne peut pas être relancé (aucune méthode configurée)`);
    if (this.fleet.desired.get(id)?.power === 'off') throw new Error(`${it.def.name} est éteint volontairement`);
    this.busy.add(id);
    this.audit.write({ ...actor, user: actor.user || actor.source, action: 'relance appareil', target: it.def.name, detail: reason });
    try {
      let ok = false;
      for (const step of steps) {
        try {
          if (step === 'command') await this.fleet.exec(id, 'command', 'reboot', actor);
          else if (step === 'power') { await this.fleet.exec(id, 'power', false, actor); await sleep(ms(wd.offSec ?? 10)); await this.fleet.exec(id, 'power', true, actor); }
          else if (step === 'feed') {
            const f = wd.feed.device;
            await this.fleet.exec(f, 'power', false, actor); await sleep(ms(wd.offSec ?? 10)); await this.fleet.exec(f, 'power', true, actor);
            this.fleet.desired.set(id, { power: 'on', ts: Date.now() }); // le poste doit revenir tout seul ; sinon l'auto-réparation le réveillera
          }
        } catch (e) { this.audit.write({ ...actor, user: actor.user || actor.source, action: 'relance appareil', target: it.def.name, detail: `méthode « ${step} » : ÉCHEC — ${e.message}`, ok: false }); continue; }
        ok = await this.#waitOnline(it, wd.stepWaitSec ?? 45);
        if (ok) { this.audit.write({ ...actor, user: actor.user || actor.source, action: 'relance appareil', target: it.def.name, detail: `revenu après « ${step} »` }); break; }
      }
      if (!ok) this.audit.write({ ...actor, user: actor.user || actor.source, action: 'relance appareil', target: it.def.name, detail: 'toujours injoignable après toutes les méthodes', ok: false });
      const rt = this.#rt(id);
      rt.settleUntil = Date.now() + ms(wd.settleSec ?? 120); rt.devFails = 0; rt.started.clear(); rt.hold = 0;
      for (const st of rt.apps.values()) { st.fails = 0; st.failedRec = 0; st.recs = []; st.state = 'unknown'; }
      return ok;
    } finally { this.busy.delete(id); }
  }
  #budgetLeft(id, max) {
    const now = Date.now();
    const list = (this.restarts[id] || []).filter((t) => now - t < 86_400_000);
    this.restarts[id] = list;
    return list.length < max;
  }
  #spend(id) { (this.restarts[id] ||= []).push(Date.now()); kvSet(this.db, 'sup_restarts', this.restarts); }

  // ── actions manuelles sur une application ──
  async appAction(id, appId, action, actor = {}) {
    const it = this.fleet.get(id);
    const a = (it.def.options.apps || []).find((x) => x.id === appId);
    if (!a) throw new Error(`application inconnue : ${appId}`);
    const st = this.#ap(this.#rt(id), a.id);
    const who = { ...actor, user: actor.user || actor.source };
    if (action === 'start') await this.#launch(it, a, st, `manuel · ${who.user || ''}`);
    else if (action === 'stop') { const s = this.#stopArgv(it, a); if (!s) throw new Error('aucune commande d\'arrêt'); await this.#exec(it, s); st.state = 'down'; this.#log(it, 'application arrêtée', `${a.name || a.id} · ${who.user || ''}`); }
    else if (action === 'restart') { const ok = await this.#restartApp(it, a, st, `manuel · ${who.user || ''}`); if (!ok) throw new Error('l\'application ne répond pas après la relance'); }
    else throw new Error('action inconnue');
    return { ok: true };
  }

  // ── passage périodique ──
  async tick() {
    if (this.fleet.mode !== 'auto') return;
    for (const [id, it] of this.fleet.items) {
      if (this.busy.has(id)) continue;
      try { await this.#device(id, it); } catch (e) { console.error('[supervision]', it.def.name, e.message); }
    }
  }

  async #device(id, it) {
    const o = it.def.options, s = it.state, rt = this.#rt(id), now = Date.now();
    const want = this.fleet.desired.get(id);
    if (s.online === true) { if (!rt.onlineSince) rt.onlineSince = now; } else { rt.onlineSince = null; rt.started.clear(); for (const st of rt.apps.values()) st.state = 'unknown'; }
    if (want?.power === 'off' || now < rt.settleUntil) return;

    // 1) l'appareil lui-même
    const wd = o.watchdog;
    if (wd && wd.auto !== false) {
      let problem = null;
      if (s.online === false && s.fails >= (wd.failsBefore ?? 5) && want?.power === 'on') problem = `ne répond plus (${s.error || 'sans réponse'})`;
      else if (s.online === true && wd.heartbeat) {
        const to = ms(wd.heartbeat.timeoutSec ?? 120), last = this.lastBeat(id);
        if (now - this.startedAt > to && now - (rt.onlineSince || now) > to && now - last > to) problem = `plus de « ping » reçu depuis ${Math.round((now - Math.max(last, this.startedAt)) / 1000 / timeScale())} s`;
      } else if (s.online === true && s.detail?.fault && wd.onFault) problem = `défaut signalé (${s.detail.fault})`;
      rt.devProblem = problem;
      if (problem) {
        if (!this.#budgetLeft(id, wd.maxPerDay ?? 3)) { rt.exhausted = true; return; }
        rt.exhausted = false;
        this.#spend(id);
        await this.restartDevice(id, { source: 'supervision' }, problem, { auto: true });
        return;
      }
      rt.exhausted = false;
    }

    // 2) les applications du poste
    const apps = (o.apps || []).filter((a) => a.enabled !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (!apps.length || s.online !== true || !ON.includes(s.power)) return;
    if (now - rt.onlineSince < ms(o.bootGraceSec ?? 20) || now < rt.hold) return;
    for (const a of apps) {
      const st = this.#ap(rt, a.id);
      if (await this.#check(it, a, st)) {
        if (st.state !== 'up') { st.state = 'up'; st.since = Date.now(); st.msg = ''; }
        st.fails = 0; st.failedRec = 0; rt.started.add(a.id);
        continue;
      }
      st.fails++;
      if (!rt.started.has(a.id) && a.start && a.autoStart !== false) {      // démarrage normal du poste : dans l'ordre, avec délai
        try { await this.#launch(it, a, st, 'démarrage du poste'); } catch (e) { st.msg = e.message; this.#log(it, 'application lancée', `${a.name || a.id} — ÉCHEC : ${e.message}`, false); }
        rt.started.add(a.id); rt.hold = Date.now() + ms(a.delaySec ?? 5);
        return;
      }
      st.state = 'down'; st.since = st.since || now; st.msg = 'ne répond plus';
      if (st.fails < (a.failsBefore ?? 2) || a.restart?.auto === false || !a.start) { if (!a.start && st.fails >= (a.failsBefore ?? 2) && a.restart?.auto !== false) await this.#escalate(id, it, a, st, rt); continue; }
      st.recs = st.recs.filter((t) => now - t < 3600_000);
      if (st.recs.length >= (a.restart?.maxPerHour ?? 3)) { st.msg = 'relances trop fréquentes'; await this.#escalate(id, it, a, st, rt); return; }
      st.recs.push(now);
      let ok = false;
      try { ok = await this.#restartApp(it, a, st, 'application tombée'); } catch (e) { st.msg = e.message; }
      this.#log(it, 'application relancée', `${a.name || a.id} — ${ok ? 'de nouveau active' : 'ne repart pas'}`, ok);
      if (!ok && ++st.failedRec >= (a.restart?.rebootAfter ?? 2)) await this.#escalate(id, it, a, st, rt);
      return;
    }
  }

  async #escalate(id, it, a, st, rt) {
    if (a.restart?.reboot === false || !this.canRestart(id)) { st.msg = 'intervention nécessaire'; return; }
    if (!this.#budgetLeft(id, it.def.options.watchdog?.maxPerDay ?? 3)) { st.msg = 'intervention nécessaire (relances du jour épuisées)'; rt.exhausted = true; return; }
    this.#spend(id);
    await this.restartDevice(id, { source: 'supervision' }, `application « ${a.name || a.id} » ne repart pas`, { auto: true });
  }

  // ── lecture ──
  summary() {
    const out = {};
    for (const [id, it] of this.fleet.items) {
      const o = it.def.options, rt = this.rt.get(id);
      const apps = (o.apps || []).map((a) => {
        const st = rt?.apps.get(a.id);
        return { id: a.id, name: a.name || a.id, enabled: a.enabled !== false, state: a.enabled === false ? 'off' : (st?.state || 'unknown'), msg: st?.msg || '', since: st?.since || 0, beat: a.check?.type === 'heartbeat' ? this.lastBeat(id, a.id) : undefined, canStart: !!a.start, canStop: !!this.#stopArgv(it, a) };
      });
      if (apps.length || o.watchdog || this.canRestart(id)) out[id] = { apps, restartable: this.canRestart(id), watchdog: !!o.watchdog, problem: rt?.devProblem || null, exhausted: !!rt?.exhausted, beat: o.watchdog?.heartbeat ? this.lastBeat(id) : undefined };
    }
    return out;
  }
  alerts() {
    const out = [];
    for (const [id, it] of this.fleet.items) {
      const rt = this.rt.get(id); if (!rt) continue;
      if (rt.exhausted) out.push({ id, name: it.def.name, level: 'erreur', text: 'relances automatiques épuisées pour aujourd\'hui : intervention nécessaire' });
      else if (rt.devProblem) out.push({ id, name: it.def.name, level: 'attention', text: `problème détecté : ${rt.devProblem}` });
      for (const a of it.def.options.apps || []) {
        const st = rt.apps.get(a.id);
        if (st?.state === 'down' && a.enabled !== false && st.msg) out.push({ id, name: `${it.def.name} · ${a.name || a.id}`, level: st.msg.startsWith('intervention') ? 'erreur' : 'attention', text: st.msg });
      }
    }
    return out;
  }
}
