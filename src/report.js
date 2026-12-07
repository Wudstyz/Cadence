import fs from 'node:fs';
import path from 'node:path';
import { BUCKET_SECONDS } from './energy.js';
import { tablePdf } from './pdf.js';

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const fr = (n, d = 1) => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Rapport mensuel de consommation par appareil. month = 'YYYY-MM'. */
export function monthReport(db, fleet, month, now = new Date()) {
  const m = /^(\d{4})-(\d{2})$/.exec(month || '');
  if (!m) throw new Error('mois invalide (AAAA-MM)');
  const y = +m[1], mo = +m[2];
  const from = new Date(y, mo - 1, 1), to = new Date(y, mo, 1);
  const elapsed = Math.max(0, (Math.min(now, to) - from) / 1000);
  const expected = Math.max(1, elapsed / BUCKET_SECONDS);
  const rows = db.prepare(
    `SELECT device_id, SUM(avg_w)*${BUCKET_SECONDS}/3600.0/1000 kwh, SUM(on_frac)*${BUCKET_SECONDS}/3600.0 hours_on, COUNT(*) n
     FROM energy WHERE ts>=? AND ts<? GROUP BY device_id`).all(from / 1000, to / 1000);
  const out = rows.map((r) => {
    const it = fleet.items.get(r.device_id);
    const o = it?.def.options || {};
    const measured = !!(o.meter || it?.def.type === 'netio' || o.measure);
    return {
      id: r.device_id, name: it?.def.name || r.device_id, zone: it?.def.zone || '', type: it?.def.type || '',
      kwh: r.kwh, hoursOn: r.hours_on, avgW: r.hours_on > 0 ? (r.kwh * 1000) / r.hours_on : 0,
      coverage: Math.min(100, (r.n / expected) * 100), source: measured ? 'mesuré' : 'estimé (puissance nominale)',
    };
  }).sort((a, b) => a.zone.localeCompare(b.zone) || a.name.localeCompare(b.name));
  const zones = {};
  for (const r of out) zones[r.zone || '—'] = (zones[r.zone || '—'] || 0) + r.kwh;
  return { month, label: `${MONTHS[mo - 1]} ${y}`, rows: out, zones, totalKwh: out.reduce((a, r) => a + r.kwh, 0) };
}

const HEAD = ['Appareil', 'Zone', 'Énergie (kWh)', 'Allumé (h)', 'Puiss. moy. (W)', 'Mesures (%)', 'Source'];

export function reportCsv(rep) {
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [HEAD.map(q).join(';')];
  for (const r of rep.rows) lines.push([q(r.name), q(r.zone), fr(r.kwh, 2), fr(r.hoursOn, 1), fr(r.avgW, 0), fr(r.coverage, 0), q(r.source)].join(';'));
  lines.push([q('TOTAL'), '', fr(rep.totalKwh, 2), '', '', '', ''].join(';'));
  lines.push('', q('Par zone'));
  for (const [z, k] of Object.entries(rep.zones)) lines.push([q(z), fr(k, 2)].join(';'));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function reportPdf(rep, siteName, now = new Date()) {
  return tablePdf({
    title: `Consommation électrique - ${rep.label}`,
    subtitle: `${siteName} · rapport généré le ${now.toLocaleDateString('fr-FR')} par Cadence`,
    columns: [{ label: HEAD[0], w: 26 }, { label: HEAD[1], w: 14 }, { label: HEAD[2], w: 12, align: 'right' }, { label: HEAD[3], w: 10, align: 'right' },
      { label: HEAD[4], w: 15, align: 'right' }, { label: HEAD[5], w: 10, align: 'right' }, { label: HEAD[6], w: 20 }],
    rows: rep.rows.map((r) => [r.name, r.zone, fr(r.kwh, 2), fr(r.hoursOn, 1), fr(r.avgW, 0), fr(r.coverage, 0), r.source]),
    totals: ['TOTAL', '', fr(rep.totalKwh, 2), '', '', '', ''],
    notes: [
      'Mesuré : puissance relevée par la prise NETIO ; estimé : puissance nominale x temps allumé. "Mesures" = part de la période réellement relevée.',
      ...Object.entries(rep.zones).map(([z, k]) => `Zone ${z} : ${fr(k, 2)} kWh`),
    ],
  });
}

/**
 * Rapports mensuels automatiques : le mois écoulé est écrit (CSV + PDF) dans <données>/rapports/ dès qu'il est fini,
 * y compris les mois manqués si la machine est restée arrêtée. Un rapport déjà écrit n'est jamais réécrit.
 */
export function ensureMonthlyReports(db, fleet, dir, siteName, now = new Date(), maxBack = 12) {
  const out = path.join(dir, 'rapports');
  const first = db.prepare('SELECT MIN(ts) t FROM energy').get().t;
  if (!first) return [];
  fs.mkdirSync(out, { recursive: true });
  const made = [];
  const start = new Date(first * 1000);
  for (let i = 1; i <= maxBack; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    if (d < new Date(start.getFullYear(), start.getMonth(), 1)) break;
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const base = path.join(out, `consommation-${month}`);
    if (fs.existsSync(`${base}.pdf`) && fs.existsSync(`${base}.csv`)) continue;
    const rep = monthReport(db, fleet, month, now);
    fs.writeFileSync(`${base}.csv`, reportCsv(rep));
    fs.writeFileSync(`${base}.pdf`, reportPdf(rep, siteName, now));
    made.push(month);
  }
  return made;
}
