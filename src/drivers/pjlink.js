import crypto from 'node:crypto';
import { openTcp, readLine } from '../util.js';

/** Vidéoprojecteurs PJLink classe 1 (TCP 4352), avec ou sans mot de passe. */
export class PJLink {
  static caps = ['power', 'mute', 'input'];
  constructor(def) { this.def = def; this.o = def.options || {}; }

  async #session(fn) {
    const c = await openTcp(this.def.host, this.def.port || 4352, 4000);
    try {
      const hello = await readLine(c, 4000);
      let prefix = '';
      if (hello.startsWith('PJLINK 1')) {
        const rand = hello.split(' ')[2] || '';
        prefix = crypto.createHash('md5').update(rand + (this.o.password || '')).digest('hex');
      } else if (!hello.startsWith('PJLINK 0')) throw new Error('réponse PJLink inattendue');
      let first = true;
      const send = async (cmd) => {
        c.write(Buffer.from((first ? prefix : '') + cmd + '\r'));
        first = false;
        const line = await readLine(c, 4000);
        if (/^PJLINK ERRA/.test(line)) throw new Error('mot de passe PJLink refusé');
        const m = line.match(/^%\d(\w{4})=(.*)$/);
        if (!m) throw new Error('réponse PJLink invalide');
        if (/^ERR[1-4]$/.test(m[2])) {
          const e = new Error({ ERR1: 'commande inconnue', ERR2: 'paramètre refusé', ERR3: 'indisponible (chauffe/refroidissement ?)', ERR4: 'panne du projecteur' }[m[2]]);
          e.busy = m[2] === 'ERR3'; e.pj = m[2];
          throw e;
        }
        return m[2];
      };
      return await fn(send);
    } finally { c.close(); }
  }

  status() {
    return this.#session(async (send) => {
      const power = ({ 0: 'off', 1: 'on', 2: 'cooling', 3: 'warming' })[await send('%1POWR ?')] ?? 'unknown';
      const out = { power, online: true, detail: {} };
      if (power === 'on') { try { out.mute = ['11', '21', '31'].includes(await send('%1AVMT ?')); } catch {} } // 11 = image coupée, 21 = son, 31 = les deux
      try { out.detail.lampHours = parseInt(await send('%1LAMP ?'), 10); } catch {}
      try { const e = await send('%1ERST ?'); if (/[12]/.test(e)) out.detail.fault = e; } catch {}
      return out;
    });
  }
  power(on) { return this.#session((send) => send(`%1POWR ${on ? 1 : 0}`)); }
  // Certains projecteurs ne gèrent que la coupure d'image (11/10) : repli automatique si « 31/30 » est refusé.
  mute(on) {
    return this.#session(async (send) => {
      try { await send(`%1AVMT ${on ? 31 : 30}`); } catch (e) { if (e.pj !== 'ERR2') throw e; await send(`%1AVMT ${on ? 11 : 10}`); }
    });
  }
  input(v) { return this.#session((send) => send(`%1INPT ${v}`)); }
}
