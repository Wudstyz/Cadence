import { timeScale } from '../util.js';

/** Appareil simulé (démo, essais) : chauffe et refroidissement réalistes, panne injectable. */
export class Sim {
  static caps = ['power', 'volume', 'mute', 'pause', 'resume', 'input', 'command'];
  constructor(def) {
    this.def = def; this.o = def.options || {};
    this.target = 'off'; this.since = 0; this.vol = 30; this.muted = false; this.paused = false;
  }
  get transition() { return (this.o.transitionSec ?? 20) * 1000 * timeScale(); }
  #fail() { if (this.o.failing) throw new Error('simulation : appareil en panne'); }
  async status() {
    this.#fail();
    const elapsed = Date.now() - this.since;
    let power = this.target;
    if (this.since && elapsed < this.transition) power = this.target === 'on' ? 'warming' : 'cooling';
    return { power, online: true, volume: this.vol, mute: this.muted, watts: this.o.measure ? (power === 'on' ? this.o.watts || 100 : 1) : undefined,
      detail: this.paused ? { paused: true } : {} };
  }
  async power(on) {
    this.#fail();
    const s = await this.status();
    if ((s.power === 'warming' || s.power === 'cooling') && this.o.strict) { const e = new Error('indisponible (chauffe/refroidissement)'); e.busy = true; throw e; }
    const t = on ? 'on' : 'off';
    if (this.target !== t) { this.target = t; this.since = Date.now(); }
  }
  async volume(v) { this.#fail(); this.vol = v; }
  async mute(on) { this.#fail(); this.muted = on; }
  async pause() { this.#fail(); this.paused = true; }
  async resume() { this.#fail(); this.paused = false; }
  async input() { this.#fail(); }
  async command() { this.#fail(); }
}
