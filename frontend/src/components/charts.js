/* Small charts. */
/* ---------- Small charts ---------- */
function barChart(rows, label, unit = '') {
  const max = Math.max(1, ...rows.map(r => r.v));
  return `<ul class="bars" aria-label="${esc(label)}">${rows.map(r => `<li><span class="bl">${esc(r.k)}</span><span class="bt"><i style="width:${(r.v / max * 100).toFixed(1)}%"></i></span><b>${unit}${r.v.toLocaleString('en-GB')}</b></li>`).join('')}</ul>`;
}
function columnChart(rows, label) {
  const max = Math.max(1, ...rows.map(r => r.v));
  return `<div class="cols" role="img" aria-label="${esc(label)}: ${esc(rows.map(r => `${r.k} ${r.v}`).join(', '))}">${rows.map(r => `<div><b>${r.v}</b><i style="height:${r.v / max * 130}px"></i><span>${esc(r.k)}</span></div>`).join('')}</div>`;
}
function vitalsChart(rows) {
  if (rows.length < 2) return '';
  const W = 640, H = 200, x = i => 40 + i * (W - 70) / (rows.length - 1), y = v => H - 28 - (v - 50) / 130 * (H - 44);
  const line = (k, c) => `<polyline class="${c}" points="${rows.map((r, i) => `${x(i)},${y(r[k])}`).join(' ')}"/>${rows.map((r, i) => `<circle class="${c}" cx="${x(i)}" cy="${y(r[k])}" r="4"><title>${fmtDate(r.recorded_at)}: ${r[k]}</title></circle>`).join('')}`;
  return `<figure class="vchart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Blood pressure and heart rate over time">${[60, 100, 140, 180].map(v => `<line x1="36" x2="${W - 24}" y1="${y(v)}" y2="${y(v)}"/><text x="4" y="${y(v) + 4}">${v}</text>`).join('')}${line('systolic_bp', 's1')}${line('diastolic_bp', 's2')}${line('heart_rate', 's3')}${rows.map((r, i) => i % Math.ceil(rows.length / 5) ? '' : `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${fmtDate(r.recorded_at).slice(0, -5)}</text>`).join('')}</svg><figcaption><span class="k s1">Systolic (mmHg)</span><span class="k s2">Diastolic (mmHg)</span><span class="k s3">Heart rate (bpm)</span></figcaption></figure>`;
}
