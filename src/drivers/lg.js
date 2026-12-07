import { openTcp, readLine } from '../util.js';

const hex = (n) => Math.round(n).toString(16).padStart(2, '0');

/** Écrans professionnels LG : commandes « série » (ka, kf, ke, xb) sur TCP (9761 par défaut). */
export class LGDisplay {
  static caps = ['power', 'volume', 'mute', 'input', 'command'];
  constructor(def) { this.def = def; this.set = hex(def.options?.setId ?? 0); }

  async xfer(cmd, data) {
    const c = await openTcp(this.def.host, this.def.port || 9761, 4000);
    try {
      c.write(Buffer.from(`${cmd} ${this.set} ${data}\r`));
      const line = await readLine(c, 4000);
      const m = line.match(/^(\w) (\w\w) (OK|NG)(\w\w)/i);
      if (!m) throw new Error('réponse LG invalide');
      if (m[3].toUpperCase() === 'NG') throw new Error('commande refusée par l\'écran');
      return parseInt(m[4], 16);
    } finally { c.close(); }
  }
  async status() {
    const p = await this.xfer('ka', 'ff');
    const out = { power: p === 1 ? 'on' : 'off', online: true };
    if (out.power === 'on') {
      try { out.volume = await this.xfer('kf', 'ff'); } catch {}
      try { out.mute = (await this.xfer('ke', 'ff')) === 0; } catch {}
    }
    return out;
  }
  async power(on) { await this.xfer('ka', on ? '01' : '00'); }
  async volume(v) { await this.xfer('kf', hex(v)); }
  async mute(on) { await this.xfer('ke', on ? '00' : '01'); } // LG : 00 = son coupé
  async input(v) { await this.xfer('xb', typeof v === 'number' ? hex(v) : String(v)); } // ex. 90 = HDMI 1
}

LGDisplay.prototype.command = async function (name, v) {
  // kd : image coupée (écran noir, rétroéclairage éteint) ; km : verrouillage de la télécommande et des touches
  if (name === 'screenMute') return void await this.xfer('kd', v === 'off' || v === false ? '00' : '01');
  if (name === 'remoteLock') return void await this.xfer('km', v === 'off' || v === false ? '00' : '01');
  throw new Error(`commande LG inconnue : ${name}`);
};
