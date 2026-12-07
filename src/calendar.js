import { pad, ymd } from './util.js';

const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DOW_LABELS = { mon: 'Lundi', tue: 'Mardi', wed: 'Mercredi', thu: 'Jeudi', fri: 'Vendredi', sat: 'Samedi', sun: 'Dimanche' };

/** « HH:MM » → minutes depuis minuit (« 26:00 » = 2 h le lendemain). */
export function toMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) throw new Error(`heure invalide : ${hhmm}`);
  return Number(m[1]) * 60 + Number(m[2]);
}
const at = (day, min) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, min, 0, 0);
export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * Horaires d'un jour : une exception datée l'emporte (la dernière de la liste gagne), sinon le jour de la semaine.
 * Renvoie { open, close, label, source } ou null (fermé) ; { closed:true, label } pour une fermeture exceptionnelle.
 */
export function hoursFor(day, cal) {
  const key = ymd(day);
  let hit = null;
  for (const e of cal.exceptions || []) {
    const from = e.from || e.date, to = e.to || e.date;
    if (from && to && key >= from && key <= to) hit = e;
  }
  if (hit) return hit.closed ? { closed: true, label: hit.label || 'Fermeture exceptionnelle', source: 'exception' }
    : { open: hit.open, close: hit.close, label: hit.label || 'Horaires exceptionnels', source: 'exception' };
  const w = cal.weekly?.[DOW[day.getDay()]];
  return w ? { open: w.open, close: w.close, label: w.label || '', source: 'semaine' } : null;
}

/** Plan d'un jour : heures publiques + moments de lancement des scènes (avance / retard réglables). */
export function planFor(day, cal, s) {
  const h = hoursFor(day, cal);
  if (!h || h.closed) return null;
  const openPublic = at(day, toMin(h.open)), closePublic = at(day, toMin(h.close));
  return {
    day: ymd(day), label: h.label, openPublic, closePublic,
    openAt: new Date(openPublic.getTime() - s.openLeadMin * 60_000),
    closeAt: new Date(closePublic.getTime() + s.closeLagMin * 60_000),
  };
}

/** Le plan dont la fenêtre [ouverture − avance, fermeture + retard) contient `now` (hier compte : fermeture après minuit). */
export function activePlan(now, cal, s) {
  for (const d of [addDays(startOfDay(now), -1), startOfDay(now)]) {
    const p = planFor(d, cal, s);
    if (p && now >= p.openAt && now < p.closeAt) return p;
  }
  return null;
}

/** Prochains jours à afficher, avec leurs horaires. */
export function upcoming(now, cal, days = 14) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(startOfDay(now), i), h = hoursFor(d, cal);
    out.push({ date: ymd(d), dow: DOW[d.getDay()], ...(h || { closed: true, label: 'Fermé' }) });
  }
  return out;
}

export function validateCalendar(cal) {
  for (const [k, v] of Object.entries(cal.weekly || {})) {
    if (!DOW.includes(k)) throw new Error(`jour inconnu : ${k}`);
    if (v) { if (toMin(v.close) <= toMin(v.open)) throw new Error(`${DOW_LABELS[k]} : la fermeture doit suivre l'ouverture`); }
  }
  for (const e of cal.exceptions || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.from || e.date || '')) throw new Error('exception : date invalide');
    if (!e.closed) { if (toMin(e.close) <= toMin(e.open)) throw new Error(`exception ${e.date || e.from} : la fermeture doit suivre l'ouverture`); }
  }
  return cal;
}
export { pad };
