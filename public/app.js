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
const TABS = [['home', 'Accueil', 'agent'], ['devices', 'Appareils', 'regisseur'], ['calendar', 'Calendrier', 'agent'], ['energy', 'Consommation', 'regisseur'], ['journal', 'Journal', 'technicien'], ['admin', 'Réglages', 'technicien'], ['about', 'À propos', 'agent']];

function renderShell() {
  if (!S) return;
  const clock = h('span', { class: 'clock', id: 'clock' });
  const head = h('header', {}, h('img', { src: '/icon.png', alt: '' }),
    h('div', {}, h('div', { class: 'site' }, S.site), h('div', { class: 'sub' }, `${S.user.display} · ${ROLE_LABEL[S.user.role]}`)),
    h('span', { class: 'grow' }), clock,
    h('button', { class: 'btn sm', onclick: async () => { await api('POST', '/api/logout').catch(() => {}); S = null; stop(); renderLogin(); } }, 'Déconnexion'));
  const nav = h('nav', {}, TABS.filter(([, , r]) => can(r)).map(([k, l]) => h('button', { class: k === view ? 'on' : '', onclick: () => { view = k; renderShell(); } }, l)));
  const main = h('main', { id: 'main' });
  app.replaceChildren(head, nav, main);
  tickClock();
  renderView();
}
function tickClock() { const c = document.getElementById('clock'); if (c) c.textContent = new Date().toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
function renderView() {
  const main = document.getElementById('main'); if (!main) return;
  const fn = { home: viewHome, devices: viewDevices, calendar: viewCalendar, energy: viewEnergy, journal: viewJournal, admin: viewAdmin, about: viewAbout }[view];
  main.replaceChildren(...[].concat(fn()));
}

// ───────────── accueil ─────────────
function viewHome() {
  const out = [];
  const open = S.open;
  const next = S.next;
  const hero = h('div', { class: 'card hero' },
    h('div', { class: 'grow' },
      h('div', { class: 'big ' + (open ? 'open' : 'closed') }, open ? 'Ouvert' : 'Fermé'),
      h('div', { class: 'dim' }, open ? `Fermeture à ${fmtTime(open.closePublic)}${open.label ? ' · ' + open.label : ''}` : next ? `Prochaine ouverture : ${fmtDay(next.at)} à ${fmtTime(next.at)}` : 'Aucune ouverture prévue')),
    h('div', {}, S.mode === 'maintenance' ? h('span', { class: 'chip maint' }, '🔧 Maintenance — planning suspendu') : h('span', { class: 'chip' }, S.autoEnabled ? 'Planning automatique' : 'Planning désactivé'),
      S.mode === 'maintenance' && can('regisseur') ? h('div', { style: 'margin-top:8px' }, h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/api/mode', { mode: 'auto' }), 'Planning repris') }, 'Reprendre le planning')) : null));
  out.push(hero);

  if (S.running) {
    const r = S.running;
    out.push(h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, `${r.name} en cours`), h('div', { class: 'dim small' }, `Étape ${r.step}/${r.total}${r.label ? ' — ' + r.label : ''}`)),
      can('regisseur') ? h('button', { class: 'btn sm danger', onclick: () => act(() => api('POST', '/api/scenes/cancel'), 'Scène annulée') }, 'Annuler') : null),
      h('div', { class: 'progress' }, h('div', { style: `width:${Math.round((r.step / r.total) * 100)}%` }))));
  }
  for (const a of S.alerts) out.push(h('div', { class: 'alert ' + (a.level === 'attention' ? 'attention' : '') }, h('strong', {}, a.name), ` — ${a.text}`));

  out.push(h('div', { class: 'scenes', style: 'margin-bottom:16px' }, S.scenes.map((sc) =>
    h('button', { class: `scene ${sc.kind}`, disabled: !!S.running && S.running.id === sc.id, onclick: () => {
      if (confirm(`Lancer « ${sc.name} » ?`)) act(() => api('POST', `/api/scenes/${sc.id}/run`), `${sc.name} lancé`);
    } }, h('span', { class: 'ic' }, sc.icon || '▶'), sc.name))));

  out.push(h('div', { class: 'card' }, h('h2', {}, 'Son et vidéos'),
    h('div', { class: 'row' }, S.presets.map((p) => h('button', { class: 'btn', onclick: () => act(() => api('POST', '/api/bulk', { action: 'volumePreset', value: p }), `Niveau « ${p} »`) }, `🔊 ${p}`)),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => act(() => api('POST', '/api/bulk', { action: 'pause' }), 'Vidéos en pause') }, '⏸ Pause'),
      h('button', { class: 'btn', onclick: () => act(() => api('POST', '/api/bulk', { action: 'resume' }), 'Vidéos relancées') }, '▶ Reprise'))));

  if (!S.devices.length) out.push(h('div', { class: 'card' }, h('h2', {}, 'Aucun appareil installé'), h('div', { class: 'dim' }, can('technicien') ? 'Aucun matériel n\'est marqué « présent ». Ajoutez-en ou réactivez-en dans Réglages → Appareils. Le calendrier, les comptes et le journal restent actifs.' : 'Aucun matériel n\'est installé pour le moment.')));
  const grid = h('div', { class: 'grid' });
  for (const z of S.zones) {
    const devs = S.devices.filter((d) => d.zone === z);
    const zoneAct = (power) => act(() => api('POST', '/api/bulk', { target: { zone: z }, action: 'power', value: power }), `${z} : ${power === 'on' ? 'allumage' : 'extinction'}`);
    grid.append(h('div', { class: 'card', style: 'margin:0' }, h('h2', {}, z),
      devs.map((d) => h('div', { class: 'row small', style: 'margin:4px 0' }, h('span', { class: 'dot ' + dotClass(d) }), h('span', { class: 'grow' }, d.name), h('span', { class: 'dim' }, stateText(d)))),
      can('regisseur') ? h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn sm', onclick: () => confirm(`Allumer toute la zone « ${z} » ?`) && zoneAct('on') }, 'Allumer'), h('button', { class: 'btn sm', onclick: () => confirm(`Éteindre toute la zone « ${z} » ?`) && zoneAct('off') }, 'Éteindre')) : null));
  }
  out.push(grid);
  return out;
}
const dotClass = (d) => (d.state.online === false ? 'err' : ['on', 'off', 'warming', 'cooling'].includes(d.state.power) ? d.state.power : '');
const stateText = (d) => (d.state.online === false ? 'injoignable' : POWER[d.state.power] || '—');

// ───────────── appareils ─────────────
function viewDevices() {
  const rows = S.devices.map((d) => {
    const c = d.caps;
    const send = (action, value) => act(() => api('POST', `/api/devices/${d.id}/cmd`, { action, value }));
    const vol = c.includes('volume') ? h('input', { type: 'range', min: 0, max: 100, value: d.state.volume ?? 30, onchange: (e) => send('volume', +e.target.value) }) : null;
    return h('tr', {},
      h('td', {}, h('strong', {}, d.name), h('div', { class: 'dim small' }, d.zone || '—')),
      h('td', {}, h('span', { class: 'dot ' + dotClass(d) }), stateText(d), d.state.error && d.state.online === false ? h('div', { class: 'dim small' }, d.state.error) : null,
        d.state.watts != null ? h('div', { class: 'dim small' }, `${Math.round(d.state.watts)} W`) : null,
        ...((S.supervision?.[d.id]?.apps || []).map((a) => h('div', { class: 'small', title: a.msg || '' }, h('span', { class: 'dot ' + ({ up: 'on', starting: 'warming', down: 'err' }[a.state] || '') }), ` ${a.name} · `, ({ up: 'active', starting: 'démarre…', down: a.msg || 'arrêtée', off: 'désactivée', unknown: 'inconnue' })[a.state]))),
        S.supervision?.[d.id]?.problem ? h('div', { class: 'small', style: 'color:var(--bad)' }, `⚠ ${S.supervision[d.id].problem}`) : null),
      h('td', {}, h('div', { class: 'row' },
        c.includes('power') ? [h('button', { class: 'btn sm', onclick: () => send('power', 'on') }, 'Allumer'), h('button', { class: 'btn sm', onclick: () => send('power', 'off') }, 'Éteindre')] : null,
        vol, c.includes('mute') ? h('button', { class: 'btn sm', onclick: () => send('mute', !d.state.mute) }, d.state.mute ? '🔇' : '🔈') : null,
        c.includes('pause') ? h('button', { class: 'btn sm', onclick: () => send('pause') }, '⏸') : null, c.includes('resume') ? h('button', { class: 'btn sm', onclick: () => send('resume') }, '▶') : null,
        ...(c.includes('command') && can('technicien') ? typeCommands(d, send) : []),
        ...supCommands(d))));
  });
  if (!rows.length) return h('div', { class: 'card' }, h('h2', {}, 'Appareils'), h('div', { class: 'dim' }, 'Aucun appareil installé.'));
  return h('div', { class: 'card' }, h('h2', {}, 'Appareils'), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Appareil'), h('th', {}, 'État'), h('th', {}, 'Commandes'))), h('tbody', {}, rows)));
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
  if (sp.restartable) out.push(h('button', { class: 'btn sm', title: 'Redémarre uniquement cet appareil (commande, extinction puis rallumage, ou coupure de sa prise)', onclick: () => confirm(`Relancer « ${d.name} » ? Il sera indisponible quelques minutes.`) && call(`/api/devices/${d.id}/restart`, `${d.name} relancé`) }, '⟲ Relancer l\'appareil'));
  return out;
}

function typeCommands(d, send) {
  if (d.type === 'netio') return [
    h('button', { class: 'btn sm', title: 'Réarme le planning interne de la multiprise (calendrier de secours)', onclick: () => send('command', 'backupOn') }, '🛟 Secours : armer'),
    h('button', { class: 'btn sm', onclick: () => send('command', 'backupOff') }, 'Désarmer')];
  if (d.type === 'brightsign') return [h('button', { class: 'btn sm', onclick: () => confirm('Redémarrer ce lecteur ?') && send('command', 'reboot') }, '↻ Redémarrer')];
  return [h('button', { class: 'btn sm', onclick: () => confirm('Relancer l\'application sur cet appareil ?') && send('command', 'restartApp') }, '↻ Appli')];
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
async function adminDevices(body) {
  const [types, devs, profiles, beats] = await Promise.all([api('GET', '/api/admin/types'), api('GET', '/api/admin/devices'), api('GET', '/api/admin/profiles'), api('GET', '/api/admin/heartbeats')]);
  const f = { id: h('input', { type: 'text', placeholder: 'ex. pj-salle1' }), name: h('input', { type: 'text' }), type: h('select', {}, Object.entries(types).map(([k, v]) => h('option', { value: k }, v.label))), zone: h('input', { type: 'text', placeholder: 'ex. Salle 1' }), host: h('input', { type: 'text', placeholder: 'Adresse IP' }), port: h('input', { type: 'number', placeholder: 'défaut du type' }), options: h('textarea', {}) };
  let editing = null;
  const tpl = () => { f.options.value = JSON.stringify(TEMPLATES[f.type.value] || {}, null, 2); f.port.placeholder = types[f.type.value].port || ''; };
  const STATUS = { documente: '✅ documenté (manuel constructeur)', 'a-valider': '🟡 syntaxe connue, à valider sur l\'appareil', 'a-completer': '⚠️ à compléter avec le manuel' };
  const noteEl = h('div', { class: 'dim small' });
  const model = h('select', {}, [h('option', { value: '' }, '— choisir un modèle (facultatif) —'), ...profiles.map((p) => h('option', { value: p.id }, `${p.brand.split(' (')[0]} · ${p.label}`))]);
  model.addEventListener('change', () => {
    const p = profiles.find((x) => x.id === model.value);
    if (!p) { noteEl.textContent = ''; return; }
    f.type.value = p.type; f.options.value = JSON.stringify(p.options, null, 2); f.port.placeholder = p.port || types[p.type].port || '';
    if (p.port) f.port.value = p.port;
    noteEl.textContent = `${STATUS[p.status]} — ${p.note}`;
  });
  f.type.addEventListener('change', () => { tpl(); model.value = ''; noteEl.textContent = ''; }); tpl();
  const fill = (d) => { editing = d.id; f.id.value = d.id; f.id.disabled = true; f.name.value = d.name; f.type.value = d.type; f.zone.value = d.zone; f.host.value = d.host; f.port.value = d.port || ''; f.options.value = JSON.stringify(d.options, null, 2); f.options.scrollIntoView?.(); };
  const save = async () => {
    try {
      const b = { id: f.id.value.trim(), name: f.name.value, type: f.type.value, zone: f.zone.value, host: f.host.value, port: f.port.value, options: JSON.parse(f.options.value || '{}') };
      await api(editing ? 'PUT' : 'POST', editing ? `/api/admin/devices/${editing}` : '/api/admin/devices', b);
      toast('Appareil enregistré'); await refresh(); adminTab = 'devices'; renderView();
    } catch (e) { toast(e instanceof SyntaxError ? 'Options : JSON invalide' : e.message, true); }
  };
  body.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Appareils déclarés'), h('table', {}, h('tbody', {}, devs.map((d) => h('tr', { style: d.enabled ? '' : 'opacity:.6' }, h('td', {}, h('strong', {}, d.name), h('div', { class: 'dim small' }, `${d.id} · ${types[d.type]?.label || d.type}`)), h('td', {}, d.zone), h('td', {}, d.host),
    h('td', {}, h('label', { class: 'row', style: 'gap:6px' }, h('input', { type: 'checkbox', checked: !!d.enabled, onchange: async (e) => { await act(() => api('POST', `/api/admin/devices/${d.id}/enabled`, { enabled: e.target.checked }), e.target.checked ? 'Matériel présent' : 'Matériel absent'); adminTab = 'devices'; renderView(); } }), h('span', { class: d.enabled ? '' : 'dim' }, d.enabled ? 'Présent' : 'Absent'))),
    h('td', {}, h('button', { class: 'btn sm', onclick: async () => { const r = await api('POST', `/api/admin/devices/${d.id}/test`).catch((e) => ({ ok: false, error: e.message })); toast(r.ok ? `${d.name} répond (${r.ms} ms) · ${POWER[r.state.power] || r.state.power}` : `${d.name} : ${r.error}`, !r.ok); } }, 'Tester'), ' ', h('button', { class: 'btn sm', onclick: () => fill(d) }, 'Modifier'), ' ', h('button', { class: 'btn sm danger', onclick: async () => { if (confirm(`Supprimer « ${d.name} » ?`)) { await act(() => api('DELETE', `/api/admin/devices/${d.id}`)); adminTab = 'devices'; renderView(); } } }, 'Supprimer'))))))),
    beats.length ? h('div', { class: 'card' }, h('h2', {}, 'Adresses de « ping » (présence)'), h('div', { class: 'dim small' }, 'À faire appeler régulièrement (toutes les 10 à 30 s) par l\'application ou le matériel : tant que l\'adresse est appelée, il est considéré comme vivant ; sinon Cadence le relance. Ces adresses sont secrètes.'),
      ...beats.map((b) => { const u = `${location.origin}/api/heartbeat/${b.device}/${b.app}?t=${b.token}`; return h('div', { style: 'margin:8px 0' }, h('strong', {}, `${b.name} · ${b.label}`), h('pre', { style: 'user-select:all;white-space:pre-wrap;margin:2px 0' }, `curl -k -fsS "${u}"`), h('pre', { style: 'user-select:all;white-space:pre-wrap;margin:2px 0' }, `Invoke-WebRequest -UseBasicParsing "${u}"`)); })) : null,
    h('div', { class: 'card' }, h('h2', {}, 'Ajouter / modifier'), h('label', { class: 'f' }, h('span', {}, 'Modèle prêt à l\'emploi'), model), noteEl, h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Identifiant'), f.id), h('label', { class: 'f' }, h('span', {}, 'Nom affiché'), f.name), h('label', { class: 'f' }, h('span', {}, 'Type'), f.type), h('label', { class: 'f' }, h('span', {}, 'Zone'), f.zone), h('label', { class: 'f' }, h('span', {}, 'Adresse'), f.host), h('label', { class: 'f' }, h('span', {}, 'Port'), f.port)),
      h('label', { class: 'f' }, h('span', {}, 'Options (JSON) — watts / standbyWatts pour la consommation estimée, meter pour rattacher une prise NETIO'), f.options),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: save }, 'Enregistrer'), h('button', { class: 'btn', onclick: () => { adminTab = 'devices'; renderView(); } }, 'Nouveau / vider'))));
}
async function adminScenes(body) {
  const sc = await api('GET', '/api/admin/scenes');
  const f = { id: h('input', { type: 'text' }), name: h('input', { type: 'text' }), kind: h('select', {}, [['custom', 'Personnalisée'], ['open', 'Ouverture'], ['close', 'Fermeture'], ['maintenance', 'Maintenance']].map(([v, l]) => h('option', { value: v }, l))), minRole: h('select', {}, Object.entries(ROLE_LABEL).map(([v, l]) => h('option', { value: v }, l))), icon: h('input', { type: 'text', placeholder: '☀️' }),
    steps: h('textarea', { style: 'min-height:260px' }, JSON.stringify([{ label: 'Exemple', targets: [{ zone: 'Salle 1' }], action: 'power', value: 'on', stagger: 3, wait: 10 }], null, 2)) };
  let editing = false;
  const fill = (s) => { editing = true; f.id.value = s.id; f.id.disabled = true; f.name.value = s.name; f.kind.value = s.kind; f.minRole.value = s.minRole; f.icon.value = s.icon; f.steps.value = JSON.stringify(s.steps, null, 2); };
  const save = async () => {
    try { await api('PUT', `/api/admin/scenes/${f.id.value.trim()}`, { name: f.name.value, kind: f.kind.value, minRole: f.minRole.value, icon: f.icon.value, steps: JSON.parse(f.steps.value) }); toast('Scène enregistrée'); await refresh(); adminTab = 'scenes'; renderView(); }
    catch (e) { toast(e instanceof SyntaxError ? 'Étapes : JSON invalide' : e.message, true); }
  };
  body.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Scènes'), h('table', {}, h('tbody', {}, sc.map((s) => h('tr', {}, h('td', {}, h('strong', {}, `${s.icon || ''} ${s.name}`), h('div', { class: 'dim small' }, `${s.id} · ${s.kind} · ${s.steps.length} étape(s)`)), h('td', {}, ROLE_LABEL[s.minRole]),
    h('td', {}, h('button', { class: 'btn sm', onclick: () => fill(s) }, 'Modifier'), ' ', h('button', { class: 'btn sm danger', onclick: async () => { if (confirm(`Supprimer « ${s.name} » ?`)) { await act(() => api('DELETE', `/api/admin/scenes/${s.id}`)); adminTab = 'scenes'; renderView(); } } }, 'Supprimer'))))))),
    h('div', { class: 'card' }, h('h2', {}, 'Ajouter / modifier'), h('div', { class: 'form' }, h('label', { class: 'f' }, h('span', {}, 'Identifiant'), f.id), h('label', { class: 'f' }, h('span', {}, 'Nom'), f.name), h('label', { class: 'f' }, h('span', {}, 'Type'), f.kind), h('label', { class: 'f' }, h('span', {}, 'Profil minimal'), f.minRole), h('label', { class: 'f' }, h('span', {}, 'Icône'), f.icon)),
      h('label', { class: 'f' }, h('span', {}, 'Étapes (JSON) — actions : power, volume, mute, pause, resume, input, command, volumePreset, wait ; cibles : device, zone, type, all ; wait et stagger en secondes'), f.steps),
      h('button', { class: 'btn primary', onclick: save }, 'Enregistrer')));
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
  const f = { siteName: h('input', { type: 'text', value: s.siteName }), openLeadMin: h('input', { type: 'number', value: s.openLeadMin }), closeLagMin: h('input', { type: 'number', value: s.closeLagMin }), openScene: h('input', { type: 'text', value: s.openScene }), closeScene: h('input', { type: 'text', value: s.closeScene }),
    safetyCloseTime: h('input', { type: 'time', value: s.safetyCloseTime || '' }), autoEnabled: h('input', { type: 'checkbox', checked: s.autoEnabled }), sessionHours: h('input', { type: 'number', value: s.sessionHours }), journalKeepMonths: h('input', { type: 'number', min: 0, value: s.journalKeepMonths }),
    volumePresets: h('input', { type: 'text', value: JSON.stringify(s.volumePresets) }), allowedCidrs: h('input', { type: 'text', value: (s.allowedCidrs || []).join(', '), placeholder: 'ex. 10.8.0.0/24, 192.168.1.0/24 (vide = tout le réseau)' }) };
  const save = () => act(() => api('PUT', '/api/admin/settings', {
    siteName: f.siteName.value, openLeadMin: +f.openLeadMin.value, closeLagMin: +f.closeLagMin.value, openScene: f.openScene.value, closeScene: f.closeScene.value, safetyCloseTime: f.safetyCloseTime.value || null,
    autoEnabled: f.autoEnabled.checked, sessionHours: +f.sessionHours.value, journalKeepMonths: +f.journalKeepMonths.value, volumePresets: JSON.parse(f.volumePresets.value || '{}'), allowedCidrs: f.allowedCidrs.value.split(',').map((x) => x.trim()).filter(Boolean),
  }), 'Réglages enregistrés');
  body.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'Réglages généraux'), h('div', { class: 'form' },
    h('label', { class: 'f' }, h('span', {}, 'Nom de l\'exposition'), f.siteName), h('label', { class: 'f' }, h('span', {}, 'Allumer N min avant l\'ouverture'), f.openLeadMin), h('label', { class: 'f' }, h('span', {}, 'Éteindre N min après la fermeture'), f.closeLagMin),
    h('label', { class: 'f' }, h('span', {}, 'Scène d\'ouverture (identifiant)'), f.openScene), h('label', { class: 'f' }, h('span', {}, 'Scène de fermeture (identifiant)'), f.closeScene), h('label', { class: 'f' }, h('span', {}, 'Filet de sécurité (tout éteindre si oublié, à)'), f.safetyCloseTime),
    h('label', { class: 'f' }, h('span', {}, 'Durée d\'une session (heures)'), f.sessionHours), h('label', { class: 'f' }, h('span', {}, 'Garder le journal en ligne (mois, 0 = toujours)'), f.journalKeepMonths), h('label', { class: 'f' }, h('span', {}, 'Niveaux sonores (JSON, 0–100)'), f.volumePresets), h('label', { class: 'f' }, h('span', {}, 'Adresses autorisées (VPN, tablettes)'), f.allowedCidrs)),
    h('label', { class: 'row', style: 'margin:8px 0 14px' }, f.autoEnabled, 'Planning automatique actif'), h('button', { class: 'btn primary', onclick: () => save().catch((e) => toast(e.message, true)) }, 'Enregistrer')),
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
