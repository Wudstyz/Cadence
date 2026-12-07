/** Mini-générateur PDF (A4 paysage, Helvetica, tableau paginé), sans dépendance. */
const esc = (s) => String(s).replace(/[^\x20-\xff]/g, (c) => ({ '’': "'", '‘': "'", '–': '-', '—': '-', '…': '...', '€': 'EUR' })[c] || '?').replace(/([\\()])/g, '\\$1');

export function tablePdf({ title, subtitle, columns, rows, totals, notes = [] }) {
  const W = 842, H = 595, M = 40, RH = 17;
  const pages = [];
  let ops, y;
  const newPage = () => {
    ops = []; pages.push(ops);
    ops.push(`BT /F2 18 Tf ${M} ${H - M} Td (${esc(title)}) Tj ET`);
    ops.push(`BT /F1 10 Tf ${M} ${H - M - 18} Td (${esc(subtitle)}) Tj ET`);
    y = H - M - 46;
    row(columns.map((c) => c.label), true);
  };
  const total = columns.reduce((a, c) => a + c.w, 0), k = (W - 2 * M) / total;
  const row = (cells, bold) => {
    let x = M;
    if (bold) ops.push(`0.92 g ${M} ${y - 5} ${W - 2 * M} ${RH} re f 0 g`);
    cells.forEach((v, i) => {
      const c = columns[i], w = c.w * k, size = 9;
      let t = String(v ?? '');
      const max = Math.floor((w - 6) / (size * 0.5));
      if (t.length > max) t = t.slice(0, Math.max(1, max - 1)) + '…';
      const tw = t.length * size * 0.5;
      const tx = c.align === 'right' ? x + w - 4 - tw : x + 3;
      ops.push(`BT /F${bold ? 2 : 1} ${size} Tf ${tx.toFixed(1)} ${y} Td (${esc(t)}) Tj ET`);
      x += w;
    });
    ops.push(`0.8 G ${M} ${y - 5} m ${W - M} ${y - 5} l S`);
    y -= RH;
  };
  newPage();
  for (const r of rows) { if (y < M + 40) newPage(); row(r); }
  if (totals) { if (y < M + 40) newPage(); row(totals, true); }
  y -= 12;
  for (const n of notes) { if (y < M + 10) newPage(); ops.push(`BT /F1 8 Tf ${M} ${y} Td (${esc(n)}) Tj ET`); y -= 11; }
  pages.forEach((p, i) => p.push(`BT /F1 8 Tf ${W - M - 60} ${M - 20} Td (Page ${i + 1} / ${pages.length}) Tj ET`));

  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // pages, rempli plus bas
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = [];
  for (const p of pages) {
    const body = Buffer.from(p.join('\n'), 'latin1');
    const cid = objs.length + 2;
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cid} 0 R >>`));
    add({ stream: body });
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.map((n) => `${n} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  const parts = [Buffer.from('%PDF-1.4\n')], offs = [];
  let pos = parts[0].length;
  objs.forEach((o, i) => {
    offs.push(pos);
    const b = typeof o === 'string' ? Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1')
      : Buffer.concat([Buffer.from(`${i + 1} 0 obj\n<< /Length ${o.stream.length} >>\nstream\n`), o.stream, Buffer.from('\nendstream\nendobj\n')]);
    parts.push(b); pos += b.length;
  });
  const xref = [`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`, ...offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
  parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
  return Buffer.concat(parts);
}
