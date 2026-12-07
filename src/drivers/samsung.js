import { openTcp } from '../util.js';

const CMD = { power: 0x11, volume: 0x12, mute: 0x13, input: 0x14 };

/** Écrans professionnels Samsung, protocole MDC sur TCP 1515. */
export function mdcPacket(cmd, id, data = []) {
  const body = [cmd, id, data.length, ...data];
  const sum = body.reduce((a, b) => a + b, 0) & 0xff;
  return Buffer.from([0xaa, ...body, sum]);
}

export class SamsungMDC {
  static caps = ['power', 'volume', 'mute', 'input'];
  constructor(def) { this.def = def; this.id = Number(def.options?.displayId ?? 0); }

  async #xfer(cmd, data = []) {
    const c = await openTcp(this.def.host, this.def.port || 1515, 4000);
    try {
      c.write(mdcPacket(cmd, this.id, data));
      const r = await c.read((b) => (b.length >= 5 && b[0] === 0xaa && b.length >= 5 + b[3] ? 5 + b[3] : 0), 4000);
      // r = AA FF id len 'A'|'N' cmd valeurs... checksum
      const payload = r.subarray(4, r.length - 1);
      if (payload[0] !== 0x41) throw new Error('commande refusée par l\'écran');
      return payload.subarray(2);
    } finally { c.close(); }
  }
  async status() {
    const p = await this.#xfer(CMD.power);
    const out = { power: p[0] === 1 ? 'on' : 'off', online: true };
    if (out.power === 'on') {
      try { out.volume = (await this.#xfer(CMD.volume))[0]; } catch {}
      try { out.mute = (await this.#xfer(CMD.mute))[0] === 1; } catch {}
    }
    return out;
  }
  async power(on) { await this.#xfer(CMD.power, [on ? 1 : 0]); }
  async volume(v) { await this.#xfer(CMD.volume, [Math.round(v)]); }
  async mute(on) { await this.#xfer(CMD.mute, [on ? 1 : 0]); }
  async input(v) { await this.#xfer(CMD.input, [typeof v === 'string' ? parseInt(v, 16) : v]); }
}
