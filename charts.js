// Kleine, abhängigkeitsfreie SVG-Charts (Linie + Balken) mit Antippen-Tooltip.
'use strict';
const Charts = (() => {
  const P = { l: 40, r: 12, t: 14, b: 26 };
  const H = 200;

  const dayNum = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const fmtN = v => v.toLocaleString('de-DE', { maximumFractionDigits: 1 });
  const fmtD = x => new Date(x * 864e5).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });

  function niceTicks(min, max, n = 4) {
    if (min === max) { min -= 1; max += 1; }
    const raw = (max - min) / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const e = raw / mag;
    const step = (e >= 7.5 ? 10 : e >= 3.5 ? 5 : e >= 1.5 ? 2 : 1) * mag;
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
    return { lo, hi, ticks };
  }

  function frame(el) {
    const W = Math.max(260, el.clientWidth || 320);
    return { W, H, iw: W - P.l - P.r, ih: H - P.t - P.b };
  }

  function empty(el, msg = 'Noch keine Daten') {
    el.innerHTML = `<div class="chart-empty">${msg}</div>`;
  }

  function axes(f, yt, sy, xt) {
    let s = '';
    for (const v of yt.ticks) {
      const y = sy(v);
      s += `<line class="grid" x1="${P.l}" x2="${f.W - P.r}" y1="${y}" y2="${y}"/>` +
           `<text class="ylab" x="${P.l - 6}" y="${y + 4}" text-anchor="end">${fmtN(v)}</text>`;
    }
    for (const t of xt) s += `<text class="xlab" x="${t.px}" y="${f.H - 6}" text-anchor="middle">${t.label}</text>`;
    return s;
  }

  function goalLine(f, sy, goal, unit) {
    const y = sy(goal);
    return `<line class="goal" x1="${P.l}" x2="${f.W - P.r}" y1="${y}" y2="${y}"/>` +
           `<text class="goal-lab" x="${f.W - P.r}" y="${y - 5}" text-anchor="end">Ziel ${fmtN(goal)} ${unit}</text>`;
  }

  // Tooltip: Antippen/Ziehen zeigt den nächsten Datenpunkt.
  function attachTip(el, f, items) {
    const svg = el.querySelector('svg');
    const g = svg.querySelector('.tip');
    if (!items.length) return;
    const show = e => {
      const r = svg.getBoundingClientRect();
      const x = (e.clientX - r.left) * (f.W / r.width);
      let best = items[0];
      for (const it of items) if (Math.abs(it.px - x) < Math.abs(best.px - x)) best = it;
      const w = best.label.length * 6.6 + 16;
      const bx = Math.min(Math.max(best.px - w / 2, P.l), f.W - P.r - w);
      g.innerHTML =
        `<line x1="${best.px}" x2="${best.px}" y1="${P.t}" y2="${f.H - P.b}"/>` +
        (best.py != null ? `<circle cx="${best.px}" cy="${best.py}" r="5" class="tip-dot"/>` : '') +
        `<rect x="${bx}" y="0" width="${w}" height="22" rx="6"/>` +
        `<text x="${bx + w / 2}" y="15" text-anchor="middle">${best.label}</text>`;
    };
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') show(e); });
  }

  function line(el, { series, goal = null, unit = '' }) {
    const pts = series.flatMap(s => s.points);
    if (!pts.length) return empty(el);
    const f = frame(el);
    const xs = pts.map(p => dayNum(p.x));
    let x0 = Math.min(...xs), x1 = Math.max(...xs);
    if (x0 === x1) { x0 -= 3; x1 += 3; }
    const ys = pts.map(p => p.y);
    if (goal != null) ys.push(goal);
    const y0 = Math.min(...ys), y1 = Math.max(...ys);
    const pad = (y1 - y0) * 0.1 || 1;
    const yt = niceTicks(Math.max(0, y0 - pad), y1 + pad);
    const sx = x => P.l + (x - x0) / (x1 - x0) * f.iw;
    const sy = y => P.t + (1 - (y - yt.lo) / (yt.hi - yt.lo)) * f.ih;

    const xt = [];
    const n = Math.min(4, Math.round(x1 - x0) + 1);
    for (let i = 0; i < n; i++) {
      const x = Math.round(x0 + (x1 - x0) * (n === 1 ? 0.5 : i / (n - 1)));
      xt.push({ px: sx(x), label: fmtD(x) });
    }

    let s = axes(f, yt, sy, xt);
    if (goal != null) s += goalLine(f, sy, goal, unit);
    for (const se of series) {
      if (!se.points.length) continue;
      const d = se.points.map((p, i) => `${i ? 'L' : 'M'}${sx(dayNum(p.x)).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
      s += `<path class="ln ${se.cls}" d="${d}"/>`;
      if (se.dots && se.points.length <= 60) {
        s += se.points.map(p => `<circle class="dot ${se.cls}" cx="${sx(dayNum(p.x)).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="3"/>`).join('');
      }
    }
    el.innerHTML = `<svg viewBox="0 0 ${f.W} ${f.H}" width="100%" height="${f.H}">${s}<g class="tip"></g></svg>`;

    const main = series[0].points;
    attachTip(el, f, main.map(p => ({
      px: sx(dayNum(p.x)), py: sy(p.y),
      label: `${fmtD(dayNum(p.x))}: ${fmtN(p.y)} ${unit}`
    })));
  }

  function bar(el, { data, goal = null, unit = '' }) {
    if (!data.length || data.every(d => !d.y)) return empty(el);
    const f = frame(el);
    const max = Math.max(goal || 0, ...data.map(d => d.y));
    const yt = niceTicks(0, max * 1.05);
    const sy = y => P.t + (1 - (y - yt.lo) / (yt.hi - yt.lo)) * f.ih;
    const bw = f.iw / data.length;
    const cx = i => P.l + i * bw + bw / 2;

    const xt = [];
    const n = Math.min(4, data.length);
    for (let i = 0; i < n; i++) {
      const idx = Math.round((data.length - 1) * (n === 1 ? 0 : i / (n - 1)));
      xt.push({ px: cx(idx), label: fmtD(dayNum(data[idx].x)) });
    }

    let s = axes(f, yt, sy, xt);
    const w = Math.max(1, bw * 0.7);
    data.forEach((d, i) => {
      if (!d.y) return;
      const y = sy(d.y);
      s += `<rect class="barr ${goal != null && d.y >= goal ? 'hit' : ''}" x="${(cx(i) - w / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${(sy(0) - y).toFixed(1)}" rx="${Math.min(3, w / 2)}"/>`;
    });
    if (goal != null) s += goalLine(f, sy, goal, unit);
    el.innerHTML = `<svg viewBox="0 0 ${f.W} ${f.H}" width="100%" height="${f.H}">${s}<g class="tip"></g></svg>`;

    attachTip(el, f, data.map((d, i) => ({
      px: cx(i), py: d.y ? sy(d.y) : null,
      label: `${fmtD(dayNum(d.x))}: ${fmtN(d.y)} ${unit}`
    })));
  }

  return { line, bar };
})();
