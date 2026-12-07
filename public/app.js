// Cadence — interface tablette. Aucune dépendance ; tout le texte dynamique passe par textContent (pas d'innerHTML).
const app = document.getElementById('app');
const ROLE = { agent: 1, regisseur: 2, technicien: 3 };
const ROLE_LABEL = { agent: 'Agent', regisseur: 'Régisseur', technicien: 'Technicien' };
const DAYS = [['mon', 'Lundi'], ['tue', 'Mardi'], ['wed', 'Mercredi'], ['thu', 'Jeudi'], ['fri', 'Vendredi'], ['sat', 'Samedi'], ['sun', 'Dimanche']];
const POWER = { on: 'Allumé', off: 'Éteint', warming: 'Démarrage…', cooling: 'Refroidissement…', unknown: '—' };

let S = null, view = 'home', adminTab = 'devices', timer = null;
const can = (r) => S && ROLE[S.user.role] >= ROLE[r];

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
function toast(msg, bad) { const t = h('div', { class: 'toast' + (bad ? ' bad' : '') }, msg); document.body.append(t); setTimeout(() => t.remove(), bad ? 5000 : 2500); }
async function api(method, path, body) {
  const r = await fetch(path, { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'cadence' }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401 && path !== '/api/login') { S = null; stop(); renderLogin(); throw new Error('Session expirée'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
}
const act = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg); await refresh(); return r; } catch (e) { toast(e.message, true); } };
const fmtTime = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const fmtDay = (t) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

// ───────────── connexion par code à 6 chiffres ─────────────
/**
 * Clavier « façon banque » : à chaque touche, les chiffres changent de place. Le serveur a tiré 6 dispositions ;
 * on ne lui envoie que les POSITIONS touchées, jamais les chiffres.  onDone(positions) quand 6 touches sont saisies.
 */
function pinPad(keypad, title, onDone) {
  let taps = [];
  const dots = h('div', { class: 'dots' }, Array.from({ length: 6 }, () => h('i')));
  const keys = h('div', { class: 'keys' });
  const root = h('div', { class: 'pad' }, title ? h('div', { class: 'title' }, title) : null, dots, keys);
  const draw = () => {
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i < taps.length));
    const layout = keypad.layouts[Math.min(taps.length, 5)];
    const key = (pos) => h('button', { class: 'key', type: 'button', onclick: () => press(pos) }, String(layout[pos]));
    keys.replaceChildren(...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(key),
      h('button', { class: 'key fn', type: 'button', onclick: () => { taps = []; draw(); } }, 'Effacer'), key(9),
      h('button', { class: 'key fn', type: 'button', 'aria-label': 'Effacer le dernier chiffre', onclick: () => { taps.pop(); draw(); } }, '⌫'));
  };
  const press = (pos) => {
    if (taps.length >= 6) return;
    taps.push(pos); draw();
    if (taps.length === 6) { root.classList.add('busy'); setTimeout(() => onDone([...taps]), 160); }
  };
  const onKey = (e) => {
    if (!root.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (/^\d$/.test(e.key) && taps.length < 6) press(keypad.layouts[taps.length].indexOf(+e.key));
    else if (e.key === 'Backspace') { taps.pop(); draw(); } else if (e.key === 'Escape') { taps = []; draw(); }
  };
  document.addEventListener('keydown', onKey);
  root.fail = () => { taps = []; root.classList.remove('busy'); root.classList.add('bad'); setTimeout(() => root.classList.remove('bad'), 400); draw(); };
  draw();
  return root;
}

async function renderLogin(msg = '') {
  let k;
  try { k = await api('GET', '/api/keypad'); }
  catch (e) { app.replaceChildren(h('div', { class: 'login' }, h('h1', {}, 'Cadence'), h('div', { class: 'err' }, e.message), h('button', { class: 'btn', onclick: () => renderLogin() }, 'Réessayer'))); return; }
  if (k.setup) return renderSetup(k);
  const err = h('div', { class: 'err' }, msg);
  const pad = pinPad(k, 'Saisissez votre code', async (taps) => {
    try { await api('POST', '/api/login', { keypad: k.id, taps }); await boot(); }
    catch (e) { renderLogin(e.message); }
  });
  app.replaceChildren(h('div', { class: 'login' },
    h('img', { src: '/icon.png', alt: '' }), h('h1', {}, 'Cadence'), h('div', { class: 'dim' }, 'Régie d\'exposition'),
    h('div', { class: 'card', style: 'margin-top:24px' }, pad, err)));
}

/** Premier démarrage : la première personne qui choisit son code devient l'administrateur. */
async function renderSetup(k1, msg = '') {
  const name = h('input', { class: 'name', type: 'text', placeholder: 'Votre nom', autocomplete: 'name', maxlength: 40 });
  const err = h('div', { class: 'err' }, msg);
  const card = h('div', { class: 'card', style: 'margin-top:24px' });
  app.replaceChildren(h('div', { class: 'login' },
    h('img', { src: '/icon.png', alt: '' }), h('h1', {}, 'Bienvenue'),
    h('div', { class: 'dim' }, 'Première utilisation : choisissez votre code à 6 chiffres. Vous serez l\'administrateur ; c\'est vous qui définirez ensuite les codes des autres personnes.'), name, card));
  const step1 = (k) => card.replaceChildren(pinPad(k, 'Choisissez votre code', async (taps) => {
    if (!name.value.trim()) { err.textContent = 'Indiquez d\'abord votre nom.'; name.focus(); return renderSetup(await api('GET', '/api/keypad'), 'Indiquez d\'abord votre nom.'); }
    let k2; try { k2 = await api('GET', '/api/keypad'); } catch (e) { err.textContent = e.message; return; }
    card.replaceChildren(pinPad(k2, 'Confirmez votre code', async (taps2) => {
      try { await api('POST', '/api/setup', { display: name.value.trim(), keypad: k.id, taps, keypad2: k2.id, taps2 }); await boot(); }
      catch (e) { renderSetup(await api('GET', '/api/keypad'), e.message); }
    }), err);
  }), err);
  step1(k1);
}

// ───────────── structure ─────────────
const TABS = [['home', 'Accueil', 'agent', '🏠'], ['devices', 'Appareils', 'regisseur', '🎛️'], ['calendar', 'Calendrier', 'agent', '📅'], ['energy', 'Consommation', 'regisseur', '⚡'], ['journal', 'Journal', 'technicien', '📜'], ['admin', 'Réglages', 'technicien', '🛠️'], ['help', 'Aide', 'agent', '❓'], ['about', 'À propos', 'agent', 'ℹ️']];
// familles d'appareils : icône, nom, couleur
const KINDS = { projector: ['📽️', 'Projecteur', '#ff8a4c'], screen: ['🖥️', 'Écran', '#6ea8ff'], video: ['🎬', 'Lecteur vidéo', '#f472b6'], audio: ['🎵', 'Lecteur audio', '#c084fc'], amp: ['🔊', 'Ampli / son', '#facc15'], pc: ['💻', 'Ordinateur', '#2dd4bf'], power: ['🔌', 'Prise électrique', '#fb7185'], other: ['⚙️', 'Autre', '#97a3c7'] };
const TYPE_KIND = { pjlink: 'projector', samsung: 'screen', lg: 'screen', netio: 'power', pc: 'pc', brightsign: 'video' };
const guessKind = (name) => (/proj/i.test(name) ? 'projector' : /[ée]cran|moniteur/i.test(name) ? 'screen' : /ampli|son|enceinte|audio/i.test(name) ? 'amp' : /lecteur|player|vid[ée]o/i.test(name) ? 'video' : /\bpc\b|ordi|borne/i.test(name) ? 'pc' : /prise|multiprise/i.test(name) ? 'power' : 'other');
const kindOf = (d) => (KINDS[d.icon] ? d.icon : TYPE_KIND[d.type] || guessKind(d.name || ''));
const kindIcon = (d, big) => { const k = KINDS[kindOf(d)]; return h('span', { class: 'kic' + (big ? ' lg' : ''), style: `--kc:${k[2]}`, title: k[1] }, k[0]); };
const ZONE_COLORS = ['#ff8a4c', '#4fd18b', '#6ea8ff', '#c084fc', '#f472b6', '#facc15', '#2dd4bf', '#fb7185'];
const statePill = (d) => { const c = dotClass(d) || 'unk'; return h('span', { class: 'pill ' + c }, stateText(d)); };


function renderShell() {
  if (!S) return;
  const clock = h('span', { class: 'clock', id: 'clock' });
  const head = h('header', {}, h('img', { src: '/icon.png', alt: '' }),
    h('div', {}, h('div', { class: 'site' }, S.site), h('div', { class: 'sub' }, `${S.user.display} · ${ROLE_LABEL[S.user.role]}`)),
    h('span', { class: 'grow' }), clock,
    h('button', { class: 'btn sm', onclick: async () => { await api('POST', '/api/logout').catch(() => {}); S = null; stop(); renderLogin(); } }, 'Déconnexion'));
  const nav = h('nav', {}, TABS.filter(([, , r]) => can(r)).map(([k, l, , ic]) => h('button', { class: k === view ? 'on' : '', onclick: () => { view = k; renderShell(); } }, h('span', { class: 'ni' }, ic), l)));
  const main = h('main', { id: 'main' });
  app.replaceChildren(head, nav, main);
  tickClock();
  renderView();
}
function tickClock() { const c = document.getElementById('clock'); if (c) c.textContent = new Date().toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
function renderView() {
  const main = document.getElementById('main'); if (!main) return;
  const fn = { home: viewHome, devices: viewDevices, calendar: viewCalendar, energy: viewEnergy, journal: viewJournal, admin: viewAdmin, about: viewAbout, help: viewHelp }[view];
  main.replaceChildren(...[].concat(fn()));
}

// ───────────── accueil ─────────────
const PRESET_STYLE = { Muet: ['🔇', 'grey'], Bas: ['🔈', 'blue'], Normal: ['🔉', 'on-c'], Fort: ['🔊', 'primary'] };
const SCENE_HINT = { open: 'Allume toute l\'exposition', close: 'Éteint toute l\'exposition', maintenance: 'Pour les interventions techniques', custom: '' };
function viewHome() {
  const out = [];
  const open = S.open, next = S.next, maint = S.mode === 'maintenance';
  out.push(h('div', { class: 'banner ' + (maint ? 'maint' : open ? 'open' : 'closed') },
    h('div', { class: 'em' }, maint ? '🔧' : open ? '☀️' : '🌙'),
    h('div', { class: 'grow' },
      h('div', { class: 'big' }, maint ? 'Maintenance' : open ? 'Ouvert au public' : 'Fermé'),
      h('div', { class: 'sub' }, maint ? 'Le planning automatique est suspendu.' : open ? `Fermeture à ${fmtTime(open.closePublic)}${open.label ? ' · ' + open.label : ''}` : next ? `Prochaine ouverture : ${fmtDay(next.at)} à ${fmtTime(next.at)}` : 'Aucune ouverture prévue')),
    h('div', {}, maint ? (can('regisseur') ? h('button', { class: 'btn', onclick: () => act(() => api('POST', '/api/mode', { mode: 'auto' }), 'Planning repris') }, 'Reprendre le planning') : null)
      : h('span', { class: 'chip', title: S.autoEnabled ? 'Cadence allume et éteint tout seul aux horaires du musée.' : 'Rien ne s\'allume ni ne s\'éteint tout seul.' }, S.autoEnabled ? '🤖 Tout se fait automatiquement' : '✋ Automatisme désactivé'))));

  if (S.running) {
    const r = S.running;
    out.push(h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, `⏳ ${r.name} en cours…`), h('div', { class: 'dim small' }, `Étape ${r.step} sur ${r.total}${r.label ? ' — ' + r.label : ''}`)),
      can('regisseur') ? h('button', { class: 'btn sm danger', onclick: () => act(() => api('POST', '/api/scenes/cancel'), 'Scène annulée') }, 'Annuler') : null),
      h('div', { class: 'progress' }, h('div', { style: `width:${Math.round((r.step / r.total) * 100)}%` }))));
  }
  for (const a of S.alerts) out.push(h('div', { class: 'alert ' + (a.level === 'attention' ? 'attention' : '') }, a.level === 'attention' ? '⚠️ ' : '🚨 ', h('strong', {}, a.name), ` — ${a.text}`));

  out.push(h('div', { class: 'scenes', style: 'margin-bottom:16px' }, S.scenes.map((sc) =>
    h('button', { class: `scene ${sc.kind}`, disabled: !!S.running && S.running.id === sc.id, onclick: () => {
      if (confirm(`Lancer « ${sc.name} » ?`)) act(() => api('POST', `/api/scenes/${sc.id}/run`), `${sc.name} lancé`);
    } }, h('span', { class: 'ic' }, sc.icon || '▶'), sc.name, SCENE_HINT[sc.kind] ? h('span', { class: 'hint' }, SCENE_HINT[sc.kind]) : null))));

  out.push(h('div', { class: 'card' }, h('h2', {}, '🎚️ Son et vidéos'), h('div', { class: 'help' }, 'Ces boutons agissent sur toute l\'exposition.'),
    h('div', { class: 'row' }, h('span', { class: 'dim' }, 'Volume :'), S.presets.map((p) => { const [ic, cl] = PRESET_STYLE[p] || ['🔊', 'violet']; return h('button', { class: 'btn ' + cl, onclick: () => act(() => api('POST', '/api/bulk', { action: 'volumePreset', value: p }), `Volume « ${p} »`) }, `${ic} ${p}`); }),
      h('span', { class: 'grow' }), h('span', { class: 'dim' }, 'Vidéos :'),
      h('button', { class: 'btn pink', onclick: () => act(() => api('POST', '/api/bulk', { action: 'pause' }), 'Vidéos en pause') }, '⏸ Mettre en pause'),
      h('button', { class: 'btn blue', onclick: () => act(() => api('POST', '/api/bulk', { action: 'resume' }), 'Vidéos relancées') }, '▶ Relancer'))));

  if (!S.devices.length) out.push(h('div', { class: 'card' }, h('h2', {}, 'Aucun appareil installé'), h('div', { class: 'dim' }, can('technicien') ? 'Aucun matériel n\'est marqué « présent ». Ajoutez-en ou réactivez-en dans Réglages → Appareils. Le calendrier, les comptes et le journal restent actifs.' : 'Aucun matériel n\'est installé pour le moment.')));
  const grid = h('div', { class: 'grid' });
  S.zones.forEach((z, i) => {
    const devs = S.devices.filter((d) => d.zone === z), on = devs.filter((d) => d.state.power === 'on').length;
    const zoneAct = (power) => act(() => api('POST', '/api/bulk', { target: { zone: z }, action: 'power', value: power }), `${z} : ${power === 'on' ? 'allumage' : 'extinction'}`);
    grid.append(h('div', { class: 'zone', style: `--zc:${ZONE_COLORS[i % ZONE_COLORS.length]}` }, h('h2', {}, '📍 ', z, h('span', { class: 'cnt' }, `${on} sur ${devs.length} allumé${on > 1 ? 's' : ''}`)),
      devs.map((d) => h('div', { class: 'dv' }, kindIcon(d), h('span', { class: 'grow' }, d.name), statePill(d))),
      can('regisseur') ? h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn sm on-c', onclick: () => confirm(`Allumer toute la zone « ${z} » ?`) && zoneAct('on') }, 'Tout allumer'), h('button', { class: 'btn sm off-c', onclick: () => confirm(`Éteindre toute la zone « ${z} » ?`) && zoneAct('off') }, 'Tout éteindre')) : null));
  });
  out.push(grid);
  return out;
}
const dotClass = (d) => (d.state.online === false ? 'err' : ['on', 'off', 'warming', 'cooling'].includes(d.state.power) ? d.state.power : '');
const stateText = (d) => (d.state.online === false ? 'injoignable' : POWER[d.state.power] || '—');

// ───────────── appareils ─────────────
function viewDevices() {
  const rows = S.devices.map((d) => {
    const c = d.caps, sp = S.supervision?.[d.id];
    const send = (action, value) => act(() => api('POST', `/api/devices/${d.id}/cmd`, { action, value }));
    const vol = c.includes('volume') ? h('span', { class: 'vol' }, '🔉 Volume', h('input', { type: 'range', min: 0, max: 100, value: d.state.volume ?? 30, 'aria-label': `Volume de ${d.name}`, onchange: (e) => send('volume', +e.target.value) })) : null;
    return h('div', { class: 'dev' }, kindIcon(d, true),
      h('div', {}, h('div', { class: 'nm' }, d.name), h('div', { class: 'dim small' }, `${KINDS[kindOf(d)][1]}${d.zone ? ' · ' + d.zone : ''}`),
        h('div', { style: 'margin-top:6px' }, statePill(d), d.state.watts != null ? h('span', { class: 'dim small' }, `  ${Math.round(d.state.watts)} W`) : null),
        d.state.error && d.state.online === false ? h('div', { class: 'dim small' }, d.state.error) : null,
        ...((sp?.apps || []).map((a) => h('div', { class: 'small', title: a.msg || '', style: 'margin-top:4px' }, h('span', { class: 'dot ' + ({ up: 'on', starting: 'warming', down: 'err' }[a.state] || '') }), `${a.name} : `, ({ up: 'en marche', starting: 'démarre…', down: a.msg || 'arrêtée', off: 'désactivée', unknown: 'état inconnu' })[a.state]))),
        sp?.problem ? h('div', { class: 'small', style: 'color:var(--bad)' }, `⚠ ${sp.problem}`) : null),
      h('div', { class: 'acts' },
        c.includes('power') ? [h('button', { class: 'btn sm on-c', onclick: () => send('power', 'on') }, 'Allumer'), h('button', { class: 'btn sm off-c', onclick: () => send('power', 'off') }, 'Éteindre')] : null,
        vol, c.includes('mute') ? h('button', { class: 'btn sm', onclick: () => send('mute', !d.state.mute) }, d.state.mute ? '🔈 Remettre le son' : '🔇 Couper le son') : null,
        c.includes('pause') ? h('button', { class: 'btn sm pink', onclick: () => send('pause') }, '⏸ Pause') : null, c.includes('resume') ? h('button', { class: 'btn sm blue', onclick: () => send('resume') }, '▶ Lecture') : null,
        ...(c.includes('command') && can('technicien') ? typeCommands(d, send) : []),
        ...supCommands(d)));
  });
  if (!rows.length) return h('div', { class: 'card' }, h('h2', {}, '🎛️ Appareils'), h('div', { class: 'dim' }, 'Aucun appareil installé.'));
  return h('div', { class: 'card' }, h('h2', {}, '🎛️ Appareils'), h('div', { class: 'help' }, 'Chaque appareil se commande ici, un par un. Pour tout allumer ou tout éteindre d\'un coup, utilisez l\'Accueil.'), rows);
}

function supCommands(d) {
  const sp = S.supervision?.[d.id];
  if (!sp || !can('regisseur')) return [];
  const call = (path, okMsg) => act(() => api('POST', path), okMsg);
  const out = [];
  for (const a of sp.apps) {
    if (!a.enabled) continue;
    out.push(h('span', { class: 'dim small' }, a.name + ' :'));
    if (a.canStart) out.push(h('button', { class: 'btn sm', title: 'Lancer', onclick: () => call(`/api/devices/${d.id}/apps/${a.id}/start`, `${a.name} lancée`) }, '▶'));
    out.push(h('button', { class: 'btn sm', title: 'Relancer', onclick: () => confirm(`Relancer « ${a.name} » ?`) && call(`/api/devices/${d.id}/apps/${a.id}/restart`, `${a.name} relancée`) }, '↻'));
    if (a.canStop) out.push(h('button', { class: 'btn sm', title: 'Arrêter', onclick: () => confirm(`Arrêter « ${a.name} » ?`) && call(`/api/devices/${d.id}/apps/${a.id}/stop`, `${a.name} arrêtée`) }, '■'));
  }
  if (sp.restartable) out.push(h('button', { class: 'btn sm', title: 'Redémarre uniquement cet appareil (commande, extinction puis rallumage, ou coupure de sa prise)', onclick: () => confirm(`Relancer « ${d.name} » ? Il sera indisponible quelques minutes.`) && call(`/api/devices/${d.id}/restart`, `${d.name} relancé`) }, '⟲ Redémarrer'));
  return out;
}

function typeCommands(d, send) {
  if (d.type === 'netio') return [
    h('button', { class: 'btn sm', title: 'Réarme le planning interne de la multiprise (calendrier de secours)', onclick: () => send('command', 'backupOn') }, '🛟 Secours : armer'),
    h('button', { class: 'btn sm', onclick: () => send('command', 'backupOff') }, 'Désarmer')];
  if (d.type === 'brightsign') return [h('button', { class: 'btn sm', onclick: () => confirm('Redémarrer ce lecteur ?') && send('command', 'reboot') }, '↻ Redémarrer')];
  if (!(d.commands || []).includes('restartApp')) return [];
  return [h('button', { class: 'btn sm', title: 'Relance l\'application qui tourne sur cet appareil', onclick: () => confirm('Relancer l\'application sur cet appareil ?') && send('command', 'restartApp') }, '↻ Relancer l\'appli')];
}

// ───────────── calendrier ─────────────
function viewCalendar() {
  const box = h('div', {}, h('div', { class: 'dim' }, 'Chargement…'));
  api('GET', '/api/calendar').then(({ calendar, upcoming, settings }) => {
    const today = new Date().toISOString().slice(0, 10), localToday = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const list = h('div', { class: 'card' }, h('h2', {}, 'Les 3 prochaines semaines'),
      upcoming.map((u) => h('div', { class: `cal-day ${u.date === localToday ? 'today' : ''} ${u.closed ? 'closed' : ''}` },
        h('span', { class: 'd' }, new Date(u.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })),
        h('span', {}, u.closed ? `Fermé${u.label && u.label !== 'Fermé' ? ' — ' + u.label : ''}` : `${u.open} – ${u.close}${u.label ? ' · ' + u.label : ''}`))),
      h('div', { class: 'dim small', style: 'margin-top:10px' }, `Les appareils s'allument ${settings.openLeadMin} min avant l'ouverture et s'éteignent ${settings.closeLagMin} min après la fermeture.`));
    const parts = [list];
    if (can('regisseur')) parts.push(exceptionsEditor(calendar));
    if (can('technicien')) parts.push(weeklyEditor(calendar));
    box.replaceChildren(...parts);
  }).catch((e) => box.replaceChildren(h('div', { class: 'alert' }, e.message)));
  return box;
}
function exceptionsEditor(cal) {
  const ex = [...cal.exceptions];
  const save = () => act(() => api('PUT', '/api/calendar', { exceptions: ex }), 'Calendrier enregistré').then(() => renderView());
  const from = h('input', { type: 'date' }), to = h('input', { type: 'date' }), kind = h('select', {}, h('option', { value: 'hours' }, 'Horaires spéciaux (nocturne…)'), h('option', { value: 'closed' }, 'Fermé')),
    open = h('input', { type: 'text', inputmode: 'numeric', placeholder: '10:00', value: '10:00' }), close = h('input', { type: 'text', inputmode: 'numeric', placeholder: '22:00 (ou 26:00)', value: '22:00' }), label = h('input', { type: 'text', placeholder: 'Libellé (ex. Nocturne, Jour férié)' });
  const add = () => {
    if (!from.value) return toast('Choisissez une date', true);
    const e = { from: from.value, to: to.value || from.value, label: label.value };
    if (kind.value === 'closed') e.closed = true; else { e.open = open.value; e.close = close.value; }
    ex.push(e); save();
  };
  return h('div', { class: 'card' }, h('h2', {}, 'Exceptions datées'),
    ex.length ? h('table', {}, h('tbody', {}, ex.map((e, i) => h('tr', {}, h('td', {}, e.from === e.to ? e.from : `${e.from} → ${e.to}`), h('td', {}, e.closed ? 'Fermé' : `${e.open} – ${e.close}`), h('td', {}, e.label || ''),
      h('td', {}, h('button', { class: 'btn sm danger', onclick: () => { ex.splice(i, 1); save(); } }, 'Supprimer')))))) : h('div', { class: 'dim' }, 'Aucune exception.'),
    h('h3', {}, 'Ajouter'), h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Du'), from), h('label', { class: 'f' }, h('span', {}, 'Au (facultatif)'), to), h('label', { class: 'f' }, h('span', {}, 'Type'), kind),
      h('label', { class: 'f' }, h('span', {}, 'Ouverture'), open), h('label', { class: 'f' }, h('span', {}, 'Fermeture'), close), h('label', { class: 'f' }, h('span', {}, 'Libellé'), label)),
    h('button', { class: 'btn primary', onclick: add }, 'Ajouter l\'exception'));
}
function weeklyEditor(cal) {
  const rows = DAYS.map(([k, l]) => {
    const w = cal.weekly[k];
    const on = h('input', { type: 'checkbox', checked: !!w }), o = h('input', { type: 'text', inputmode: 'numeric', value: w?.open || '10:00' }), c = h('input', { type: 'text', inputmode: 'numeric', value: w?.close || '18:00' }), lab = h('input', { type: 'text', value: w?.label || '', placeholder: 'ex. Nocturne' });
    return { k, on, o, c, lab, tr: h('tr', {}, h('td', {}, h('label', { class: 'row' }, on, l)), h('td', {}, o), h('td', {}, c), h('td', {}, lab)) };
  });
  const save = () => {
    const weekly = {}; for (const r of rows) weekly[r.k] = r.on.checked ? { open: r.o.value, close: r.c.value, ...(r.lab.value ? { label: r.lab.value } : {}) } : null;
    act(() => api('PUT', '/api/calendar', { weekly }), 'Semaine type enregistrée');
  };
  return h('div', { class: 'card' }, h('h2', {}, 'Semaine type (technicien)'), h('div', { class: 'dim small' }, 'Décochez le jour de fermeture hebdomadaire. Format HH:MM ; pour fermer après minuit, saisissez 24:30 ou 26:00 (= 2 h le lendemain).'),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Jour'), h('th', {}, 'Ouverture'), h('th', {}, 'Fermeture'), h('th', {}, 'Libellé'))), h('tbody', {}, rows.map((r) => r.tr))), h('div', { style: 'margin-top:12px' }, h('button', { class: 'btn primary', onclick: save }, 'Enregistrer')));
}

// ───────────── consommation ─────────────
function viewEnergy() {
  const m = h('input', { type: 'month', value: new Date().toISOString().slice(0, 7), style: 'max-width:200px' });
  const out = h('div', {});
  const load = async () => {
    try {
      const r = await api('GET', `/api/report?month=${m.value}`);
      out.replaceChildren(h('div', { class: 'row', style: 'margin:12px 0' }, h('strong', {}, `${r.label} — ${r.totalKwh.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} kWh`), h('span', { class: 'grow' }),
        h('a', { class: 'btn sm', href: `/api/report?month=${m.value}&format=csv` }, 'CSV'), h('a', { class: 'btn sm', href: `/api/report?month=${m.value}&format=pdf` }, 'PDF')),
        r.rows.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Appareil'), h('th', {}, 'Zone'), h('th', { class: 'num' }, 'kWh'), h('th', { class: 'num' }, 'Allumé (h)'), h('th', { class: 'num' }, 'Mesures'), h('th', {}, 'Source'))),
          h('tbody', {}, r.rows.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, x.zone), h('td', { class: 'num' }, x.kwh.toLocaleString('fr-FR', { maximumFractionDigits: 2 })), h('td', { class: 'num' }, x.hoursOn.toLocaleString('fr-FR', { maximumFractionDigits: 1 })), h('td', { class: 'num' }, `${Math.round(x.coverage)} %`), h('td', { class: 'dim' }, x.source))))) : h('div', { class: 'dim' }, 'Aucune mesure pour ce mois.'));
    } catch (e) { out.replaceChildren(h('div', { class: 'alert' }, e.message)); }
  };
  m.addEventListener('change', load); load();
  return h('div', { class: 'card' }, h('h2', {}, 'Consommation par appareil'), m, out);
}

// ───────────── journal ─────────────
function viewJournal() {
  const q = h('input', { type: 'text', placeholder: 'Rechercher (utilisateur, appareil, action…)' }), out = h('div', {});
  const load = async () => {
    const { rows } = await api('GET', `/api/audit?limit=300&q=${encodeURIComponent(q.value)}`);
    out.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, ['Date', 'Qui', 'Action', 'Cible', 'Détail'].map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.map((r) => h('tr', { style: r.ok ? '' : 'color:var(--bad)' }, h('td', { class: 'small' }, new Date(r.ts).toLocaleString('fr-FR')), h('td', {}, r.user, r.ip ? h('div', { class: 'dim small' }, r.ip) : null), h('td', {}, r.action), h('td', {}, r.target), h('td', { class: 'small dim' }, r.detail))))));
  };
  q.addEventListener('input', () => { clearTimeout(q._t); q._t = setTimeout(load, 300); });
  load().catch((e) => toast(e.message, true));
  return h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { class: 'grow', style: 'margin:0' }, 'Journal'), h('a', { class: 'btn sm', href: '/api/audit.csv' }, 'Exporter CSV'),
    h('button', { class: 'btn sm', onclick: async () => { const r = await api('GET', '/api/audit/verify'); toast(r.ok ? `Journal intact (${r.count} lignes)` : `Journal ALTÉRÉ à la ligne ${r.brokenAt}`, !r.ok); } }, 'Vérifier l\'intégrité')), h('div', { style: 'margin:12px 0' }, q), out);
}

// ───────────── aide ─────────────
function viewHelp() {
  const go = (v, tab) => h('button', { class: 'btn sm blue', onclick: () => { view = v; if (tab) adminTab = tab; renderShell(); } }, 'Y aller →');
  const card = (color, icon, titleText, lines, btn) => h('div', { class: 'zone', style: `--zc:${color};margin-bottom:14px` }, h('h2', {}, icon, ' ', titleText), h('ol', { style: 'margin:0 0 10px;padding-left:22px;line-height:1.7' }, lines.map((l) => h('li', {}, l))), btn || null);
  const out = [h('div', { class: 'banner closed', style: 'background:linear-gradient(120deg,#2563eb,#7c3aed 60%,#db2777)' }, h('div', { class: 'em' }, '❓'), h('div', { class: 'grow' }, h('div', { class: 'big' }, 'Comment ça marche ?'), h('div', { class: 'sub' }, `Guide pour le profil « ${ROLE_LABEL[S.user.role]} ». Chaque encadré explique une chose à faire, étape par étape.`)))];
  out.push(card('#4fd18b', '☀️', 'Ouvrir ou fermer l\'exposition', ['Allez sur l\'Accueil.', 'Appuyez sur le grand bouton vert « Ouvrir » (ou violet « Fermer »), puis confirmez.', 'Une barre montre l\'avancement : les appareils s\'allument les uns après les autres, cela peut prendre une à deux minutes.', 'Le bandeau du haut indique « Ouvert au public » ou « Fermé ». En temps normal vous n\'avez rien à faire : tout s\'allume et s\'éteint tout seul aux horaires du musée.'], go('home')));
  out.push(card('#facc15', '🔊', 'Régler le son, mettre les vidéos en pause', ['Sur l\'Accueil, dans « Son et vidéos », choisissez un volume : Muet, Bas, Normal ou Fort.', '« Mettre en pause » arrête toutes les vidéos (pour une annonce, une visite guidée). « Relancer » les fait repartir.'], go('home')));
  out.push(card('#6ea8ff', '🚦', 'Comprendre les couleurs', ['Pastille verte « Allumé » : l\'appareil fonctionne.', 'Pastille grise « Éteint » : il est éteint, c\'est normal en dehors des horaires.', 'Pastille orange qui clignote : il démarre ou refroidit, patientez.', 'Pastille rouge « injoignable » ou bandeau rouge : il y a un problème. Prévenez le régisseur ou le technicien.']));
  out.push(card('#c084fc', '📅', 'Voir les horaires', ['L\'onglet Calendrier montre les trois prochaines semaines : jours ouverts, horaires, fermetures.', can('regisseur') ? 'Pour un jour particulier (férié, nocturne, événement), ajoutez une « exception datée » : choisissez la date, « Fermé » ou des horaires spéciaux, puis « Ajouter ».' : 'Les horaires sont réglés par le régisseur.'], go('calendar')));
  if (can('regisseur')) {
    out.push(card('#ff8a4c', '🎛️', 'Commander un seul appareil', ['Ouvrez l\'onglet Appareils.', 'Chaque ligne est un appareil : « Allumer », « Éteindre », volume, pause.', 'Si un appareil est bloqué, « ⟲ Redémarrer » le relance tout seul sans toucher aux autres.', 'Pour allumer ou éteindre une salle entière, utilisez « Tout allumer » / « Tout éteindre » dans le cadre de la salle, sur l\'Accueil.'], go('devices')));
    out.push(card('#2dd4bf', '⚡', 'Suivre la consommation', ['L\'onglet Consommation affiche l\'électricité utilisée par chaque appareil sur le mois.', 'Les boutons CSV et PDF téléchargent le rapport. Un rapport est aussi enregistré automatiquement à chaque fin de mois.'], go('energy')));
    out.push(card('#fb7185', '🔧', 'Faire une intervention technique', ['Lancez la scène « Maintenance » : le planning automatique se met en pause, rien ne s\'allumera ni ne s\'éteindra tout seul.', 'Quand vous avez fini, appuyez sur « Reprendre le planning » dans le bandeau orange de l\'Accueil.'], go('home')));
  }
  if (can('technicien')) {
    out.push(card('#ff8a4c', '➕', 'Ajouter un appareil', ['Réglages → Appareils → « Ajouter un appareil ».', 'Choisissez la tuile qui correspond (projecteur, écran, lecteur…) : les réglages se remplissent tout seuls.', 'Donnez un nom, la salle (zone) et son adresse sur le réseau (IP), puis « Enregistrer ».', 'Appuyez sur « Tester » dans la liste : un message vert confirme que l\'appareil répond.', 'Décochez « Présent » si l\'appareil est retiré pour une exposition : il reste en mémoire.'], go('admin', 'devices')));
    out.push(card('#4fd18b', '🎬', 'Créer ou modifier une scène', ['Réglages → Scènes.', 'Chaque étape se lit comme une phrase : sur quoi ? faire quoi ? puis attendre combien de temps ?', '« Écart entre appareils » évite d\'allumer dix projecteurs à la même seconde.', 'Les flèches changent l\'ordre, la croix supprime une étape.'], go('admin', 'scenes')));
    out.push(card('#6ea8ff', '👥', 'Donner un code à quelqu\'un', ['Réglages → Comptes → « Ajouter une personne ».', 'Indiquez son nom et son profil : Agent (ouvre, ferme, son), Régisseur (commande chaque appareil, calendrier) ou Technicien (tout).', 'Laissez le code vide pour qu\'il soit tiré au hasard, puis communiquez-le : il n\'est affiché qu\'une fois.', 'Code oublié ? « Nouveau code » en donne un autre.'], go('admin', 'users')));
    out.push(card('#facc15', '🛟', 'Secours et alertes', ['Réglages → Secours : si ce poste tombe en panne, les multiprises peuvent allumer et éteindre seules. L\'écran donne les horaires à saisir dans chaque multiprise.', 'Réglages → Alertes : recevez un e-mail quand un appareil ne répond plus.', 'Onglet Journal : tout ce qui a été fait, par qui et quand.'], go('admin', 'backup')));
  }
  return out;
}

// ───────────── à propos ─────────────
function viewAbout() {
  const box = h('div', { class: 'card', style: 'text-align:center' }, h('div', { class: 'dim' }, 'Chargement…'));
  api('GET', '/api/about').then((a) => {
    const up = a.uptime >= 86400 ? `${Math.floor(a.uptime / 86400)} j ${Math.floor((a.uptime % 86400) / 3600)} h` : `${Math.floor(a.uptime / 3600)} h ${Math.floor((a.uptime % 3600) / 60)} min`;
    box.replaceChildren(h('img', { src: '/icon.png', alt: '', style: 'width:96px;border-radius:22px' }), h('h1', { style: 'margin:10px 0 0' }, a.name), h('div', { class: 'dim' }, `${a.tagline} · version ${a.version}`),
      h('div', { style: 'margin:22px 0 6px;font-size:19px' }, 'Conçu et développé par ', h('strong', {}, a.author)),
      h('div', {}, a.copyright), h('div', { class: 'dim', style: 'max-width:560px;margin:12px auto 0' }, a.license),
      h('div', { class: 'dim small', style: 'margin-top:22px' }, `${a.site} · ${a.devices} appareil${a.devices > 1 ? 's' : ''} · en marche depuis ${up}`, can('technicien') ? ` · ${a.platform} · Node ${a.node}` : ''));
  }).catch((e) => box.replaceChildren(h('div', { class: 'err' }, e.message)));
  return box;
}

// ───────────── secours des multiprises (technicien) ─────────────
async function adminBackup(body) {
  const b = await api('GET', '/api/admin/backup');
  const set = async (armed, ids) => {
    try { const r = await api('POST', '/api/admin/backup', { armed, ids }); const ko = r.results.filter((x) => !x.ok); toast(ko.length ? `${ko.length} prise(s) en échec : ${ko[0].error}` : (armed ? 'Calendrier de secours armé' : 'Calendrier de secours désarmé'), !!ko.length); }
    catch (e) { toast(e.message, true); }
    adminTab = 'backup'; renderView();
  };
  const state = (x) => x.armed === null ? h('span', { class: 'dim' }, 'jamais commandé d\'ici') : h('span', {}, h('span', { class: 'dot ' + (x.armed ? 'on' : 'off') }), x.armed ? 'armé' : 'désarmé', h('span', { class: 'dim small' }, ` · le ${new Date(x.since).toLocaleDateString('fr-FR')}`));
  body.replaceChildren(
    h('div', { class: 'card' }, h('h2', {}, 'Calendrier de secours des multiprises'),
      h('div', { class: 'dim' }, 'Si le poste Cadence tombe en panne, chaque multiprise NETIO peut allumer et éteindre ses prises toute seule, grâce à son planning interne. Les horaires se saisissent une fois dans la page web de la multiprise (NETIO ne permet pas de les envoyer à distance) ; d\'ici, vous armez ou désarmez ce planning.'),
      b.strips.length ? [h('div', { class: 'row', style: 'margin:14px 0' }, h('button', { class: 'btn primary', onclick: () => set(true) }, 'Armer toutes les prises'), h('button', { class: 'btn', onclick: () => confirm('Désarmer le calendrier de secours de toutes les prises ?') && set(false) }, 'Tout désarmer')),
        h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Prise'), h('th', {}, 'Secours'), h('th', {}, ''))), h('tbody', {}, b.strips.map((x) => h('tr', {},
          h('td', {}, h('strong', {}, x.name), h('div', { class: 'dim small' }, `${x.host} · prise ${x.outlet}${x.online === false ? ' · injoignable' : ''}`)), h('td', {}, state(x)),
          h('td', {}, h('button', { class: 'btn sm', onclick: () => set(true, [x.id]) }, 'Armer'), ' ', h('button', { class: 'btn sm', onclick: () => set(false, [x.id]) }, 'Désarmer'), ' ', h('a', { class: 'btn sm', href: `http://${x.host}${x.port && x.port !== 80 ? ':' + x.port : ''}/`, target: '_blank', rel: 'noopener' }, 'Ouvrir sa page web'))))))]
        : h('div', { class: 'alert attention', style: 'margin-top:12px' }, 'Aucune multiprise NETIO présente. Ajoutez-en dans Réglages → Appareils.')),
    h('div', { class: 'card' }, h('h2', {}, 'Horaires à saisir dans chaque multiprise'),
      h('div', { class: 'dim small', style: 'margin-bottom:8px' }, `Calculés d'après la semaine type du musée : allumage ${b.openLeadMin} min avant l'ouverture, extinction ${b.closeLagMin} min après la fermeture. Dans la page web NETIO : Schedules → créer un planning hebdomadaire avec ces heures, puis l'affecter à chaque prise (Outputs → Schedule).`),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Jour'), h('th', {}, 'Allumer à'), h('th', {}, 'Éteindre à'))), h('tbody', {}, b.weekly.map((d) => h('tr', {}, h('td', {}, d.label),
        d.closed ? h('td', { colspan: 2, class: 'dim' }, 'Fermé : rien à programmer') : [h('td', {}, h('strong', {}, d.on), d.onDay !== d.label ? h('span', { class: 'dim small' }, ` (${d.onDay})`) : null), h('td', {}, h('strong', {}, d.off), d.offDay !== d.label ? h('span', { class: 'dim small' }, ` (${d.offDay}, après minuit)`) : null)])))),
      h('div', { class: 'dim small', style: 'margin-top:10px' }, `Le planning de secours suit seulement la semaine type${b.exceptions ? ` : vos ${b.exceptions} exception(s) datée(s) (fermetures, nocturnes) n'y figurent pas` : ''}. Tant que Cadence fonctionne, c'est lui qui a le dernier mot (un jour de fermeture exceptionnelle, il éteint ce que la multiprise aurait allumé). Pensez à remettre ces horaires à jour si la semaine type change, et à régler l'heure de la multiprise (pas d'internet : serveur de temps local).`)));
}

// ───────────── alertes par e-mail (technicien) ─────────────
async function adminAlerts(body) {
  const s = await api('GET', '/api/admin/settings'), m = s.alertMail, sm = m.smtp || {};
  const f = { enabled: h('input', { type: 'checkbox', checked: !!m.enabled }), to: h('input', { type: 'text', value: (m.to || []).join(', '), placeholder: 'regie@musee.fr, technique@musee.fr' }), from: h('input', { type: 'text', value: m.from || '', placeholder: 'cadence@musee.fr' }),
    host: h('input', { type: 'text', value: sm.host || '', placeholder: 'ex. 192.168.1.10 ou smtp.musee.fr' }), port: h('input', { type: 'number', value: sm.port || 25 }),
    secure: h('select', {}, [['none', 'Aucun chiffrement (relais local, port 25)'], ['starttls', 'STARTTLS (port 587)'], ['tls', 'TLS (port 465)']].map(([v, l]) => h('option', { value: v, selected: v === (sm.secure || 'none') }, l))),
    user: h('input', { type: 'text', value: sm.user || '', autocomplete: 'off' }), pass: h('input', { type: 'password', placeholder: sm.hasPass ? '•••••• (inchangé)' : '', autocomplete: 'new-password' }),
    delayMin: h('input', { type: 'number', min: 0, value: m.delayMin ?? 5 }), repeatHours: h('input', { type: 'number', min: 0, value: m.repeatHours ?? 24 }) };
  const save = () => api('PUT', '/api/admin/settings', { alertMail: { enabled: f.enabled.checked, to: f.to.value.split(/[,;\s]+/).filter(Boolean), from: f.from.value.trim(), delayMin: +f.delayMin.value, repeatHours: +f.repeatHours.value,
    smtp: { host: f.host.value.trim(), port: +f.port.value, secure: f.secure.value, user: f.user.value, pass: f.pass.value } } });
  body.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Alertes par e-mail'),
    h('div', { class: 'dim', style: 'margin-bottom:10px' }, 'Quand un appareil ne répond plus, ne suit pas un ordre ou qu\'une application ne repart pas, Cadence prévient par e-mail, puis signale le retour à la normale. Il faut un serveur de messagerie joignable depuis ce poste : sans internet, celui du réseau du musée.'),
    h('label', { class: 'row', style: 'margin:8px 0 14px' }, f.enabled, 'Envoyer les alertes par e-mail'),
    h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Destinataires'), f.to), h('label', { class: 'f' }, h('span', {}, 'Expéditeur'), f.from), h('label', { class: 'f' }, h('span', {}, 'Serveur de messagerie (SMTP)'), f.host), h('label', { class: 'f' }, h('span', {}, 'Port'), f.port), h('label', { class: 'f' }, h('span', {}, 'Sécurité'), f.secure),
      h('label', { class: 'f' }, h('span', {}, 'Identifiant (si demandé)'), f.user), h('label', { class: 'f' }, h('span', {}, 'Mot de passe (si demandé)'), f.pass), h('label', { class: 'f' }, h('span', {}, 'Prévenir si le problème dure plus de (min)'), f.delayMin), h('label', { class: 'f' }, h('span', {}, 'Rappel tant qu\'il dure, toutes les (h, 0 = jamais)'), f.repeatHours)),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: async () => { try { await save(); toast('Alertes enregistrées'); adminTab = 'alerts'; renderView(); } catch (e) { toast(e.message, true); } } }, 'Enregistrer'),
      h('button', { class: 'btn', onclick: async () => { try { await save(); await api('POST', '/api/admin/alerts/test'); toast('Message d\'essai envoyé'); } catch (e) { toast(`Échec : ${e.message}`, true); } } }, 'Enregistrer et envoyer un essai'))));
}

// ───────────── réglages (technicien) ─────────────
function viewAdmin() {
  const tabs = [['devices', 'Appareils'], ['scenes', 'Scènes'], ['users', 'Comptes'], ['backup', 'Secours'], ['alerts', 'Alertes'], ['settings', 'Général']];
  const body = h('div', {});
  const draw = () => {
    ({ devices: adminDevices, scenes: adminScenes, users: adminUsers, backup: adminBackup, alerts: adminAlerts, settings: adminSettings })[adminTab](body);
  };
  draw();
  return [h('div', { class: 'row', style: 'margin-bottom:14px' }, tabs.map(([k, l]) => h('button', { class: 'btn sm' + (k === adminTab ? ' primary' : ''), onclick: () => { adminTab = k; renderView(); } }, l))), body];
}
const TEMPLATES = {
  pjlink: { password: '', watts: 300, standbyWatts: 0.5 },
  samsung: { displayId: 0, watts: 150, standbyWatts: 0.5 },
  lg: { setId: 0, watts: 150, standbyWatts: 0.5 },
  netio: { outlet: 1, user: '', password: '' },
  pc: { mac: 'AA:BB:CC:DD:EE:FF', broadcast: '192.168.1.255', probePort: 22, shutdown: ['ssh', '-o', 'BatchMode=yes', 'musee@{host}', 'sudo', 'shutdown', '-h', 'now'],
    commands: { restartApp: ['ssh', 'musee@{host}', 'systemctl', '--user', 'restart', 'lecteur'], reboot: ['ssh', '-o', 'BatchMode=yes', 'musee@{host}', 'sudo', 'reboot'] },
    exec: { mode: 'ssh', user: 'musee', os: 'linux' },
    apps: [{ id: 'lecteur', name: 'Lecteur vidéo', order: 1, start: ['systemctl', '--user', 'start', 'lecteur'], check: { type: 'process', name: 'lecteur' }, delaySec: 10, restart: { auto: true, maxPerHour: 3, rebootAfter: 2 } }],
    watchdog: { auto: true, failsBefore: 5, steps: ['command', 'power', 'feed'], stepWaitSec: 120, maxPerDay: 3 }, watts: 90, standbyWatts: 1 },
  generic: { _note: 'Chaînes à reprendre du manuel de l\'appareil (exemples à remplacer)', probe: { proto: 'tcp', port: 80 }, volumeMap: { min: 0, max: 100 }, commands: { power_on: { proto: 'udp', port: 5000, payload: 'power on\n' }, power_off: { proto: 'udp', port: 5000, payload: 'power off\n' }, pause: { proto: 'udp', port: 5000, payload: 'pause\n' }, resume: { proto: 'udp', port: 5000, payload: 'play\n' }, volume: { proto: 'udp', port: 5000, payload: 'volume {value}\n' } }, watts: 20 },
  brightsign: { dws: { user: 'admin', password: '<numéro de série du lecteur>' }, commands: { pause: { proto: 'udp', port: 5000, payload: '<message défini dans la présentation>' }, resume: { proto: 'udp', port: 5000, payload: '<message défini dans la présentation>' } }, watts: 15 },
  sim: { transitionSec: 10, watts: 100 },
};
// ── petits outils de formulaire ──
const getPath = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
const setPath = (o, p, v) => { const ks = p.split('.'); let x = o; for (const k of ks.slice(0, -1)) x = (x[k] && typeof x[k] === 'object') ? x[k] : (x[k] = {}); if (v === '' || v == null) delete x[ks.at(-1)]; else x[ks.at(-1)] = v; };
const slugify = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'appareil';
const PROFILE_KIND = { 'pc-supervise': 'pc', pjlink: 'projector', 'samsung-mdc': 'screen', 'lg-signage': 'screen', 'waves-eventplayer-mk2': 'audio', 'waves-evp380': 'video', 'waves-vp330': 'video', brightsign: 'video', 'biamp-tesira': 'amp', 'qsys-ecp': 'amp', 'denon-marantz': 'amp', 'generic-udp': 'other' };
const PROFILE_NAME = { 'pc-supervise': 'Ordinateur (PC)', pjlink: 'Vidéoprojecteur', 'samsung-mdc': 'Écran Samsung', 'lg-signage': 'Écran LG', 'waves-eventplayer-mk2': 'Waves EventPlayer (audio)', 'waves-evp380': 'Waves EVP380', 'waves-vp330': 'Waves VP320 / VP330', brightsign: 'BrightSign', 'biamp-tesira': 'Biamp Tesira', 'qsys-ecp': 'Q-SYS', 'denon-marantz': 'Denon / Marantz', 'generic-udp': 'Autre appareil' };
// champs en clair, par type d'appareil : [chemin dans les options, libellé, genre, aide ou choix]
const TYPE_FIELDS = {
  pjlink: [['password', 'Mot de passe du projecteur', 'text', 'Laisser vide s\'il n\'en demande pas']],
  samsung: [['displayId', 'Numéro de l\'écran (ID)', 'number', 'Réglé dans le menu de l\'écran, 0 par défaut']],
  lg: [['setId', 'Numéro de l\'écran (Set ID)', 'number', 'Réglé dans le menu de l\'écran, 0 = tous']],
  netio: [['outlet', 'Numéro de la prise sur la multiprise', 'number', '1 pour la première prise'], ['user', 'Identifiant de la multiprise', 'text', 'Si l\'accès est protégé'], ['password', 'Mot de passe de la multiprise', 'text', '']],
  pc: [['mac', 'Adresse MAC de l\'ordinateur', 'text', 'Sert à l\'allumer à distance, ex. AA:BB:CC:DD:EE:FF'], ['broadcast', 'Adresse de diffusion du réseau', 'text', 'ex. 192.168.1.255'], ['exec.user', 'Nom d\'utilisateur sur l\'ordinateur', 'text', 'Compte utilisé pour le commander (SSH)'], ['exec.os', 'Système de l\'ordinateur', 'select', [['linux', 'Linux'], ['mac', 'Mac'], ['windows', 'Windows']]]],
  brightsign: [['dws.password', 'Mot de passe du lecteur', 'text', 'Par défaut : son numéro de série']],
  generic: [['volumeMap.min', 'Volume le plus bas accepté par l\'appareil', 'number', 'Valeur envoyée quand le volume est à 0'], ['volumeMap.max', 'Volume le plus fort accepté par l\'appareil', 'number', 'Valeur envoyée quand le volume est à 100']],
  sim: [],
};
const VAR_LABELS = { address: ['Numéro du lecteur', '81 = lecteur n°1, 82 = n°2, 80 = tous'], instance: ['Nom du bloc de volume (Tesira)', 'Tel qu\'il est écrit dans le logiciel Tesira'], channel: ['Numéro de voie', ''], gain: ['Nom du réglage de volume (Q-SYS)', 'Nom donné dans Q-SYS Designer'], mute: ['Nom du réglage « muet » (Q-SYS)', ''] };

async function adminDevices(body) {
  const [types, devs, profiles, beats] = await Promise.all([api('GET', '/api/admin/types'), api('GET', '/api/admin/devices'), api('GET', '/api/admin/profiles'), api('GET', '/api/admin/heartbeats')]);
  const STATUS = { documente: ['✅ Commandes vérifiées dans la documentation du fabricant', '#10b98133'], 'a-valider': ['🟡 Commandes connues, à essayer sur votre appareil', '#f59e0b33'], 'a-completer': ['⚠️ À compléter avec le manuel de l\'appareil', '#ef444433'] };
  let editing = null, opts = {}, idTouched = false, model = null;
  const zones = [...new Set(devs.map((d) => d.zone).filter(Boolean))];
  const f = { id: h('input', { type: 'text', oninput: () => { idTouched = true; } }), name: h('input', { type: 'text', placeholder: 'ex. Projecteur salle 1' }), type: h('select', {}, Object.entries(types).map(([k, v]) => h('option', { value: k }, v.label))),
    zone: h('input', { type: 'text', placeholder: 'ex. Salle 1', list: 'zones-list' }), host: h('input', { type: 'text', placeholder: 'ex. 192.168.1.50', inputmode: 'decimal' }), port: h('input', { type: 'number', placeholder: 'automatique' }), json: h('textarea', {}) };
  const tiles = h('div', { class: 'tiles' }), noteEl = h('div'), fieldsEl = h('div', { class: 'form' }), title = h('h2', {}, '➕ Ajouter un appareil');
  const drawTiles = () => tiles.replaceChildren(...profiles.map((p) => { const k = KINDS[PROFILE_KIND[p.id] || 'other']; return h('button', { type: 'button', class: 'tile' + (model === p.id ? ' sel' : ''), style: `--kc:${k[2]}`, title: p.label, onclick: () => pick(p) }, h('span', { class: 'e' }, k[0]), PROFILE_NAME[p.id] || p.label); }));
  const field = (path, label, kind, extra) => {
    const cur = getPath(opts, path);
    const input = kind === 'select' ? h('select', {}, extra.map(([v, l]) => h('option', { value: v, selected: v === (cur ?? '') }, l))) : h('input', { type: kind === 'number' ? 'number' : 'text', value: cur ?? '', placeholder: typeof extra === 'string' ? extra : '' });
    input.addEventListener('change', () => { setPath(opts, path, kind === 'number' ? (input.value === '' ? '' : +input.value) : input.value); f.json.value = JSON.stringify(opts, null, 2); });
    return h('label', { class: 'f' }, h('span', {}, label), input);
  };
  const drawFields = () => {
    const t = f.type.value, list = [...(TYPE_FIELDS[t] || [])];
    for (const v of Object.keys(opts.vars || {})) list.unshift([`vars.${v}`, VAR_LABELS[v]?.[0] || v, 'text', VAR_LABELS[v]?.[1] || '']);
    list.push(['icon', 'Image affichée', 'select', [['', 'Automatique'], ...Object.entries(KINDS).map(([k, v]) => [k, `${v[0]} ${v[1]}`])]],
      ['watts', 'Consommation quand il est allumé (watts)', 'number', 'Indiquée sur l\'étiquette de l\'appareil'], ['standbyWatts', 'Consommation en veille (watts)', 'number', 'Souvent entre 0,5 et 3']);
    const strips = devs.filter((d) => d.type === 'netio' && d.id !== editing);
    if (strips.length && t !== 'netio') list.push(['meter', 'Branché sur la prise (mesure réelle)', 'select', [['', 'Aucune : consommation estimée'], ...strips.map((d) => [d.id, d.name])]]);
    fieldsEl.replaceChildren(...list.map((x) => field(...x)));
    f.port.placeholder = types[t]?.port ? `automatique (${types[t].port})` : 'automatique';
    f.json.value = JSON.stringify(opts, null, 2);
  };
  const note = (p) => noteEl.replaceChildren(...(p ? [h('div', { class: 'alert', style: `background:${STATUS[p.status][1]};border-color:transparent` }, h('strong', {}, STATUS[p.status][0]), h('div', { class: 'small', style: 'margin-top:4px' }, p.note))] : []));
  const pick = (p) => { model = p.id; f.type.value = p.type; opts = JSON.parse(JSON.stringify(p.options)); delete opts._note; opts.icon = PROFILE_KIND[p.id] || undefined; if (p.port) f.port.value = p.port; else f.port.value = ''; drawTiles(); note(p); drawFields(); f.name.focus(); };
  f.type.addEventListener('change', () => { model = null; opts = JSON.parse(JSON.stringify(TEMPLATES[f.type.value] || {})); delete opts._note; drawTiles(); note(null); drawFields(); });
  f.json.addEventListener('change', () => { try { opts = JSON.parse(f.json.value || '{}'); drawFields(); } catch { toast('Réglages avancés : texte invalide, non pris en compte', true); } });
  f.name.addEventListener('input', () => { if (!editing && !idTouched) { let base = slugify(f.name.value), id = base, i = 2; while (devs.some((d) => d.id === id)) id = `${base}-${i++}`; f.id.value = id; } });
  const fill = (d) => { editing = d.id; model = null; f.id.value = d.id; f.id.disabled = true; f.name.value = d.name; f.type.value = d.type; f.zone.value = d.zone; f.host.value = d.host; f.port.value = d.port || ''; opts = JSON.parse(JSON.stringify(d.options || {})); title.textContent = `✏️ Modifier « ${d.name} »`; drawTiles(); note(null); drawFields(); title.scrollIntoView({ behavior: 'smooth' }); };
  const save = async () => {
    try {
      try { opts = JSON.parse(f.json.value || '{}'); } catch { return toast('Réglages avancés : texte invalide', true); }
      if (!f.name.value.trim()) return toast('Donnez un nom à l\'appareil', true);
      const b = { id: f.id.value.trim() || slugify(f.name.value), name: f.name.value, type: f.type.value, zone: f.zone.value, host: f.host.value, port: f.port.value, options: opts };
      await api(editing ? 'PUT' : 'POST', editing ? `/api/admin/devices/${editing}` : '/api/admin/devices', b);
      toast('Appareil enregistré'); await refresh(); adminTab = 'devices'; renderView();
    } catch (e) { toast(e.message, true); }
  };
  const kd = (d) => ({ ...d, icon: d.options?.icon });
  body.replaceChildren(h('div', { class: 'card' }, h('h2', {}, '🎛️ Vos appareils'), h('div', { class: 'help' }, 'Cochez « Présent » pour les appareils réellement installés en ce moment. Un appareil absent est gardé en mémoire mais ignoré : aucune commande, aucune alerte.'),
    devs.length ? devs.map((d) => h('div', { class: 'dev', style: d.enabled ? '' : 'opacity:.55' }, kindIcon(kd(d), true),
      h('div', {}, h('div', { class: 'nm' }, d.name), h('div', { class: 'dim small' }, `${d.zone || 'Sans zone'} · ${d.type === 'sim' ? 'appareil simulé (démonstration)' : d.host || 'adresse à renseigner'}`)),
      h('div', { class: 'acts' }, h('label', { class: 'row', style: 'gap:6px;min-width:110px' }, h('input', { type: 'checkbox', checked: !!d.enabled, onchange: async (e) => { await act(() => api('POST', `/api/admin/devices/${d.id}/enabled`, { enabled: e.target.checked }), e.target.checked ? 'Appareil présent' : 'Appareil absent'); adminTab = 'devices'; renderView(); } }), h('span', {}, d.enabled ? 'Présent' : 'Absent')),
        h('button', { class: 'btn sm blue', title: 'Vérifie que l\'appareil répond', onclick: async () => { const r = await api('POST', `/api/admin/devices/${d.id}/test`).catch((e) => ({ ok: false, error: e.message })); toast(r.ok ? `✅ ${d.name} répond (${r.ms} ms) · ${POWER[r.state.power] || r.state.power}` : `❌ ${d.name} ne répond pas : ${r.error}`, !r.ok); } }, 'Tester'),
        h('button', { class: 'btn sm', onclick: () => fill(d) }, 'Modifier'), h('button', { class: 'btn sm danger', onclick: async () => { if (confirm(`Supprimer « ${d.name} » ?`)) { await act(() => api('DELETE', `/api/admin/devices/${d.id}`)); adminTab = 'devices'; renderView(); } } }, 'Supprimer')))) : h('div', { class: 'dim' }, 'Aucun appareil pour le moment. Ajoutez le premier ci-dessous.')),
    h('div', { class: 'card' }, title,
      h('h3', {}, '1 · Quel appareil ?'), h('div', { class: 'help' }, 'Choisissez le modèle le plus proche : tout se remplit tout seul.'), tiles, noteEl,
      h('h3', {}, '2 · Où est-il ?'), h('datalist', { id: 'zones-list' }, zones.map((z) => h('option', { value: z }))),
      h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Nom affiché'), f.name), h('label', { class: 'f' }, h('span', {}, 'Zone (salle)'), f.zone), h('label', { class: 'f' }, h('span', {}, 'Adresse sur le réseau (IP)'), f.host)),
      h('h3', {}, '3 · Ses réglages'), fieldsEl,
      h('details', { class: 'adv' }, h('summary', {}, 'Réglages avancés (technicien confirmé)'), h('div', { class: 'help', style: 'margin-top:8px' }, 'Inutile dans la plupart des cas. Les commandes exactes envoyées à l\'appareil se trouvent ici.'),
        h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Type de pilotage'), f.type), h('label', { class: 'f' }, h('span', {}, 'Port réseau'), f.port), h('label', { class: 'f' }, h('span', {}, 'Identifiant interne'), f.id)),
        h('label', { class: 'f' }, h('span', {}, 'Options complètes (format JSON)'), f.json)),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: save }, 'Enregistrer l\'appareil'), h('button', { class: 'btn', onclick: () => { adminTab = 'devices'; renderView(); } }, 'Annuler'))),
    beats.length ? h('div', { class: 'card' }, h('h2', {}, '💓 Adresses de « ping » (présence)'), h('div', { class: 'help' }, 'À faire appeler régulièrement (toutes les 10 à 30 s) par l\'application ou le matériel : tant que l\'adresse est appelée, il est considéré comme vivant ; sinon Cadence le relance. Ces adresses sont secrètes.'),
      ...beats.map((b) => { const u = `${location.origin}/api/heartbeat/${b.device}/${b.app}?t=${b.token}`; return h('div', { style: 'margin:8px 0' }, h('strong', {}, `${b.name} · ${b.label}`), h('pre', { style: 'user-select:all;white-space:pre-wrap;margin:2px 0' }, `curl -k -fsS "${u}"`), h('pre', { style: 'user-select:all;white-space:pre-wrap;margin:2px 0' }, `Invoke-WebRequest -UseBasicParsing "${u}"`)); })) : '');
  opts = JSON.parse(JSON.stringify(TEMPLATES[f.type.value] || {})); drawTiles(); drawFields();
}

// ── scènes : constructeur par menus ──
const STEP_CHOICES = [['power:on', '🟢 Allumer'], ['power:off', '⚫ Éteindre'], ['volumePreset', '🔉 Mettre le volume sur…'], ['volume', '🔢 Régler le volume (0 à 100)'], ['mute:on', '🔇 Couper le son'], ['mute:off', '🔈 Remettre le son'], ['pause', '⏸ Mettre les vidéos en pause'], ['resume', '▶ Relancer les vidéos'], ['input', '🔀 Changer d\'entrée ou de dossier'], ['command', '⚙️ Commande spéciale'], ['wait', '⏱ Attendre sans rien faire']];
const stepKey = (st) => (st.action === 'power' || st.action === 'mute') ? `${st.action}:${[true, 'on', 1, '1'].includes(st.value) ? 'on' : 'off'}` : st.action;
const SCENE_ICONS = ['☀️', '🌙', '🔧', '🎬', '🎉', '🔇', '🔊', '🧹', '🎓', '⭐', '🚪', '💡'];
async function adminScenes(body) {
  const sc = await api('GET', '/api/admin/scenes');
  const KIND = { open: 'Ouverture (lancée le matin)', close: 'Fermeture (lancée le soir)', maintenance: 'Maintenance (suspend le planning)', custom: 'Autre' };
  const WHO = { agent: 'Tout le monde', regisseur: 'Régisseur et technicien', technicien: 'Technicien seulement' };
  let editing = null, steps = [{ targets: [{ all: true }], action: 'power', value: 'on', stagger: 0, wait: 0 }], idTouched = false;
  const f = { id: h('input', { type: 'text', oninput: () => { idTouched = true; } }), name: h('input', { type: 'text', placeholder: 'ex. Ouverture' }), kind: h('select', {}, Object.entries(KIND).map(([v, l]) => h('option', { value: v }, l))), minRole: h('select', {}, Object.entries(WHO).map(([v, l]) => h('option', { value: v }, l))),
    icon: h('select', {}, SCENE_ICONS.map((i) => h('option', { value: i }, i))), json: h('textarea', { style: 'min-height:200px' }) };
  f.kind.value = 'custom';
  const stepsEl = h('div'), title = h('h2', {}, '➕ Créer une scène');
  const targetChoices = () => [['all', '🌐 Tous les appareils'], ...S.zones.map((z) => [`zone:${z}`, `📍 Zone ${z}`]), ...S.devices.map((d) => [`device:${d.id}`, `${KINDS[kindOf(d)][0]} ${d.name}`])];
  const targetKey = (t) => { return !t || t.all ? 'all' : t.zone ? `zone:${t.zone}` : t.device ? `device:${t.device}` : t.type ? `type:${t.type}` : 'all'; };
  const draw = () => {
    f.json.value = JSON.stringify(steps, null, 2);
    stepsEl.replaceChildren(...steps.map((st, i) => {
      const key = stepKey(st);
      if (st.action !== 'wait' && !(st.targets || []).length) st.targets = [{ all: true }];
      const tgt = h('div', { class: 'tgts' }, (st.targets || []).map((t, j) => { const tk = targetKey(t), tc = targetChoices();
        if (!tc.some(([v]) => v === tk)) tc.push([tk, tk.replace(/^\w+:/, '') + ' (absent)']);
        return h('div', { class: 'row', style: 'gap:4px;flex-wrap:nowrap' }, h('select', { onchange: (e) => { const [k, ...r] = e.target.value.split(':'); st.targets[j] = k === 'all' ? { all: true } : { [k]: r.join(':') }; draw(); } }, tc.map(([v, l]) => h('option', { value: v, selected: v === tk }, l))),
          st.targets.length > 1 ? h('button', { class: 'btn sm', title: 'Retirer cet appareil de l\'étape', onclick: () => { st.targets.splice(j, 1); draw(); } }, '−') : ''); }),
        h('button', { class: 'btn sm', style: 'align-self:flex-start', title: 'Agir sur un appareil de plus dans cette même étape', onclick: () => { st.targets.push({ all: true }); draw(); } }, '＋ et aussi…'));
      const actSel = h('select', { onchange: (e) => { const [a, v] = e.target.value.split(':'); st.action = a; if (v) st.value = v; else if (a === 'volumePreset') st.value = S.presets[0] || 'Normal'; else if (a === 'volume') st.value = 40; else if (a === 'input' || a === 'command') st.value = ''; else delete st.value; if (a === 'wait' && !st.wait) st.wait = 10; draw(); } }, STEP_CHOICES.map(([v, l]) => h('option', { value: v, selected: v === key }, l)));
      const val = st.action === 'volumePreset' ? h('select', { onchange: (e) => { st.value = e.target.value; draw(); } }, [...new Set([...S.presets, st.value])].map((p) => h('option', { value: p, selected: p === st.value }, p)))
        : st.action === 'volume' ? h('input', { type: 'number', min: 0, max: 100, value: st.value ?? 40, onchange: (e) => { st.value = +e.target.value; draw(); } })
        : (st.action === 'input' || st.action === 'command') ? h('input', { type: 'text', value: st.value ?? '', placeholder: st.action === 'input' ? 'ex. HDMI1 ou 12' : 'nom de la commande', onchange: (e) => { st.value = e.target.value; draw(); } }) : null;
      const num = (k, ph) => h('input', { type: 'number', min: 0, value: st[k] || '', placeholder: ph, onchange: (e) => { st[k] = +e.target.value || 0; draw(); } });
      const isWait = st.action === 'wait';
      return h('div', { class: 'step' }, h('div', { class: 'n' }, String(i + 1)),
        isWait ? h('label', {}, 'Action', actSel) : h('label', {}, 'Sur quoi ?', tgt),
        isWait ? h('label', {}, 'Combien de secondes ?', num('wait', '10')) : h('label', {}, 'Faire quoi ?', actSel),
        isWait ? h('span') : (val ? h('label', {}, st.action === 'volumePreset' ? 'Niveau' : 'Valeur', val) : h('span')),
        isWait ? h('span') : h('label', { title: 'Temps d\'attente après cette étape, avant de passer à la suivante' }, 'Puis attendre (s)', num('wait', '0')),
        isWait ? h('span') : h('label', { title: 'Pour ne pas tout allumer en même temps : délai entre deux appareils de cette étape' }, 'Écart entre appareils (s)', num('stagger', '0')),
        h('div', { class: 'mv' }, h('button', { class: 'btn sm', title: 'Monter', disabled: i === 0, onclick: () => { [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]]; draw(); } }, '↑'), h('button', { class: 'btn sm', title: 'Descendre', disabled: i === steps.length - 1, onclick: () => { [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]]; draw(); } }, '↓'), h('button', { class: 'btn sm danger', title: 'Supprimer cette étape', onclick: () => { steps.splice(i, 1); draw(); } }, '✕')));
    }));
  };
  f.json.addEventListener('change', () => { try { const v = JSON.parse(f.json.value); if (!Array.isArray(v)) throw 0; steps = v; draw(); } catch { toast('Mode avancé : texte invalide, non pris en compte', true); } });
  f.name.addEventListener('input', () => { if (!editing && !idTouched) { let base = slugify(f.name.value), id = base, i = 2; while (sc.some((x) => x.id === id)) id = `${base}-${i++}`; f.id.value = id; } });
  const fill = (s) => { editing = s.id; f.id.value = s.id; f.id.disabled = true; f.name.value = s.name; f.kind.value = s.kind; f.minRole.value = s.minRole; if (s.icon && !SCENE_ICONS.includes(s.icon)) f.icon.append(h('option', { value: s.icon }, s.icon)); f.icon.value = s.icon || '☀️'; steps = JSON.parse(JSON.stringify(s.steps)); title.textContent = `✏️ Modifier « ${s.name} »`; draw(); title.scrollIntoView({ behavior: 'smooth' }); };
  const save = async () => {
    try {
      if (!f.name.value.trim()) return toast('Donnez un nom à la scène', true);
      const clean = steps.map((st) => { const o = { ...st }; if (!o.wait) delete o.wait; if (!o.stagger) delete o.stagger; return o; });
      await api('PUT', `/api/admin/scenes/${f.id.value.trim() || slugify(f.name.value)}`, { name: f.name.value, kind: f.kind.value, minRole: f.minRole.value, icon: f.icon.value, steps: clean });
      toast('Scène enregistrée'); await refresh(); adminTab = 'scenes'; renderView();
    } catch (e) { toast(e.message, true); }
  };
  body.replaceChildren(h('div', { class: 'card' }, h('h2', {}, '🎬 Vos scènes'), h('div', { class: 'help' }, 'Une scène est une suite d\'actions lancée d\'un seul bouton : « Ouvrir » allume tout dans l\'ordre, « Fermer » éteint tout. Elles apparaissent en gros boutons sur l\'Accueil.'),
    sc.map((s) => h('div', { class: 'dev' }, h('span', { class: 'kic lg', style: `--kc:${{ open: '#22c55e', close: '#7c3aed', maintenance: '#f59e0b', custom: '#38bdf8' }[s.kind]}` }, s.icon || '▶'),
      h('div', {}, h('div', { class: 'nm' }, s.name), h('div', { class: 'dim small' }, `${KIND[s.kind].split(' (')[0]} · ${s.steps.length} étape${s.steps.length > 1 ? 's' : ''} · ${WHO[s.minRole]}`)),
      h('div', { class: 'acts' }, h('button', { class: 'btn sm', onclick: () => fill(s) }, 'Modifier'), h('button', { class: 'btn sm danger', onclick: async () => { if (confirm(`Supprimer « ${s.name} » ?`)) { await act(() => api('DELETE', `/api/admin/scenes/${s.id}`)); adminTab = 'scenes'; renderView(); } } }, 'Supprimer'))))),
    h('div', { class: 'card' }, title,
      h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Nom du bouton'), f.name), h('label', { class: 'f' }, h('span', {}, 'Image'), f.icon), h('label', { class: 'f' }, h('span', {}, 'À quoi sert-elle ?'), f.kind), h('label', { class: 'f' }, h('span', {}, 'Qui peut la lancer ?'), f.minRole)),
      h('h3', {}, 'Étapes, dans l\'ordre'), h('div', { class: 'help' }, 'Exemple : allumer la prise générale, attendre 10 secondes, puis allumer les projecteurs avec 3 secondes d\'écart entre chacun.'), stepsEl,
      h('div', { class: 'row', style: 'margin:6px 0 14px' }, h('button', { class: 'btn sm blue', onclick: () => { steps.push({ targets: [{ all: true }], action: 'power', value: 'on' }); draw(); } }, '＋ Ajouter une étape'), h('button', { class: 'btn sm', onclick: () => { steps.push({ action: 'wait', wait: 10 }); draw(); } }, '＋ Ajouter une attente')),
      h('details', { class: 'adv' }, h('summary', {}, 'Mode avancé (technicien confirmé)'), h('div', { class: 'form', style: 'margin-top:8px' }, h('label', { class: 'f' }, h('span', {}, 'Identifiant interne'), f.id)), h('label', { class: 'f' }, h('span', {}, 'Étapes (format JSON)'), f.json)),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: save }, 'Enregistrer la scène'), h('button', { class: 'btn', onclick: () => { adminTab = 'scenes'; renderView(); } }, 'Annuler'))));
  draw();
}
let pendingPin = null;
async function adminUsers(body) {
  const users = await api('GET', '/api/admin/users');
  const f = { display: h('input', { type: 'text', placeholder: 'ex. Marie Dupont' }), role: h('select', {}, Object.entries(ROLE_LABEL).map(([v, l]) => h('option', { value: v }, l))), pin: h('input', { type: 'text', inputmode: 'numeric', maxlength: 6, placeholder: '6 chiffres (vide = tiré au hasard)', autocomplete: 'off' }) };
  const shown = h('div');
  const showPin = (who, pin) => shown.replaceChildren(h('div', { class: 'card', style: 'border-color:var(--accent)' }, h('h2', {}, `Code de ${who}`), h('div', { style: 'font-size:40px;letter-spacing:.25em;font-weight:700;user-select:all' }, pin), h('div', { class: 'dim' }, 'Communiquez-le à la personne : il ne sera plus affiché (seul un nouveau code pourra être défini).')));
  const keep = pendingPin; pendingPin = null;
  body.replaceChildren(shown, h('div', { class: 'card' }, h('h2', {}, 'Personnes et codes'), h('div', { class: 'dim small' }, 'Chaque personne a son code à 6 chiffres : c\'est lui qui détermine son profil et qui est inscrit au journal.'),
    h('table', {}, h('tbody', {}, users.map((u) => h('tr', {}, h('td', {}, h('strong', {}, u.display || u.username), u.disabled ? h('div', { class: 'dim small' }, 'désactivé') : null),
      h('td', {}, h('select', { onchange: async (e) => { await act(() => api('PUT', `/api/admin/users/${u.username}`, { role: e.target.value }), 'Profil modifié'); renderView(); } }, Object.entries(ROLE_LABEL).map(([v, l]) => h('option', { value: v, selected: v === u.role }, l)))),
      h('td', {}, h('button', { class: 'btn sm', onclick: async () => { const r = await act(() => api('PUT', `/api/admin/users/${u.username}`, { resetPin: true })); if (r?.pin) { pendingPin = [u.display || u.username, r.pin]; renderView(); } } }, 'Nouveau code'), ' ',
        u.username !== S.user.username ? h('button', { class: 'btn sm', onclick: async () => { await act(() => api('PUT', `/api/admin/users/${u.username}`, { disabled: !u.disabled })); renderView(); } }, u.disabled ? 'Réactiver' : 'Désactiver') : null)))))),
    h('div', { class: 'card' }, h('h2', {}, 'Ajouter une personne'), h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Nom'), f.display), h('label', { class: 'f' }, h('span', {}, 'Profil'), f.role), h('label', { class: 'f' }, h('span', {}, 'Code'), f.pin)),
      h('button', { class: 'btn primary', onclick: async () => { const r = await act(() => api('POST', '/api/admin/users', { display: f.display.value, role: f.role.value, pin: f.pin.value || undefined }), 'Personne ajoutée'); if (r?.pin) { pendingPin = [f.display.value || r.username, r.pin]; renderView(); } } }, 'Créer')));
  if (keep) showPin(...keep);
}
async function adminSettings(body) {
  const s = await api('GET', '/api/admin/settings');
  const sceneSel = (cur) => h('select', {}, [...S.scenes.map((x) => [x.id, `${x.icon || '▶'} ${x.name}`]), ...(S.scenes.some((x) => x.id === cur) ? [] : [[cur, `${cur} (introuvable)`]])].map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));
  let presets = Object.entries(s.volumePresets || {});
  const presetsEl = h('div');
  const drawPresets = () => presetsEl.replaceChildren(...presets.map((pr, i) => h('div', { class: 'row', style: 'gap:8px;margin-bottom:6px;flex-wrap:nowrap' },
    h('input', { type: 'text', value: pr[0], placeholder: 'Nom, ex. Normal', 'aria-label': 'Nom du niveau', style: 'max-width:180px', onchange: (e) => { pr[0] = e.target.value.trim(); } }),
    h('input', { type: 'range', min: 0, max: 100, value: pr[1], 'aria-label': `Volume du niveau ${pr[0]}`, style: 'flex:1', oninput: (e) => { pr[1] = +e.target.value; e.target.nextSibling.textContent = `${pr[1]} %`; } }), h('span', { style: 'min-width:52px;text-align:right;font-weight:700' }, `${pr[1]} %`),
    h('button', { class: 'btn sm danger', title: 'Supprimer ce niveau', onclick: () => { presets.splice(i, 1); drawPresets(); } }, '✕'))),
    h('button', { class: 'btn sm blue', onclick: () => { presets.push(['', 50]); drawPresets(); } }, '＋ Ajouter un niveau'));
  drawPresets();
  const f = { siteName: h('input', { type: 'text', value: s.siteName }), openLeadMin: h('input', { type: 'number', value: s.openLeadMin }), closeLagMin: h('input', { type: 'number', value: s.closeLagMin }), openScene: sceneSel(s.openScene), closeScene: sceneSel(s.closeScene),
    safetyCloseTime: h('input', { type: 'time', value: s.safetyCloseTime || '' }), autoEnabled: h('input', { type: 'checkbox', checked: s.autoEnabled }), sessionHours: h('input', { type: 'number', value: s.sessionHours }), journalKeepMonths: h('input', { type: 'number', min: 0, value: s.journalKeepMonths }),
    allowedCidrs: h('input', { type: 'text', value: (s.allowedCidrs || []).join(', '), placeholder: 'ex. 10.8.0.0/24, 192.168.1.0/24 (vide = tout le réseau)' }) };
  const save = () => act(() => api('PUT', '/api/admin/settings', {
    siteName: f.siteName.value, openLeadMin: +f.openLeadMin.value, closeLagMin: +f.closeLagMin.value, openScene: f.openScene.value, closeScene: f.closeScene.value, safetyCloseTime: f.safetyCloseTime.value || null,
    autoEnabled: f.autoEnabled.checked, sessionHours: +f.sessionHours.value, journalKeepMonths: +f.journalKeepMonths.value, volumePresets: Object.fromEntries(presets.filter((x) => x[0])), allowedCidrs: f.allowedCidrs.value.split(',').map((x) => x.trim()).filter(Boolean),
  }), 'Réglages enregistrés');
  body.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Réglages généraux'), h('div', { class: 'form' },
    h('label', { class: 'f' }, h('span', {}, 'Nom de l\'exposition'), f.siteName), h('label', { class: 'f' }, h('span', {}, 'Allumer combien de minutes avant l\'ouverture ?'), f.openLeadMin), h('label', { class: 'f' }, h('span', {}, 'Éteindre combien de minutes après la fermeture ?'), f.closeLagMin),
    h('label', { class: 'f' }, h('span', {}, 'Scène lancée à l\'ouverture'), f.openScene), h('label', { class: 'f' }, h('span', {}, 'Scène lancée à la fermeture'), f.closeScene), h('label', { class: 'f' }, h('span', {}, 'Tout éteindre d\'office à (sécurité si on a oublié)'), f.safetyCloseTime),
    h('label', { class: 'f' }, h('span', {}, 'Rester connecté combien d\'heures ?'), f.sessionHours), h('label', { class: 'f' }, h('span', {}, 'Garder le journal combien de mois ? (0 = toujours)'), f.journalKeepMonths), h('label', { class: 'f' }, h('span', {}, 'Réseaux autorisés à se connecter (vide = tous)'), f.allowedCidrs)),
    h('h3', {}, 'Niveaux sonores'), h('div', { class: 'help' }, 'Ce sont les boutons de volume de l\'Accueil. Glissez le curseur : 0 % coupe le son, 100 % est le maximum.'), presetsEl,
    h('label', { class: 'row', style: 'margin:14px 0' }, f.autoEnabled, 'Allumer et éteindre automatiquement selon le calendrier'), h('button', { class: 'btn primary', onclick: () => save().catch((e) => toast(e.message, true)) }, 'Enregistrer')),
    certCard(),
    h('div', { class: 'card' }, h('h2', {}, 'Configuration d\'exposition'), h('div', { class: 'dim small', style: 'margin-bottom:10px' }, 'Exportez appareils, scènes, calendrier et réglages pour les retrouver à la prochaine exposition ; les comptes et le journal ne sont pas inclus.'),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: '/api/admin/config' }, 'Exporter'),
        h('label', { class: 'btn', style: 'cursor:pointer' }, 'Importer (fusionner)…', h('input', { type: 'file', accept: 'application/json', style: 'display:none', onchange: (e) => importConfig(e.target.files[0], 'merge') })),
        h('label', { class: 'btn danger', style: 'cursor:pointer' }, 'Importer (remplacer)…', h('input', { type: 'file', accept: 'application/json', style: 'display:none', onchange: (e) => confirm('Remplacer TOUS les appareils et scènes par ceux du fichier ?') && importConfig(e.target.files[0], 'replace') })))));
}
function certCard() {
  const box = h('div', { class: 'card' }, h('h2', {}, 'Certificat HTTPS du serveur'), h('div', { class: 'dim' }, 'Chargement…'));
  api('GET', '/api/admin/cert').then((c) => box.replaceChildren(h('h2', {}, 'Certificat HTTPS du serveur'),
    c.https ? [h('div', { class: 'dim small' }, 'À comparer avec l\'empreinte affichée par l\'application ou la tablette à la première connexion :'), h('div', { style: 'font-family:ui-monospace,Menlo,monospace;font-size:13px;word-break:break-all;margin:8px 0' }, c.fingerprint), h('div', { class: 'dim small' }, `Valable jusqu'au ${new Date(c.validTo).toLocaleDateString('fr-FR')}`)]
      : h('div', { class: 'dim' }, 'Ce serveur tourne sans HTTPS (essais en local uniquement).'))).catch(() => {});
  return box;
}
async function importConfig(file, mode) {
  if (!file) return;
  try { const r = await api('POST', `/api/admin/config?mode=${mode}`, JSON.parse(await file.text())); toast(`Importé : ${r.devices} appareil(s), ${r.scenes} scène(s)`); await refresh(); adminTab = 'settings'; renderView(); }
  catch (e) { toast(e instanceof SyntaxError ? 'Fichier illisible' : e.message, true); }
}

// ───────────── cycle ─────────────
async function refresh() {
  try { S = await api('GET', '/api/state'); } catch { return; }
  tickClock();
  if (view === 'home' || view === 'devices') renderView();
  const sub = document.querySelector('header .sub'); if (sub) sub.textContent = `${S.user.display} · ${ROLE_LABEL[S.user.role]}`;
}
function stop() { clearInterval(timer); clearInterval(app._clock); }
async function boot() {
  try { S = await api('GET', '/api/state'); } catch { renderLogin(); return; }
  view = 'home'; renderShell(); stop();
  timer = setInterval(refresh, 4000);
  app._clock = setInterval(tickClock, 15000);
}
boot();
