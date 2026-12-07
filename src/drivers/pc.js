import { udpSend, tcpProbe, runCommand, sleep } from '../util.js';

export function magicPacket(mac) {
  const m = Buffer.from(String(mac).replace(/[^0-9a-f]/gi, ''), 'hex');
  if (m.length !== 6) throw new Error('adresse MAC invalide');
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(m)]);
}

/**
 * PC Windows / Linux : réveil réseau (WoL), arrêt et relance d'application par commandes.
 * options : mac, broadcast, probePort (22, 3389, 445…), shutdown:[argv], commands:{ restartApp:[argv] }
 * Ex. arrêt : ["ssh","-o","BatchMode=yes","musee@{host}","sudo","shutdown","-h","now"]
 * Windows : ["ssh","musee@{host}","shutdown","/s","/t","0"]  ou  ["net","rpc","shutdown","-I","{host}","-U","user%pass"]
 */
export class PC {
  static caps = ['power', 'command'];
  constructor(def) { this.def = def; this.o = def.options || {}; }
  async status() {
    const port = this.o.probePort || 22;
    const up = await tcpProbe(this.def.host, port, 1500);
    return { power: up ? 'on' : 'off', online: true };
  }
  async power(on) {
    if (on) {
      const pkt = magicPacket(this.o.mac);
      for (let i = 0; i < 3; i++) { await udpSend(this.o.broadcast || '255.255.255.255', 9, pkt, { broadcast: true }); await sleep(150); }
    } else {
      await runCommand(this.o.shutdown, { host: this.def.host });
    }
  }
  async command(name) {
    const argv = this.o.commands?.[name];
    if (!argv) throw new Error(`commande « ${name} » non configurée`);
    return runCommand(argv, { host: this.def.host });
  }
}
