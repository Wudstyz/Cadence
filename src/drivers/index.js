import { PJLink } from './pjlink.js';
import { SamsungMDC } from './samsung.js';
import { LGDisplay } from './lg.js';
import { Netio } from './netio.js';
import { PC } from './pc.js';
import { Generic } from './generic.js';
import { BrightSign } from './brightsign.js';
import { Sim } from './sim.js';

/** Catalogue des types d'appareils (libellé affiché, port par défaut, classe). */
export const TYPES = {
  pjlink:  { label: 'Vidéoprojecteur (PJLink)', cls: PJLink, port: 4352 },
  samsung: { label: 'Écran Samsung (MDC)', cls: SamsungMDC, port: 1515 },
  lg:      { label: 'Écran LG', cls: LGDisplay, port: 9761 },
  netio:   { label: 'Prise NETIO (multiprise)', cls: Netio, port: 80 },
  pc:      { label: 'PC Windows / Linux (réveil réseau)', cls: PC, port: null },
  brightsign: { label: 'Lecteur BrightSign (DWS + commandes UDP)', cls: BrightSign, port: null },
  generic: { label: 'Équipement réseau à commandes libres (ampli, DSP, lecteur WaveSystem…)', cls: Generic, port: null },
  sim:     { label: 'Simulé (démo / essais)', cls: Sim, port: null },
};

export function makeDriver(def) {
  const t = TYPES[def.type];
  if (!t) throw new Error(`type d'appareil inconnu : ${def.type}`);
  return new t.cls(def);
}
/** Commandes d'un appareil simulé selon le matériel imité (options.simulates) ; sans précision : toutes. */
const SIM_CAPS = { power: ['power'], pc: ['power'], projector: ['power', 'mute', 'input'], screen: ['power', 'volume', 'mute', 'input'],
  video: ['power', 'pause', 'resume', 'volume', 'mute'], audio: ['power', 'pause', 'resume', 'volume', 'mute'], amp: ['power', 'volume', 'mute'] };
export const capsOf = (def) => {
  const t = TYPES[def.type];
  if (!t) return [];
  let caps = [...t.cls.caps];
  if (def.type === 'generic' || def.type === 'brightsign') {
    const c = def.options?.commands || {};
    caps = caps.filter((k) => ({ power: c.power_on || c.power_off, volume: c.volume, mute: c.mute_on || c.mute_off, pause: c.pause, resume: c.resume, input: c.input, command: true })[k]);
    if (def.type === 'brightsign' && !caps.includes('command')) caps.push('command');
  }
  if (def.type === 'sim' && SIM_CAPS[def.options?.simulates]) caps = SIM_CAPS[def.options.simulates];
  if (def.type === 'pc') caps = caps.filter((k) => k !== 'command' || def.options?.commands);
  return caps;
};
