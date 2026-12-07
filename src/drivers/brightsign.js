import { Generic } from './generic.js';
import { httpRequest } from '../util.js';

/**
 * Lecteurs BrightSign.
 *  - Supervision et redémarrage : API locale « DWS » (HTTPS, authentification digest, identifiant « admin »,
 *    mot de passe par défaut = numéro de série). Désactivée par défaut depuis BrightSignOS 9.0.218 / 9.1.75 :
 *    à activer sur le lecteur (ou via la configuration du lecteur).
 *  - Pause / reprise / changement de contenu : le DWS ne les expose pas ; ils passent par des messages UDP/TCP
 *    que la PRÉSENTATION du lecteur doit prévoir (chaînes à définir dans BrightAuthor:connected) → options.commands.
 *  - Un BrightSign n'a pas de « mise hors tension » : on l'alimente par une prise NETIO (champ options.meter / scène).
 * options : { dws:{ user:'admin', password:'<série>', port }, commands:{…} }
 */
export class BrightSign extends Generic {
  static caps = ['power', 'pause', 'resume', 'volume', 'mute', 'input', 'command'];
  #url(p) { const d = this.o.dws || {}; return `${d.http ? 'http' : 'https'}://${this.def.host}${d.port ? ':' + d.port : ''}/api/v1/${p}`; }
  #dws(p, method = 'GET') {
    const d = this.o.dws;
    return httpRequest(this.#url(p), { method, insecureTls: true, digest: d?.password !== undefined ? { user: d.user || 'admin', password: d.password } : undefined });
  }
  async status() {
    if (!this.o.dws) return super.status();
    const r = await this.#dws('health');
    if (r.status === 401) throw new Error('mot de passe DWS refusé');
    if (r.status !== 200) throw new Error(`DWS : HTTP ${r.status}`);
    let st = 'active'; try { st = JSON.parse(r.text)?.data?.result?.status || st; } catch {}
    return { power: this.last ?? 'on', online: true, detail: { dws: st } };
  }
  async command(name, v) {
    if (name === 'reboot') {
      if (!this.o.dws) throw new Error('DWS non configuré');
      const r = await this.#dws('control/reboot', 'PUT');
      if (r.status !== 200) throw new Error(`redémarrage refusé (HTTP ${r.status})`);
      return;
    }
    return super.command(name, v);
  }
}
