
'use strict';
const FS = k => (DATA && DATA.fields[k] && DATA.fields[k].short) || k;
const NM = t => t == null ? t : String(t).replace(/(^|[^A-Za-z0-9_\-])([DXYZ])(?![A-Za-z0-9_])/g, (m, p, l) => p + FS(l));

/* ============================================================
   Helpers
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const FIELDS = ['Y', 'X', 'Z', 'D'];
const FC = k => `var(--${DATA.fields[k].color})`;
const FN = k => DATA.fields[k].name;
const MN = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MNF = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const PAL = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c5)', 'var(--c6)', 'var(--c4)', 'var(--c7)', 'var(--c8)'];
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nfCache = {};
function fmt(v, d) {
  if (v == null || isNaN(v)) return '—';
  if (d == null) { const a = Math.abs(v); d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3; }
  const k = d;
  nfCache[k] = nfCache[k] || new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: d });
  return nfCache[k].format(v);
}
const fmtF = (v, d) => v == null || isNaN(v) ? '—' : new Intl.NumberFormat('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
const pct = (v, d = 1) => v == null || isNaN(v) ? '—' : fmtF(v * 100, d) + '%';
const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const avg = a => { const b = a.filter(v => v != null); return b.length ? sum(b) / b.length : null; };
const mLabel = m => { const [y, mm] = m.split('-'); return MN[+mm - 1] + ' ' + y.slice(2); };
const mLong = m => { const [y, mm] = m.split('-'); return MNF[+mm - 1] + ' ' + y; };
const ratio = (a, b) => (a == null || !b) ? null : a / b;
function pill(r, goodHigh = true, label) {
  if (r == null) return '<span class="pill neutral">нет данных</span>';
  const ok = goodHigh ? r >= 1 : r <= 1;
  const near = Math.abs(r - 1) < 0.02;
  const cls = ok ? 'good' : near ? 'warn' : 'bad';
  return `<span class="pill ${cls}">${label || pct(r)}</span>`;
}
function lastIdx(arr) { let l = -1; arr.forEach((v, i) => { if (v != null) l = i; }); return l; }

/* ============================================================
   Chart engine (SVG)
   ============================================================ */
const CHARTS = [];
let chartSeq = 0;
function chartBox(spec) {
  const id = 'ch' + (++chartSeq);
  CHARTS.push({ id, spec, sig: (spec.title || '') + '|' + JSON.stringify(spec.cats) + JSON.stringify(spec.series.map(s => [s.name, s.values])) });
  return `<div class="legend">${legendHTML(spec)}</div><div class="chart" id="${id}"></div>`;
}
function swatch(s) {
  if (s.kind === 'line') return `<svg width="18" height="10" aria-hidden="true"><line x1="1" y1="5" x2="17" y2="5" style="stroke:${s.color};stroke-width:2.5" ${s.dash ? 'stroke-dasharray="4 3"' : ''}/></svg>`;
  if (s.hatch) return `<svg width="12" height="12" aria-hidden="true"><defs><pattern id="lg${(s.color + '').replace(/\W/g, '')}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" style="fill:${s.color};opacity:.18"/><line x1="0" y1="0" x2="0" y2="4" style="stroke:${s.color};stroke-width:1.6"/></pattern></defs><rect x=".5" y=".5" width="11" height="11" rx="2" fill="url(#lg${(s.color + '').replace(/\W/g, '')})" style="stroke:${s.color}"/></svg>`;
  return `<span class="dot" style="background:${s.color}"></span>`;
}
function legendHTML(spec) {
  if (spec.noLegend) return '';
  return spec.series.filter(s => !s.noLegend).map(s => `<span>${swatch(s)}${esc(s.name)}</span>`).join('');
}
function nice(min, max, count = 5) {
  if (min === max) { if (max === 0) max = 1; else if (max > 0) min = 0; else max = 0; }
  const span = max - min;
  let step = Math.pow(10, Math.floor(Math.log10(span / count)));
  const err = span / count / step;
  if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
  const lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step;
  const t = []; for (let v = lo; v <= hi + step / 2; v += step) t.push(+v.toFixed(10));
  return { lo, hi, t, step };
}
const _lblCtx = document.createElement('canvas').getContext('2d'), _lblCache = {}, _lumCache = {};
function isDark(color) {   // тёмная заливка → белая подпись
  const key = color + '|' + (document.documentElement.dataset.theme || '');
  if (key in _lumCache) return _lumCache[key];
  let c = color; const m = /var\((--[\w-]+)\)/.exec(c); if (m) c = getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim();
  _lblCtx.fillStyle = '#000'; _lblCtx.fillStyle = c; const h = _lblCtx.fillStyle;
  let r = 0, g = 0, b = 0;
  if (/^#[0-9a-f]{6}$/i.test(h)) { r = parseInt(h.slice(1, 3), 16); g = parseInt(h.slice(3, 5), 16); b = parseInt(h.slice(5, 7), 16); }
  else { const q = h.match(/\d+/g) || [0, 0, 0]; [r, g, b] = q.map(Number); }
  return (_lumCache[key] = (0.299 * r + 0.587 * g + 0.114 * b) < 140);
}
function measureLbl(t, fs) {
  const k = fs + '|' + t; if (_lblCache[k]) return _lblCache[k];
  _lblCtx.font = `800 ${fs}px ${getComputedStyle(document.body).fontFamily}`;
  return (_lblCache[k] = _lblCtx.measureText(t).width);
}
function drawChart(el, spec) {
  const W = Math.max(260, el.clientWidth);
  const A = el.dataset.anim === '1'; delete el.dataset.anim; el.classList.toggle('fx', A);
  const narrow = W < 520;
  const H = spec.height || (narrow ? 230 : 270);
  const series = spec.series;
  const cats = spec.cats, n = cats.length;
  const hasRight = series.some(s => s.axis === 'right');
  const yf = spec.yFmt || (v => fmt(v));
  const rf = spec.rFmt || (v => fmt(v));
  // ---- domains
  const bars = series.filter(s => s.kind !== 'line');
  const stacks = [...new Set(bars.map(s => s.stack || s.name))];
  let lmin = Infinity, lmax = -Infinity;
  for (let i = 0; i < n; i++) for (const st of stacks) {
    let pos = 0, neg = 0, any = false;
    for (const s of bars) if ((s.stack || s.name) === st) { const v = s.values[i]; if (v == null) continue; any = true; v >= 0 ? pos += v : neg += v; }
    if (any) { lmax = Math.max(lmax, pos); lmin = Math.min(lmin, neg); }
  }
  for (const s of series) if (s.kind === 'line' && s.axis !== 'right') for (const v of s.values) if (v != null) { lmax = Math.max(lmax, v); lmin = Math.min(lmin, v); }
  if (!isFinite(lmax)) { lmax = 1; lmin = 0; }
  const zero = spec.zero !== false || bars.length;
  const LBL = spec.labels !== false;
  if (LBL && bars.length) { if (lmax > 0) lmax *= 1.1; if (lmin < 0) lmin *= 1.1; }
  if (zero) { lmin = Math.min(0, lmin); lmax = Math.max(0, lmax); }
  else { const pad = (lmax - lmin) * 0.08 || Math.abs(lmax) * 0.05 || 1; lmin -= pad; lmax += pad; }
  if (spec.yMin != null) lmin = spec.yMin; if (spec.yMax != null) lmax = Math.max(spec.yMax, spec.yMaxSoft ? lmax : spec.yMax);
  const L = nice(lmin, lmax, narrow ? 4 : 5);
  let R = null;
  if (hasRight) {
    let rmin = Infinity, rmax = -Infinity;
    for (const s of series) if (s.axis === 'right') for (const v of s.values) if (v != null) { rmin = Math.min(rmin, v); rmax = Math.max(rmax, v); }
    if (!isFinite(rmax)) { rmin = 0; rmax = 1; }
    if (spec.rZero !== false) rmin = Math.min(0, rmin);
    R = nice(rmin, rmax, L.t.length - 1);
  }
  // ---- margins
  const lw = Math.max(...L.t.map(v => String(yf(v)).length)) * 6.6 + 10;
  const rw = R ? Math.max(...R.t.map(v => String(rf(v)).length)) * 6.6 + 12 : 8;
  const m = { l: Math.max(30, lw), r: Math.max(8, rw), t: LBL ? 16 : 10, b: 24 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const band = iw / n;
  const y = v => m.t + ih - (v - L.lo) / (L.hi - L.lo) * ih;
  const yr = v => m.t + ih - (v - R.lo) / (R.hi - R.lo) * ih;
  const cx = i => m.l + band * i + band / 2;
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(spec.title || 'график')}"><defs>`;
  const pats = {};
  series.forEach(s => {
    if (s.hatch && !pats[s.color]) {
      const pid = 'p' + Math.random().toString(36).slice(2, 8);
      pats[s.color] = pid;
      svg += `<pattern id="${pid}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" style="fill:${s.color};opacity:.16"/><line x1="0" y1="0" x2="0" y2="5" style="stroke:${s.color};stroke-width:1.8"/></pattern>`;
    }
  });
  svg += '</defs><g class="hlg"></g>';
  // grid + left ticks
  L.t.forEach(v => {
    svg += `<line class="${v === 0 ? 'base' : 'gl'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`;
    svg += `<text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${esc(yf(v))}</text>`;
  });
  if (R) R.t.forEach(v => { svg += `<text x="${W - m.r + 6}" y="${yr(v) + 4}">${esc(rf(v))}</text>`; });
  // reference lines
  (spec.refs || []).forEach(r => {
    const yy = y(r.v);
    svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}" style="stroke:${r.color || 'var(--ink-2)'};stroke-width:1.2" stroke-dasharray="5 4"/>`;
    if (r.label) svg += `<text x="${W - m.r - 4}" y="${yy - 5}" text-anchor="end" style="fill:${r.color || 'var(--ink-2)'};font-weight:600">${esc(r.label)}</text>`;
  });
  // bars
  const gw = band * (spec.barWidth || (stacks.length > 1 ? 0.8 : 0.66));
  const sw = gw / Math.max(1, stacks.length);
  const y0 = y(Math.max(L.lo, Math.min(L.hi, 0))), dly = Math.min(45, 650 / n);
  const LB = [];                       // кандидаты подписей: {x, y, t, pr, cls, anchor}
  const lf = (v, s) => (s && s.lFmt) ? s.lFmt(v) : spec.lFmt ? spec.lFmt(v) : spec.yFmt && !spec.lRaw ? spec.yFmt(v) : (Math.abs(v) >= 100 ? fmtF(v, 0) : Math.abs(v) >= 10 ? fmtF(v, 1) : fmtF(v, Math.abs(v) < 1 && v !== 0 ? 2 : 1)) + (s && s.unit === '%' ? '%' : '');
  for (let i = 0; i < n; i++) {
    stacks.forEach((st, si) => {
      let pos = 0, neg = 0, nSeg = 0, tot = 0, lastY = null, lastNeg = false, lastS = null;
      const x0 = m.l + band * i + (band - gw) / 2 + sw * si;
      const pad = stacks.length > 1 ? Math.min(2, sw * 0.12) : 0;
      for (const s of bars) {
        if ((s.stack || s.name) !== st) continue;
        const v = s.values[i]; if (v == null || v === 0) continue;
        const a = v >= 0 ? pos : neg, b = a + v;
        v >= 0 ? pos = b : neg = b;
        const y1 = y(Math.max(a, b)), y2 = y(Math.min(a, b));
        const h = Math.max(0.5, y2 - y1);
        const fill = s.hatch ? `url(#${pats[s.color]})` : s.color;
        const style = s.hatch ? `fill:${fill};stroke:${s.color};stroke-width:1` : `fill:${fill}`;
        svg += `<rect x="${x0 + pad / 2}" y="${y1}" width="${Math.max(1, sw - pad)}" height="${h}" rx="${Math.min(2, sw / 4)}" style="${style}${A ? `;transform-origin:0 ${y0}px;animation-delay:${Math.round(i * dly + si * 35)}ms` : ''}" class="fx-bar"${s.opacity ? ` opacity="${s.opacity}"` : ''}/>`;
        nSeg++; tot += v; lastS = s;
        if (LBL && !s.noLabel) LB.push({ dark: !s.hatch && isDark(s.color), seg: true, x: x0 + sw / 2, y: (y1 + y2) / 2 + 3.5, h, w: sw - pad, t: lf(v, s), pr: 2, cls: s.hatch ? 'dl dl-in dl-p' : 'dl dl-in', stack: st, i });
        lastY = v >= 0 ? y(pos) : y(neg); lastNeg = v < 0;
      }
      if (LBL && nSeg) {
        const multi = nSeg > 1, sOne = lastS || bars.find(s => (s.stack || s.name) === st);
        // одиночный столбец — подпись над ним; стопка — подписи сегментов внутри и итог над стопкой
        const top = lastY, hgt = lastNeg ? 0 : y0 - lastY, dk = !!(sOne && !sOne.hatch && isDark(sOne.color));
        if (!multi) { const k = LB.length - 1; LB[k] = { dark: dk, x: x0 + sw / 2, y: lastNeg ? lastY + 12 : lastY - 4, t: LB[k].t, pr: 1, cls: sOne && sOne.hatch ? 'dl dl-p' : 'dl', w: sw, top, hgt }; }
        else LB.push({ x: x0 + sw / 2, y: lastNeg ? lastY + 12 : lastY - 4, t: lf(tot, sOne), pr: 0, cls: 'dl dl-tot', w: sw, top, hgt });
      }
    });
  }
  // lines
  const lineN = series.filter(s => s.kind === 'line' && !s.dash).length;
  series.filter(s => s.kind === 'line').forEach(s => {
    const Y = s.axis === 'right' ? yr : y;
    let d = '', pen = false, pts = [];
    s.values.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += (pen ? 'L' : 'M') + cx(i).toFixed(1) + ' ' + Y(v).toFixed(1); pen = true; pts.push([cx(i), Y(v)]);
    });
    if (s.area && pts.length > 1) svg += `<path class="${A ? 'fx-fade' : ''}" d="M${pts[0][0].toFixed(1)} ${(m.t + ih).toFixed(1)}${pts.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('')}L${pts[pts.length - 1][0].toFixed(1)} ${(m.t + ih).toFixed(1)}Z" style="fill:${s.color};opacity:.12"/>`;
    svg += `<path class="${A ? (s.dash ? 'fx-fade' : 'fx-line') : ''}"${s.dash ? '' : ' pathLength="1"'} d="${d}" fill="none" style="stroke:${s.color};stroke-width:${s.width || 2.2}${A ? ';animation-delay:120ms' : ''}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    const showDots = s.dots != null ? s.dots : n <= 30;
    if (showDots || pts.length === 1) pts.forEach(p => { svg += `<circle cx="${p[0]}" cy="${p[1]}" r="${n <= 14 ? 3.2 : 2.4}" class="fx-dot" style="fill:var(--surface);stroke:${s.color};stroke-width:1.8${A ? `;animation-delay:${Math.round(150 + (p[0] - m.l) / iw * 1100)}ms` : ''}"/>`; });
    if (!s.dash && pts.length > 2 && lineN <= 4) { const p = pts[pts.length - 1]; svg += `<circle class="fx-pulse" cx="${p[0]}" cy="${p[1]}" r="5" style="fill:none;stroke:${s.color};stroke-width:2"/>`; }
    if (LBL && !s.noLabel) {
      const idx = s.values.map((v, i) => v == null ? -1 : i).filter(i => i >= 0); if (!idx.length) return;
      const vals = idx.map(i => s.values[i]), imax = idx[vals.indexOf(Math.max(...vals))], imin = idx[vals.indexOf(Math.min(...vals))], ilast = idx[idx.length - 1];
      const key = new Set([ilast, imax, imin]);
      idx.forEach(i => { if (s.dash && n > 12 && !key.has(i)) return; const v = s.values[i], yy = Y(v); const pr = key.has(i) ? (s.dash ? 4 : 3) : (s.dash ? 6 : 5);
        LB.push({ x: cx(i), y: yy - 7, alt: yy + 15, t: lf(v, s), pr, cls: 'dl dl-ln', col: s.color, line: true }); });
    }
  });
  // ---- размещение подписей без наложений: по приоритету, в границах графика
  if (LBL && LB.length) {
    const placed = [], fs = narrow ? 9.5 : 10.5;
    const tw = t => measureLbl(t, fs) + 6;
    const box = (x, yb, t) => { const w = tw(t); return { x1: x - w / 2, x2: x + w / 2, y1: yb - fs, y2: yb + 3 }; };
    const hit = b => placed.some(p => b.x1 < p.x2 && b.x2 > p.x1 && b.y1 < p.y2 && b.y2 > p.y1);
    const inside = b => b.x1 >= m.l - 2 && b.x2 <= W - m.r + 2 && b.y1 >= 1 && b.y2 <= m.t + ih + 1;
    LB.sort((a, b) => a.pr - b.pr).forEach(l => {
      const w = tw(l.t);
      if (l.seg) { if (l.h < fs + 3 || w > l.w - 2) return; }
      else if (!l.line && w > Math.max(l.w * 1.3, l.w + 8)) {
        // не помещается по ширине — пробуем вертикально внутри столбца
        if (!(l.hgt >= w + 4 && l.w >= fs - 1)) return;
        const vb = { x1: l.x - fs / 2 - 1, x2: l.x + fs / 2 + 1, y1: l.top + 3, y2: l.top + 3 + w };
        if (hit(vb)) return; placed.push(vb);
        svg += `<text class="${l.cls} dl-v${l.dark && l.pr !== 0 && !/dl-p/.test(l.cls) ? ' dl-w' : ''}${A ? ' fx-fade' : ''}" transform="translate(${(l.x + fs / 2 - 1.5).toFixed(1)} ${(l.top + 4).toFixed(1)}) rotate(-90)" text-anchor="end">${esc(l.t)}</text>`;
        return;
      }
      let b = box(l.x, l.y, l.t), yy = l.y;
      if (l.line && (!inside(b) || hit(b)) && l.alt) { const b2 = box(l.x, l.alt, l.t); if (inside(b2) && !hit(b2)) { b = b2; yy = l.alt; } }
      if (!inside(b) || hit(b)) return;
      placed.push(b);
      svg += `<text class="${l.cls}${l.seg && l.dark ? ' dl-w' : ''}${A ? ' fx-fade' : ''}" x="${l.x}" y="${yy}" text-anchor="middle"${l.col ? ` style="fill:${l.col}"` : ''}>${esc(l.t)}</text>`;
    });
  }
  // x labels
  const xl = cats.map((c, i) => spec.xFmt ? spec.xFmt(c, i) : String(c));
  const maxLen = Math.max(...xl.map(s => (s || '').length), 1);
  const fit = Math.max(1, Math.floor(iw / (maxLen * 6.4 + 10)));
  let idxs = xl.map((s, i) => s ? i : -1).filter(i => i >= 0);
  const step = Math.ceil(idxs.length / fit);
  idxs = idxs.filter((_, k) => k % step === 0);
  idxs.forEach(i => { svg += `<text x="${cx(i)}" y="${H - 6}" text-anchor="middle">${esc(xl[i])}</text>`; });
  svg += '</svg>';
  el.innerHTML = svg + '<div class="tip"></div>';
  // ---- interaction
  const sv = el.querySelector('svg'), tip = el.querySelector('.tip'), hlg = sv.querySelector('.hlg');
  const tf = spec.tipFmt || ((v, s) => (s.axis === 'right' ? rf(v) : fmt(v)) + (s.unit ? ' ' + s.unit : ''));
  function show(ev) {
    const r = sv.getBoundingClientRect();
    const scale = W / r.width;
    const px = (ev.clientX - r.left) * scale;
    const i = Math.floor((px - m.l) / band);
    if (i < 0 || i >= n) { hide(); return; }
    const rows = series.filter(s => !s.noTip && s.values[i] != null).map(s => `<div class="r"><span><i class="sw" style="background:${s.color}"></i>${esc(s.name)}</span><span>${esc(tf(s.values[i], s, i))}</span></div>`).join('');
    const extra = spec.tipExtra ? spec.tipExtra(i) : '';
    if (!rows && !extra) { hide(); return; }
    hlg.innerHTML = `<rect class="hl" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}"/>`;
    tip.innerHTML = `<b>${esc(spec.tipTitle ? spec.tipTitle(cats[i], i) : xl[i] || cats[i])}</b>${rows}${extra}`;
    tip.style.opacity = 1;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = (cx(i) / scale) - tw / 2;
    left = Math.max(0, Math.min(r.width - tw, left));
    let top = (m.t / scale) - th - 6;
    if (top < -th + 10) top = 0;
    tip.style.transform = `translate(${left}px, ${Math.max(-th - 4, top)}px)`;
  }
  function hide() { tip.style.opacity = 0; hlg.innerHTML = ''; }
  sv.addEventListener('pointermove', show);
  sv.addEventListener('pointerdown', show);
  sv.addEventListener('pointerleave', hide);
}
function drawAll() { CHARTS.forEach(c => { const el = document.getElementById(c.id); if (el) drawChart(el, c.spec); }); }
let rzT; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { drawAll(); placeInk(); }, 120); });

/* horizontal bars (HTML) */
function hbars(rows, opts = {}) {
  // rows: [{label, bars:[{v, color, hatch, text}]}]
  const max = opts.max || Math.max(...rows.flatMap(r => r.bars.map(b => Math.abs(b.v || 0))), 1e-9);
  const thin = rows.some(r => r.bars.length > 1);
  return `<div class="hb">${rows.map((r, ri) => `<div class="hb-row${thin ? ' thin' : ''}" style="--i:${ri}"><span class="hb-l">${r.label}${r.extra ? `<span class="hb-x">${r.extra}</span>` : ''}</span><div class="hb-bars">${r.bars.map(b => {
    const w = b.v == null ? 0 : Math.max(0, Math.min(100, Math.abs(b.v) / max * 100));
    const bg = b.hatch ? `repeating-linear-gradient(135deg, ${b.color} 0 2px, transparent 2px 5px);outline:1px solid ${b.color};outline-offset:-1px` : b.color;
    return `<div class="hb-line"><div class="hb-track"><div class="hb-bar${b.hatch ? ' hatch' : ''}" style="width:${w}%;background:${bg}"></div>${!b.hatch && w > 0 && b.color !== 'var(--c8)' ? `<i class="hb-cap" style="left:${w}%;--c:${b.color}"></i>` : ''}</div><span class="hb-v">${b.text != null ? b.text : fmt(b.v)}</span></div>`;
  }).join('')}</div></div>`).join('')}</div>`;
}
function hbLegend(items) { return `<div class="legend">${items.map(i => `<span>${swatch(i)}${esc(i.name)}</span>`).join('')}</div>`; }

/* building blocks */
function kpis(list) {
  return `<div class="kpis">${list.map(k => `<div class="kpi"><span class="l">${NM(k.l)}</span><span class="v">${k.v}${k.u ? `<small>${k.u}</small>` : ''}</span>${k.s ? `<span class="s">${NM(k.s)}</span>` : ''}</div>`).join('')}</div>`;
}
let PANEL_NOTE = '';
function panel(title, unit, body, note, right) {
  title = NM(title); note = NM(note);
  if (PANEL_NOTE) note = note ? `<b>${PANEL_NOTE}</b> ${note}` : `<b>${PANEL_NOTE}</b>`;
  return `<div class="panel"><div class="chart-head"><h3>${title}</h3>${right || ''}${unit ? `<span class="unit">${unit}</span>` : ''}</div>${body}${note ? `<p class="note">${note}</p>` : ''}</div>`;
}
function table(cols, rows, opts = {}) {
  // cols: [{t, v:bool}] ; rows: [{cells:[], cls}]
  return `<div class="tbl-wrap${opts.fit ? ' tbl-fit' : ''}"${opts.max ? ` style="max-height:${opts.max}px;overflow:auto"` : ''}><table><thead><tr>${cols.map(c => `<th${c.v ? ' class="v"' : ''}>${c.t}</th>`).join('')}</tr></thead><tbody>${rows.map(r => {
    if (r.group) return `<tr class="grp"><td colspan="${cols.length}">${r.group}</td></tr>`;
    return `<tr${r.cls ? ` class="${r.cls}"` : ''}>${r.cells.map((c, i) => `<td${cols[i] && cols[i].v ? ' class="v"' : ''}>${c == null ? '—' : c}</td>`).join('')}</tr>`;
  }).join('')}</tbody></table></div>`;
}
function seg(id, opts, cur, cls = 'sm') {
  return `<div class="seg ${cls}" role="group" data-seg="${id}">${opts.map(o => `<button type="button" data-v="${esc(o.v)}" aria-pressed="${o.v === cur}">${o.dot ? `<span class="dot" style="background:${o.dot}"></span>` : ''}${esc(o.t)}</button>`).join('')}</div>`;
}
function secHead(t, p, right) { t = NM(t); p = NM(p); return `<div class="sec-head"><div><h2>${t}</h2>${p ? `<p>${p}</p>` : ''}</div>${right || ''}</div>`; }
function srcNote(t) { return ''; }
const logoImg = (k, cls = '') => DATA && DATA.logos && DATA.logos[k] ? `<span class="lg ${cls}"><img src="${DATA.logos[k]}" alt="${esc(FS(k))}" loading="lazy"></span>` : '';

/* ============================================================
   State
   ============================================================ */
const TABS = [
  { id: 'ov', t: 'Общие данные' }, { id: 'geo', t: 'Геология' }, { id: 'drill', t: 'Бурение' }, { id: 'prod', t: 'Добыча' }, { id: 'mk', t: 'Маркетинг' }, { id: 'en', t: 'Электроэнергетика' },
  { id: 'eco', t: 'Экология' }, { id: 'rel', t: 'Надёжность' }, { id: 'lc', t: 'Местное содержание' }, { id: 'econ', t: 'Экономика' }, { id: 'proj', t: 'Проекты' }, { id: 'tech', t: 'Тех. схемы' }];
const S = { tab: 'ov', field: 'all', sub: {} };
function readHash() {
  const [t, f] = location.hash.replace('#', '').split('/');
  if (TABS.some(x => x.id === t)) S.tab = t;
  if (f && (f === 'all' || FIELDS.includes(f))) S.field = f;
}
function writeHash() {
  const h = `#${S.tab}/${S.field}`;
  if (location.hash === h || location.href.startsWith('about:')) return;
  try { history.replaceState(null, '', h); } catch (e) { /* превью в srcdoc-iframe: адресной строки нет, состояние живёт в S */ }
}
const sub = (k, def) => S.sub[k] != null ? S.sub[k] : def;

const KBV_LOGO = 'data:image/webp;base64,UklGRrgnAABXRUJQVlA4IKwnAABQiwCdASriAAQBPj0ci0OiIaEU26WYIAPEszdwuUhurV/u2ru9P/p/7Uf1H9pvlAqb9P/oX6l/uX7b/FXut47/3f3M+975F+Zf67+xf5j9ofmR/dP6j/KPcH+ff8p7gH6U/7z+y/5b9mfjL9Rn9X/4HqA/pv+T/ZX3cv8v+2XuV/r/+X/Z//b/IB/P/83//OwP/db2Cf3M///s//9X9wPg6/rf/A/br2hf+/7AH//9tv+Af//iLv7D+Pfgd/fOjb82+1Pry48+uv/S9Fv499gPzH9y/aj8ifvH/Df7v8h/NH5g/2fqBfkP8v/yH5d/mrxzO1/6n0Bfar6h/rf7v+Sfwr/Kf8D+u+pP2k/43uA/zv+t/7H8wv7z/////+D/7/wYfM/YB/nf9s/6P+W/JL6Z/6b/3f6f81fbR+i/5n/1f6X4C/5r/YP+d/gvbT///t6/dP//+7N+453d8+ydzH0QmBG9u0muZ8jfI3yN4sSzRfR1gnMIHXfGJd5EmZYbMC4WNunhVYQXz7ZrY2IVG4lHy+YmbeSFieaG2evNVEIUb+McKtApLrxtlzniSmXQKLk4OI6Ucyp/tmtb+vquRwcjnrCmHOv9IIOv92a0p7T+UXVWvC9DdFAj3KRSD6fNjgp66qa6JRc9LEW2dN6JFq0JOq0sr4DZsn33kWO6QsiznJcM5Fy0+vsQcpAV0dw8HIuvs9IGE8uffkF5tWk+T4EuZRDvKjqeEK4IJZ47rwO/Ct73mSpv0vAOtG3vCtXxEH4QOukhGrzUTfHm5gBXtCan1c4/7uOVfhBGQWcXY0A9an5EqdA6RN6AkwgzGRRUmkzumao2h7ipThGVfaV647jCwmkCaPE8S7xAAcbT5x31fFf2ed24Z+Ld6paQpR1zrnQhgLC40N6+NQIreEnWNYrHi3U1WP9r/hjpLxlMKOJM1ESUc0H77+FfgculL8R+kqxTtxfA96HbocPWZsB4MVkEF1mxRS3Aw3ctmbs/i8FfjFSs1w3xHRYinCAUq0deZ2RDTYNv/ES5iJD+kK2zW7L71WUwhnFfS8nzPv5qxfjrOawlT9ftNUt2X6e+noc83SfPbjopPn2zT3lnsaeneFkY80IVJjSq5uRo5+DOzhuqpKHthGVLSiXjrLoK8zcjuUNWzmYeewBSgssdW+arO5UuNl2Ov3cB+ZGVEqCJxefmzA0OPbx/r5AGp9M4sKVQv3f+U2uxNz1W/WuWjUIPY9Feq+1EkeI9j3035rL5Ob4N4wp/BL60X0gynmFGgYpuGL+tpBbcWfW1hL/u2e+dAXUGESIe8yPaC/FAS9lXz1EB05hvbzhnxiyQ3m9oVHd5rt4D+GkbOSzeCEbcUTz7vk9fVOXGgB6EG0Nd1aEUZQ+3d7/cZW0DCTKPqZTb/9ZgzZHd8Y7zmwe9Wro7TyO6LnO2X34PdbZU8H7WJKJ1Vxfpgsxn2NOcs/N+62Jc/Lp6LP+2w6tjQpUeqJRXpS3nx2vAcA0wAP7/wysC1moFOJOuVbTxHEmG3u2owf2wc07CbfZJWa/2uWmxfCYGqQ1c0wggtHWitgFE46u60ECuQynkffziJ0iLZaWdgeDX9GjcW3Y/6pybYACIKQuK2z2OnXx6d/C6QTVPBtzxSiOSpQkOdPGxpX4gk6PvBWORWaKX5QklazGLMAZhUEDopNFqmJLG+h0/hauQeoBOKSyt1yXlSe8tEgBytwjHiqfcs35ZbFVj+IcuFX+1XGXvfe9xc/q2a6JWMoBtsJt+KZd0e9QTNmcTN8rlWtodpGmBjXC3OKCBn6Z+6t2lwWp2RxR5jeqovDKhr45aioGd2qmUD1AaanzHHDYRCPgsSX3zIF/DjArgdetd1C7wMEIFWqdqTg2xAgaYa9vlJzhEUDDuonpTneyOccu6oMB3f//DlgbPonPx1z7FYCoYs8sYJtYA9Z8egjB1THSSxocDCRd11tefCben5/JUjVguZMOiukMZBDyF1wezgscDHI1BJ23ZYah9F0RQQBc24Srum1G7XjpTHKYCbiYrN1y80WHJJiLvj6Ir0tCAoUtANdi7muWh+BJyGrzaxEG0wdBnu2t53EqdGVEbtGvoYNaqKbbGk7Sn7y0h5FVwsApLONNrmg8JzV5+jQuTwOwt27MejvTcnOcx420UWSTajygnCdrl+P28v3PNZ/LXwBaZKhGdDCIQKY7KN/LuN6RmExV2C8dwdzah9UQJWbbQa0hHJOwCN267FPa8+/cQROE63KHR+juPJjJJJ58emVCDbIGhctbvikyBQhv1GHSsFgJkiF0Ma7BHse5qDd6eiIyochakl9hXJ2z4KNYrnEp228lX4113/MAtOyv7zMWZlIHVJt1YiB5F4/tlOrlUMAeFzjpB3kdxACY/wByOSmbpmAzDowZ2IUcXTJ35RMDssgg4gE7mWxb+rP5HisOaZINYr39E6Vg3CAcwzQboYHex293PYnKOOAVisbjHHU97OQYt+VUeteZnfRqTRgR0B69Sgvz0yIbjzqaEcFsXZcaac9MoDftoPxfoj7E57C0maOhjgY6haQ4xiOzlj66VghMPs0N+rcQbqHz66augz5QB+HNXi+TzFC0SNj1bRYxv1DpRPxjiOXKXyKrUzk/tFJ2hbGNwTZNRF3ujkfiis8Y/6aLJ+ps50YbQnJGKUSu0q47zc5pWGnP786Vy1GxPzTdgL4JZK+qldbGZ3qJ35+sH34b9TCecpmOE0gUfrGEP0LxqU2OH6UNIZIJ/+/nt4fj2F8Ystv3C/eUP6onegOjp7FVuMSZttES30oCs5mhTOQBW9v78tMIxh2aFl+RPEStUFze76CLICfxCyVBPmoKhvZiLtiwoJ/RZiPjPBfRxnr4UPMWdMjP74av8u9jB/c5t6fDmmk51f8YaEEGj1qKitKWGKYltrRPgF6UFdZvM7ruqw/BdTDJu/uAa84cGvxAKvJWn8vYchgFpdqFBmasYmwN0UzyYXWwtDlFEcVp6YiRrJHQZvGuC+V/E+pAlUwI74D1tmt1ROGnn8LCPTk51D4J2dFOuXktSpw1jM03Rsqk4XAM+JFlPxQakmRpUZ2MwI96hoEAbti6p/K+X1L0k9U6MACX+Ic5/S1XIX5BQdOSm6hQ7dN/8Sl1JAJPVxiwBx2AiIpo6mKKtC4ak1hW5K4Cw+M94obTKWhs13zuW77qg2BM6oXiE+1BBrUG1DpYbKReFyMY5NfIIDChAXZisl9fZ7XiIg/awtZAERsmONwMKpDqZUK22BCcVRf52CLNUDTYz4s9EJBl2OXI/nR8iF73uySQGpHu+XnoVEUv4fqKmjK7A76KbDwO7uaqULVTLmJNQYY3nN6fB3xZVdJiD9voOuhtqzErUy/oKh5CRHuTImVSsRVL4zU03Sm7YcMiOKl7ie55Jls1aTvbx5gGOVX1bkOiPAjgUAGzCpBmpDCl9/rQ1PpK2QbhAAsiidpPCDgeqvy1Jy69irwG/CleajJP0+e8nGV2ASFoSwIscQfvwrv/qelNdoFZA4qco1XniWcC39F4gZQMj44KS16JRqMBXV8lh/b3cJfWZzx6R0ovG9gOU80sTJRx4UG1jsxcCxUDZEaRxUU7v4or3XRAfP0x6v6wFwdO1bFU/nEWHbUGpRdNSCu9/r/q6ETrdHCQnRTyfrJV7llQwpZvP6tLX7EtXcz7krfbphPDeLhiIu6MdJF3OZ1FsTFOw5I1X8AjV56JNDyTp+Lefx40b4mF2+AzovntO7DqADE1BbqTpfTfsZMZhmmU9jJYEwgwCsHz/+e/Rs2sU3GsFGrWqLY7hl4Z2usiVevRI2DHwD6N16CNWrH02+nA3noCBUBnAag6bWC/LXVIGzminRvrCO0A5jKjYOdBeHuZCCIPTyEAeeT53SeKkX5zjQrsIFziEfAysMnLidBCaqzSWUc/j0L+pZFN2AX47B+Q6Fn7AFK7+OJ2rQoZKGiFJ47yE+Re0fkr6bzZAz8dL6m9R+37u4sPYaX5nJo7YRWVIp27XyeOf0Uk+zB4h5qCvRpzU5HFKplycLG+Ml5kFBTAuKgcHb5bQCi8FrNiGsXxzfEfE4Mok6KRVNFNmy9ItHKAsuXtmMl5NO4Aue+XnjR6d4V+fNuKRekJwtTpILfdnGPUUF1Z0oxOtSvJqtYvXy6FRZ6Hbeb7FinsFxP6WDreiwfGqajrqxdNaF12BMjOvq3fe8+r5hAn9UvDzVO6Obyo3GQPSE5Wo37M0+qYKvZ8daclrBOBcoTsqvrTdbOwsUwD/lVEk1yjzsU8i0Xh0v9S6Az1IhV9YggBRO9niEC/ifsb6InBW5YayIp6Ya9CHBJ1Zb/PO99PkYFhDsAfsLAvwQ9PZgari07H3W0CRNQc+hJKsdDCRej4Sn3CviFwunKSeoF3tvhPLKBRbCMKsFmKAU1fYbqx8QWhm549QLyHF0dXZO41sFkfJft4ASCiEG6VIZ0m5WL2RhHWdRY+6dwtjh7vMShN8xBfhmpFKf7r+ii2G28IgJbH6GuT3WdU8u/NpT4f56T6hBEZaxRSH7Aqe/zvkxFL9ClTuW/4OGnEzjFMd3Lt4FE//HWyBw/UJYWXfsmJY7nkQ063dhrja3QiL4xFCvpJKoQgBJ9VychJUA1DrKAcQZn6n8CWfAx2wICRUUNLWUIjK2BStrVMg0DICg6s3Bhe3Xy2PkbTVI/3WDoaeYMCcBBHW/h13oAdO+qgd8nj7z9luXR5VADuB+JCWitu/VV233xpKSQbMn3X5DUsJxa7OzlZ5gWU2hMGfDm5OxUTm6qny89W5JBGjyaSM1Xma1iyUm/Ou6rl9X0Llo1I4NdrSnj+6wzeI2NOxhoZYOE6JyiyRmsBVmeCqpLKMitAErfOBgTyDygik5bYu/EShNmRd899UWoge3/ymqoB/RK+sK5DW4kraAvJNHWKqkn4Vd0LxQY4NoUlhh7wN3rj7DbOE0xFj0G4gdpYwYpFVJsKIaIZ+zKHoiJEr/RN2OWmbhuT5HjlMtYqOhPwKQF7rCbYsqpYqoxBQbqqsaYQIL2Oz+u30CLDrWb9W4xhgszBiloRS02MGC0ldcJndm44gIxWqxVFBvH+EB9rtMJz5+5E6dHq6fyBrKlmzDoG+vR5xI+DoVYSnA7xiC5VfG2/4T4emiXLz4OV7no0tQAwiQELmH3HUQ2q/htXmJ/ecZpOeOmiLJtgyRpPKTq+F1kFm4cpM8KNyTR/7cw3IFryjfrdpiDI0toBbTsON22DnbFh8AeJKl62DF154+OFn6Fo8N9q7LEkAJRRFY0/gTmGso5u527E8bOtIsBv/KVGpnl+Fq+GLTyDeC/Zr8+ecatxt/560IrJqhvWMm1LTd4uzhowDjOkIJxYFKckH0bgbikajcbWQ2R9drwmAAaWIoMQBxEopw9f8RrNUNHxU5geylhmDk+hWHQsma+G5FEAt1f29x+YzV/dT9pJHRNgP038Z+mZ+aIWsWwHtLKdEPJg1Jo+uAPB9yaokSH53KkvyoJsy/BUA/l2pZ2rXocfscwf++NEB9xddSL01ecopo36eoKR8lSQ6f4+qCfqKrcyTU5KGj+eTqMrrdTCzLeNdXNhyvhnwYUPZvmqsn8Lgx/yWtg+jKXzmE5q67VNwkALEL1N0gCU5P6eQm8SQy8rQZ83rk4+ZW3fq26ubjfhbP1Eg+vOGbQDNYnhlAYjuCK3tVwNwzBsB7oOcIxAhmHGvEnv4+8dEERAkqL52oX9yx0qwOgSmxWkbxIWpnj36xDez2fkOdPj525Z5zrinIptsy9VmI2AIGZmjLQIJlI2mt3rccT+SnfRTKDKF0PmXWrT/ethHBKhDCR2ZrkZwgZXclw1EKrGi+k0occA57s4mMc/w/wJG8HOTMVCYURuWGhqiJb/gadnpHYY2JU3Xvnwv7ik/imdWX0DEcZGcg9hKqeG1gQ63ky84QfH30sMJMEKp0o4lPHdoAHxNLCXyOS81U1l23JJfKI15GnhJYU9W37g3DszzhGng5VOygEeb7Gw6DDSSE30BXVOMGikACOMj9+bb/PXCQHDMYfzE+j0gNv+VCGUSkG8AAOW5fc3xmIK+YXQD3WudmU7y9mSeYchPzup78+wR6WD7sZvsCJ5OS76w2lMhuk+tvjS4ygwKBzuoaFws0ivEgBimfxIWnklUwzpvj+eDfHAJcehiKm/6LcOD5SNjCGnncZy1tAsH/gKR2Alrau/0Tfj9ZaYKFDZ+mc5wyrDLS+K5KGA2K8wBWvKv282OzUo9hVkHvdR7xYJDmE8eG8e5lJP+dxb133V3PcYK4UgTE13PUTfePIOATIeC3y+tnzJzhe/tjGidgSUereiPmuKlfChriubZ1TH06sJwkaOfdRLJI+sr9N/17OGzP/oskJl4UV9/5kG23pcJq9lKC/7/lfoWEGflxeOuEBwELfsjdrmuze3wr130vmleEhY0DqChBTcjzPdvbV63J6N+0/Uvg2Mo2IJVhikHIYSzcp844idEFBYqIw660yhxsfo8dkgfNp6ODTejx13Wr3MCiTbDDKlyIAPVSqx8swK5BKQ7WXHihku7nAYdtgy0RZ2RRR3fGAf0HA2cLCS+xwLKQttBQBt+PToV01+Pl7NINedP4p72h4vF+gdAiCmNrhB5IAj+6UACg5g83lgtFjoS3jrijOUZu0t2nftY0FEDuvd2rdZlANga9ZLJN2RTBB9wZkyBa6fcC9c1kAB+6F10988Pjqb/0nTTbFAiWuFb3HJFj7YseAPOunZY3qJ09MovXUyoV9oIs4L7Zn6H4wxMI9uxlU2HtbnQc9z6uJNi6r/yp2X+o4ccr+PtPNCdnM1UYnMnfediFTvCUvy1+JetbunHYm6MYDNv/+1r38PMfaKsAzaFWspVfseIclsdZzLLLgp2pNie9O4DnSzCFaW09jwuq9c/TVhCPBCxFFbJy239kCGEDhNY8puEKsmCjDeq9oaKRSGuZMa3CrIvMz397Sb3RgdGLtckBqQLh1cUqHKVf6O5zAvmHDwwL+Rr6YbUXBxlyVv8g6rEfPctUa7wgE8nojF1HaP/CmWKYd5yYt6K0Pd6IbfL1tbLXa/1YynmU7EgM6MlNNkZ7Un745PVUVt5yA407/TMAFjEua3Gs2L9FWR6AW4mzTfteCqMmH7dKlJG6oXv3CZG7OwkjbgNvrtCPbQ1DmsJQy5W1ArTjEQCM3GBY9zOtR01gqrMHgOE7bOXV5YIdDMZxRM4JePb9jip81oPeO9ilU90uUPNy83ipLFDYgsmlEDZt67x8nfGv6rV55U/pjMsVqp6azsKsu/Wd2JFAOK3rWeJCQNpbxW+cPFpgaXv0rhnP6b1dXh3Z5Wb0rDS16z27pDh3oRKaopH4u3O2vQ66FtK6EqxxzWHwAEQbb97opfiICdqm3RtoFMje3GESR6kHapoXo3T92hcreuyMrV2ejY6GAL/36Dzgb0XIfG2leWybW22CppHZHCSbza59lmg452GXi44SrHUf7Tw0IAufpvSQ5yjMR6uPk/u7UN8qNCqQGlfy6Sar8Ja3BScR8NfBDGI/k4M3z/7XNt9MGsuNrA+5CYQOD4UaWHemwDAHscaX6T6N59o/kGJW03SbQm0AZE+0oD6ZXJkNKe6Ikd18pCqPavpQ8hJtt4hNW8QCQlSxxa2dcx2Yb73hkSd2W669/pkOnwmpe2867qAHTlesuF23RpC+ET2G9ldweUQUD8yIUc83KPe2MSB0HqSLTOtG4TA7g7XwvupDyN9fAvU2jsgiKimYHH/Wuqa6GccKpVWMTgJ+70Lru6FhgGdjf7SgqRUkSSHRUZFR79C/0aEc4hJGRKz468qUscJqCclmI6fGsUbCMfmIBzn3HZQsiQogSdJN7RggvKkqhCW78NweJJNnHXnlPty1jKLZSUh+vsyI4SZr91PTZDTsFGIctVaA+LD//JISAIJOx3E8z7vix+9wV8zJQcqEU5Pnk/0PD9YTtBR6ImLIokAzy9FGELAqqwIvysUNF82BP6zOSufnJQWwH9DDEqIhx+fXd72ztna5k8ZW+TblpVe6izlYtSLVxJGiDhobZw3zjop9wkQCjLABgFDlMgAK5uTz/Q1G4+LUfI8JsmGNeJo1x2YgK+nFt0nL3PCHc3Qo63p+l2LkncR4NCafOe86amSCIUjx8ixBiW/1iCknb5HIw9YpxNZp3IhJfXRO9wydNSl+zfoZWsmwbVjpI6mVLNcAXN/9yiY4NoxIxIzfPfmsjSSbzOWLvOmvk52SSYBwwx2ENn2k9+a+2sFRrV2t2TyJFdhNp6xo9zp8ZD0RhHXDrHJmGnCULnti/J4sexlG1PuRDcUFJbdM9TvIjcUjytupTTkqARaeVydzpj4zo3MTLu3jmgG5HtKlUhxpYLTSNs4EdaOy07EkFIDB7/LDD3arghYejuERxwVPlWagoVnB8M/wciIfsbq+toe2vfmveS/Yr3cDNpq/SM+QT5VtsJNOy7A87kURgLXt7UKcNJJJ9vx6WWzBOU50lWW5LQAz4ajoWVHgvikKKKoYHKCkIaom1cN7kEtCs4juK211FHflO68ELhjXmvVnaoPNhWROj5cIftIGSkJI+FIBqDO/dAO3fr+rf5k4qR1/BaHR/vr71FwStjCW4wSplq0YeubsDYF4wWnl4brNZbb8+Dyk+3KhaX0lG+WydGz2fc1kP45F/9alB1VydS5WB9F2r9cgefkSWE+lCu8XSBjUuO+WCSd5ModLsrWtbVNtXAu2OnpvopsrMb3xBFayApN0KO9OVLhfSLjKojJK69BpN4r24PSPhfMGUZDLEG7w7LhvoX+f5M/EuF0T5LfJez9vM3PkZ5J4WAAAnWcrxkNIfiUMAOwuNzAC+aWsKQ41Ooq5Vnt2iNBLUNVCoUD6RghRgkLP5+GNHtBBIMZNWLvZWiJU+mLLc2rkf3G1ob45UxaJHbMWaSpMdDTSg1rZyrsqXXm4x0lVEYec2SWkuXstsQT6XfA99VEwqilbwFm+hU5sGWYtKoDicWA9WEpA1ebAhV8BtEDBJxvMz1XD2yXy6eRVlFCkumdE0XwKv4QRvHTzeAZTcovekYWg3+VKssHnVsE+MhyCREdWA3WFySvwEYprOpWOHTSwfy0S4WOm6nPX6nft8EUfXT9ubYy2PSt0d3TcAUHWBm0A2EO2SpZ1gUtLNb/HeCacgA+mfhJvZAGe79ExLeASZKVXd9zKELbvTwfh1un6rK6dBYB8SdSdIpuss8T+Gsj8u9alDKrRmSqa+HbbCAPZ4vMsWAjBuDlloDawWwCx5j/Mx0hIbngyi1/34sCjNcbdGoAABG/bAu/joW04HCdyEw9NExpeJDD7OFW+6fM7qmuypyufBB9vg92KRVVeIY5sw0K5pU1FzJLqOYns+iZUAAEbX5hiN2o/CSAO9NzoCJz7+s9wI9+XLMMa7VKouP0cGIHU+/INSqfUzatDumKfaP1VQdNNHuntr1d43z84fd1TDOoevkyTvmggGKPzE54QkfaC1Xx8DEivbl4of6VKKkk1x6q/10Ez2g6rhn3RumuOZqmAxUS25TmxyrMBHx6Y09bviY2crXqPplkTtJug1aExg2o9JHeqvuuNsFYhs4fprBhLnf3mTyf5FRDLBrsJowIIaoLYFrGn6Cs3NC9OiZQSxSzbyWMHYw4DHwhFEA0R+avrup4tRj3s2RmlWL7U1Uf7AtJKMUvV9xxbxdd2brGCcJmF0Rpa5d+mVFB178t4I3eVF9HQhtp5mRiEhB+MqNUznPEJAKeZ8GVQEgQghFbxg1GHIQ+R9AXCBOD1QIX5dEJBIzpz5lLnMY9dlkRMtlI4jqh3RE5yynTKn8JiSEMXBF/zV1C/Rwzc90ZhddJJu6sCKSJ2sDp/32VzTe9ngnwu0sbHN5lWY8hFC43ZEtFRlOCx8QW0iKvJu3giuEZwHLUc5qxZQxKulUE1ARPM+QsIN0/yfUQaFPtWYDYj8zHRTl/bEYmgIY5Wp3B5FneOncac6zyydosZbkbWh0thY7oAsGVZEpK3a++ZgDmeP/bKmVfPaOun8tN8gRS+mWtPBHpXT9f8dZpWb1lOcPyeGbCX8uG8IvwDLsvOJRnrYHfA85w3O+Jr0fIhVOLHE/u6KnGzMhAFOa5RMIionkCtKYudWZJuecgpQo9EyIs6wmoMrVE3UE6oc7bgfLM2J0IycCZL6MRwug17qjBK9EewsekN1ZJoTrc70oc7u7me3ZmhdeI0IO0kpz4xto+N5V/wUe7ch4n2zIRbnHzmpmjWdgLc/5Bf5AWJYVOldKj+C/ltuKYxzbrRJTAc3A8U/hV90wqdkg8fTOgeoFqKBl5TyismF3FtS7+ad+lliQB8gsN2f1ONU0Cr07edIfh+CdNbmFqy3ISJl90SYYCTCL1ofm8XQNSiKBFoej60IGx+Wd3tZZtvJMShphxPwU0Eg/czdst3CI6aC7bL+lbvlr3UJLfJUCeDz/WNh+IWlxLdkeOqxO1heE3s1T3FojmPbl0fBld+VCJ3t/tlvj6OEJUtxJ8S8NzP95ONv5g9RmtwwuobstqGlr9Rmv7OiOH0e8kR39LR+/Q4mLMDKAPBh6tqpGyhMblgof3x7Ubby/AkjI7c4tUoSfPre3FsNP4dgdYe4X5Cmg72qcrUkbn1xdctxjQHCn+kFD7rxxTfuyQrsoX1zKzXP4cVtKaztfX8kfhLGQ97OwcCLvF7BRQ2NatB/U63erJbyV/GG6CKco2yKOZRZ6JzVrhv61d3a8sqgDhD3pl9rC4H/EfQCXZ3/G4E1EkQtHrYwFiTSKKU6cJdGeae2ZHep6ws/wHetCh5lcCDV+v6ji1TD6dpEcxY7wM1V8kMTnSeTIbjy+UzEnO8gNV/OQB0mL0UZKRchjSuhZiB/F4pBEq6RomS9fvDDePfv6oTfxx+zSQhTsUyhgCyq0Ot8J8LCeBc2Pg372nVs+6AvqhSguxZFOWwjXiQV7hy0+60NzQDNDASCrXR9usHQpAFO9Izh4TTXsTFgzf5jIM7mLokraEDw/Lu2D4lT5tEsUaXp6iZud4S1PtKX3J+Q0g1G1GkiTlhF+GA5ZjhD8MAV/nfEcMQwheWFUfZGUikieEJ8jEljlZY2m1JR2BbrS1y3QuvjbELKqvZHAYOLFXhgI7IGQ8/aCLHtjffQpj0xBF1iYcyCDV5x3vrPHjHCoxyD+tI1wM7lXJqOdPyzg9yf8C8zk4hnk58b5nPZiSRIJVO1EEYSniw8a6GxMfv90STmW1EFYWJSCyiVyrqFMc4rh3eJsQzZwZknfbDOaRT0n7zCsXLUY7HUIwSWR/Fa90i47pSXv1v2ApMiCe/2MwB9DBNpEzKdGwB4fx6GviteMRkKuZCACXBPXF0xeskm+W5LI/gGM3q1OqYgqWIH4/uj5vd39qfzjT77UdCCfwddUh1RZDND+Rp01ubydQRc3rUHPeU4Rm4q/uPvFp564Hef8SAQhiCqLmkI61orrUgdnYKgbojnzKmd8ocR1ODBJGDug7I3kgP+Hli1QRbgklcgWy0d5izPqIFNWr2eMyGgLclApxFmuHVOnX8Ogl5g9NbkEYpAACZ1NPqx5YU6QHp3RR4eObvDnde1SJGi60uCjfGMhl2ixH7Tap1jrSmf8err3uNXfwOBVER/YEl5lofw97PztarPKCVZAuDbVDh/zuX1knFjw5TfSiyhbtjBm7Lwv7S/Pc9P5QHyMtwPf/MNnfPiHxE49MJZZncCMRrLfrdHBjRt5Dhu8BAvFOnG2XWIL9p8npkCOycSG1Q+lQ5V0V6qr4byNS+itFW+Lg36yYCsK1AHv7NACyX70bSz5yJfop/QkNciQiwP0u4CqQcloLIfd9xusTYXNtvSftCsTKb9/ssWahP42XG5bqkfD2k7PmRRTSI/rcjaCvFt/V5I+LLOEqcMzZ9ChP+Mt9L3r7r0JskeHE104Y5Gkt/p9a4t8JV6DwDvRDNgci22vGBc134h4wSVLR5Y8p1ke5vriMHiz9QWbZetzuKE6QeoiaTGs0P1QJwJUrXYh6ZUD9j5LqQlI33N4DcfELKUN/J8iqyL96MrYdtDCazdzuPMxjDXasp0n42lKDvoGxzoGHpXuNZg/KAXn/hPRZIRvSVvOvxgfUowa1jsa4e383BzYo5C9PnNLajPUTQLGHaHgk8azKgdnADkxUUWZZY1Rum2ONOtm5Wd9UXzMqJMobn0E1egPJbteWd92UdMeG+TUDPJeKPbLMOD94q4WETZGL84gUdmARwSl+FVHm+VAdIVkymDJ3cdokvlVohNA7oXpCl6CgM/mMGnP1OgJ32hEy30/qPwJqjgT2gcOF+y3XSPL1LuvNEp/4aUGp+d4UYlwswcnwHWT5F3d+o/y6z6OfcFhIELyb7d/ib9k7R7U61YVu+58DwXbPR/kz5lMVSqW//1PJk83vXm/C15+Vb9cX41oS+OWQsSOcfgfvUN6lG3vBD8aaFxvQzxark2g4zgl7mRB9Sh6IXdwS0u7mly4B49yDPzN+dPJEE+luDD+nF0HYwPMGr/yqnVnme552dWMukJYLaFIFFwU4rvpLgQVECPNrnF4G+VPryrAYv45ICunq1KSt0aMIgiMozQtt+DUJjlF0Rxxr6Q127ni9Xn4tLRgMG5H4Hf3RoZzR8ZkkQFLYWx1avyt4d+8YbV53K2n2qH6LPGfXrvGp0+uT8kf5KmO7WZKTDZO2Lsi99+OKVdq/3trYnageEeH+rqrLHCFkO9AMRZ6t7n8CJn8X8pxhl+T4DrKSKaLPM3hH/mxxLrPZtQBly7K7CiuN8TfLvgtYwWsHnTwmlzS3svOAqpeC8BumLnsnMBVcOdF8I5CNoUPDOOIErpr+CT+RV/LU25G2Y7trHpxZm/lV6XfgY6r4sqQB3Pz5H/nGyxxLybDrKZnd7L/wLyo2DKm9UDVuw7+dKBh5vpCSvq6jTXjtBkcsjHUadjnZABsxLaaVLw+16QHUdhT8ssCmTXbK+TAqoilTb1K2+NKnVg/+mMR6BTAe9CnDZSOBJ0Wr872r/njXbLPD9Z3i61jUtYRU/sORDSczQBe+cIJewo3B301RZdCDbhIPYJrSTPhBQuYCxzNePHr2jfRr1Ex1dFsd8boWERzqmfrNa9L1ZahIfq3Zb/jcYCXnMXjga5wXbO1c+yKJpx3t5BwJpA9+mZ0DWyQNlJQDLXpaMAVL4KXEzOej+dAVfGIKW6w4WCaTkxQPSDpIwbUbe/6gBYmVTEH/0V+qVdDpkHwbudnhurMn9OSc7hmav2mEOMiSMy8WASrQdkbrXo4KMvJW7q5N/FapBzfN76JUDIIgwU55qJ0Tf4lvozabdsdflfLF7NO4qoliUjyAh1TCb5Zt1faz6ynxzme+vY6Y6v6rZ9PS2cYxhGCOtRHQLvmzHYKO81UZe7q9qahFMDha+Mjtr7nlI6+jftLXq8fTTHj1gWE9+Es7yUDzcFz8/M5UzdVWisBD6Iwl4FU9U4/5PkPwcaE+IB+kGvZKDYoNnHqJ8B+rTgHE4AAAAAAA';
const RENDER = {};
let LAST_SIG = new Set();
function render(mode = 'full') {
  CHARTS.length = 0;
  $('#tabs').innerHTML = TABS.map(t => `<button role="tab" type="button" aria-selected="${t.id === S.tab}" data-tab="${t.id}">${t.t}</button>`).join('');
  $('#fieldSeg').innerHTML = [{ v: 'all', t: 'Все' }].concat(FIELDS.map(k => ({ v: k, t: FS(k), dot: FC(k) }))).map(o =>
    `<button type="button" data-f="${o.v}" aria-pressed="${o.v === S.field}">${o.dot ? `<span class="dot" style="background:${o.dot}"></span>` : ''}${o.t}</button>`).join('');
  const r = RENDER[S.tab];
  const main = $('#main');
  main.innerHTML = S.field === 'all' ? r.all() : r.field(S.field);
  if (S.field !== 'all') { const kbv = S.tab === 'mk' && S.field === 'X'; const lg = kbv ? `<span class="lg sec-logo"><img src="${(DATA.logos && DATA.logos.KBV) || KBV_LOGO}" alt="КМГ Кашаган Б.В." loading="lazy"></span>` : logoImg(S.field, 'sec-logo'), h = main.querySelector('.sec-head'); if (lg && h) h.insertAdjacentHTML('afterbegin', lg); }
  const prevSig = LAST_SIG; LAST_SIG = new Set();
  CHARTS.forEach(c => { LAST_SIG.add(c.sig); if (!REDUCED && (mode === 'full' || !prevSig.has(c.sig))) { const el = document.getElementById(c.id); if (el) el.dataset.anim = '1'; } });
  main.classList.toggle('fx-on', mode === 'full' && !REDUCED);
  drawAll();
  enhance(main);
  enSldBind(main);
  tfBind(main);
  buildSubnav(main);
  if (mode === 'full') entrance(main);
  placeInk();
  syncMap();
  writeHash();
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab]');
  if (t) { S.tab = t.dataset.tab; render(); t.scrollIntoView && 0; return; }
  const f = e.target.closest('[data-f]');
  if (f) { S.field = f.dataset.f; render(); return; }
  const tg = e.target.closest('[data-tabgo]');
  if (tg) { S.tab = tg.dataset.tabgo; render(); window.scrollTo({ top: $('nav.disc').offsetTop, behavior: 'smooth' }); return; }
  const g = e.target.closest('[data-goto]');
  if (g) { S.field = g.dataset.goto; render(); window.scrollTo({ top: $('nav.disc').offsetTop, behavior: 'smooth' }); return; }
  const b = e.target.closest('[data-seg] button');
  if (b) { S.sub[b.parentElement.dataset.seg] = b.dataset.v; const y = window.scrollY; render('soft'); window.scrollTo(0, y); }
});
window.addEventListener('hashchange', () => { if (!DATA) return; readHash(); render(); });
$('#themeBtn').addEventListener('click', e => {
  const flip = () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('kmg-theme', root.dataset.theme); } catch (err) { }
    drawAll(); mapTheme(); HERO.recolor && HERO.recolor();
  };
  if (!document.startViewTransition || REDUCED) { flip(); return; }
  const r = e.currentTarget.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(flip).ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] },
    { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => { });
});
try { const t = localStorage.getItem('kmg-theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) { }

/* ============================================================
   ОБЩИЕ ДАННЫЕ (паспорт месторождений по справке)
   ============================================================ */
const OV = () => DATA.overview || { fields: {} };
const ovF = k => OV().fields[k];
const ovNow = () => { const m = /(\d{2})\.(\d{2})\.(\d{4})/.exec(OV().asof || ''); return m ? +m[3] + (+m[2] - 1) / 12 : 2026.75; };
const ovNum = (v, u) => Array.isArray(v) ? `${fmt(v[0])}–${fmt(v[1])}` : (typeof v === 'number' ? fmtF(v, (String(v).split('.')[1] || '').length) : esc(v));
const ovVal = (v, u) => `<b>${ovNum(v)}</b>${u ? ` <small>${esc(u)}</small>` : ''}`;
const ovLeft = k => { const c = ovF(k).contract; return Math.max(0, c.to - ovNow()); };
const ovYears = n => { const a = Math.floor(n), m = a % 100, l = a % 10; return `${a} ${m >= 11 && m <= 14 ? 'лет' : l === 1 ? 'год' : l >= 2 && l <= 4 ? 'года' : 'лет'}`; };

function ovTimeline(keys) {
  const A = 1990, B = 2045, now = ovNow(), X = y => ((y - A) / (B - A) * 100).toFixed(2);
  const ticks = []; for (let y = A; y <= B; y += 5) ticks.push(`<span${y % 10 ? ' class="odd"' : ''} style="left:${X(y)}%">${y}</span>`);
  const rows = keys.map((k, i) => {
    const c = ovF(k).contract, done = clamp((now - c.from) / (c.to - c.from), 0, 1);
    return `<div class="ov-tl-row" style="--i:${i};--c:${FC(k)}"><span class="ov-tl-n">${dotHTML(k)}<b>${esc(FS(k))}</b><small>${esc(c.type)}</small></span>
      <div class="ov-tl-track"><div class="ov-tl-bar" style="left:${X(c.from)}%;width:${(X(c.to) - X(c.from)).toFixed(2)}%"><i style="width:${(done * 100).toFixed(1)}%"></i></div>
      <span class="ov-tl-y a" style="left:${X(c.from)}%">${c.from}</span><span class="ov-tl-y b" style="left:${X(c.to)}%">${c.to}</span></div>
      <span class="ov-tl-r">осталось <b>${ovYears(ovLeft(k))}</b><small>${pct(done, 0)} срока</small></span></div>`;
  }).join('');
  return `<div class="ov-tl"><div class="ov-tl-ax">${ticks.join('')}</div>${rows}<div class="ov-tl-nw"><div class="ov-tl-now" style="left:${X(now)}%"><span>${esc(OV().asof)}</span></div></div></div>`;
}

function ovBlock(title, body) { return `<div class="ov-b"><h4>${title}</h4>${body}</div>`; }
function ovList(rows) {
  return `<dl class="ov-dl">${rows.map(r => `<dt${r.sub ? ' class="sub"' : ''}>${esc(r.l)}${r.n ? `<i>${esc(r.n)}</i>` : ''}</dt><dd>${r.v === '' || r.v == null ? '' : r.u !== undefined ? ovVal(r.v, r.u) : esc(r.v)}</dd>`).join('')}</dl>`;
}
function ovRes(res) {
  const rows = res.rows.map(r => ({ l: r.l, v: `${ovNum(r.geo)} / ${r.rec == null ? '—' : `<b>${ovNum(r.rec)}</b>`}`, u: r.u }));
  return `<p class="ov-cap">${esc(res.head)}</p><dl class="ov-dl">${rows.map(r => `<dt>${esc(r.l)}</dt><dd>${r.v} <small>${esc(r.u)}</small></dd>`).join('')}${res.extra ? `<dt><b>${esc(res.extra.l)}</b></dt><dd>${ovVal(res.extra.v, res.extra.u)}</dd>` : ''}</dl>`;
}
function ovCard(k, full) {
  const f = ovF(k), c = f.contract;
  return `<article class="ov-card" style="--c:${FC(k)}">
    <header>${full ? '' : logoImg(k, 'ov-logo') || `<span class="ov-mk${FS(k).length > 4 ? ' sm' : ''}">${esc(FS(k))}</span>`}<div><h3>${esc(FS(k))}</h3><span class="ov-fn">${esc(FN(k))}</span></div></header>
    <div class="ov-ct"><span>${esc(c.type)}</span><b>${c.from} – ${c.to} гг.</b><small>осталось ${ovYears(ovLeft(k))}</small></div>
    ${f.gen ? ovBlock('Общие сведения', ovGenHTML(f)) : ''}
    ${ovBlock(`Накопленная добыча${f.cumAsof ? ` <small>на ${esc(f.cumAsof)}</small>` : ''}`, ovList(f.cum))}
    ${ovBlock('Запасы', ovRes(f.res))}
    ${ovBlock('Текущая добыча', ovList(f.cur))}
    ${ovBlock(`Производственные объекты${f.fac.n ? ` <small>(${esc(f.fac.n)})</small>` : ''}`, ovList(f.fac.rows))}
    ${ovBlock('Экспортные маршруты', ovList(f.exp))}
    <div class="ov-fin"><p class="ov-cap">${esc(f.fin.period[0].toUpperCase() + f.fin.period.slice(1))}</p>${ovList(f.fin.rows)}</div>
    ${full ? '' : `<button type="button" class="ov-go" data-goto="${k}">Подробнее о ${esc(FS(k))} →</button>`}
  </article>`;
}
const ovGenHTML = f => `<div class="ov-gen"><div><span>Открыто</span><b>${f.gen.disc}</b></div><div><span>Добыча с</span><b>${f.gen.start}</b></div></div><p class="ov-gen-t"><span>Стадия:</span> ${esc(f.gen.stage)}</p><p class="ov-gen-t"><span>Реализация:</span> ${esc(f.gen.sales)}</p>`;
const ovGen = f => [{ l: 'Год открытия', v: String(f.gen.disc) }, { l: 'Начало добычи', v: String(f.gen.start) }, { l: 'Стадия разработки', v: f.gen.stage }, { l: 'Реализация', v: f.gen.sales }];
const OV_EFF = [['staff', 'Общая численность', 'чел.', 0], ['udProd', 'Удельная добыча', 'тыс. т/чел.', 1], ['udOpex', 'Удельные эксплуатационные затраты', '$/б.н.э.', 2], ['udTax', 'Удельные налоги', 'млн $/чел.', 2], ['tax', 'Налоги / выручка', '%', 0], ['rev', 'Выручка', 'млрд $', 2]];
const ovEffList = e => [{ l: 'Социальные проекты', v: e.social }].concat(OV_EFF.map(([key, l, u, d]) => ({ l: key === 'rev' || key === 'tax' ? `${l} (${key === 'rev' ? e.revL : e.taxL})` : l, v: e[key] == null ? '' : `${key === 'rev' && e[key] < 1 ? fmt(e[key] * 1000, 0) + ' млн $' : fmtF(e[key], d) + (u === '%' ? '%' : ' ' + u)}` })));
function ovEffPanels(K) {
  const KE = K.filter(k => ovF(k).eff); if (!KE.length) return '';
  const one = ([key, l, u, d]) => panel(l, u, hbars(KE.map(k => { const e = ovF(k).eff, v = e[key]; return { label: `${dotHTML(k)} ${esc(FS(k))}`, extra: key === 'rev' ? esc(e.revL) : key === 'tax' ? esc(e.taxL) : '', bars: [{ v, color: FC(k), text: v == null ? 'нет данных' : (u === '%' ? fmtF(v, d) + '%' : `${fmtF(v, d)} ${u}`) }] }; })));
  return `<h3 class="sub-h">Показатели эффективности</h3><div class="grid2">${OV_EFF.map(one).join('')}</div><p class="note">По паспортам проектов на ${esc(OV().asof)}. Выручка и доля налогов у ТШО — за 2026 г., у остальных — факт 2025 г. Социальные проекты: ${KE.map(k => `${FS(k)} — ${ovF(k).eff.social}`).join('; ')}.</p>`;
}
const ovKeys = () => FIELDS.filter(k => ovF(k));
const ovBars = (keys, key, unit, d) => hbars(keys.map(k => { const m = ovF(k).m, v = m[key]; return { label: `${dotHTML(k)} ${esc(FS(k))}`, bars: [{ v, color: FC(k), text: v == null ? 'нет данных' : `${key === 'oilDay' && m.oilDayText ? m.oilDayText : fmt(v, d)} ${unit}` }] }; }));
const depSrc = k => { const d = ovF(k).depl; if (d) return { cum: d.cum, rec: d.rec, date: d.asof, cat: d.cat, src: 'ov' };
  const g = DATA.geo[k], t = g && g.totals && g.totals[0]; return t && t.cumOil != null && t.recOil ? { cum: t.cumOil, rec: t.recOil, date: t.cumDate || g.cumDate, cat: t.cat, src: 'geo' } : null; };
const geoDepl = k => !!depSrc(k);
const deplNote = k => { const d = depSrc(k); return `накопленная добыча${d.date ? ` на ${d.date}` : ''} / начальные извлекаемые запасы нефти (${esc(d.cat || '')})${d.src === 'geo' ? ' — по данным раздела «Геология»' : ''}`; };
const ovRings = keys => rings(keys.map(k => { const d = depSrc(k);
  if (d) { const r = d.cum / d.rec; return { r, color: FC(k), text: pct(r, 0), label: `${dotHTML(k)}${esc(FS(k))}`, sub: `${fmt(d.cum, 1)} из ${fmt(d.rec, 0)} млн т${d.date ? ` на ${d.date}` : ''}` }; }
  const m = ovF(k).m, r = m.cumOil / (m.cumOil + m.remOil); return { r, color: FC(k), text: pct(r, 0), label: `${dotHTML(k)}${esc(FS(k))}`, sub: `${fmt(m.cumOil, 1)} из ${fmt(m.cumOil + m.remOil, 0)} млн т` }; }));
const ovNote = 'Нефть: у КПО — жидкие углеводороды (добыча) и конденсат (запасы); у НКОК остаточные извлекаемые — по категории С1; у Дунги — остаточные извлекаемые 20 млн т.';

/* ============================================================
   ПЛАН ДОБЫЧИ: факт 2025 → план 2026 → план 2027 (по месяцам) и БП 2027–2031
   100% проекта и доля КМГ. 2025–2026 — из раздела «Добыча», 2027–2031 — из письма и БП.
   ============================================================ */
const PLN = () => DATA.plan || null;
const plCats = () => ['2025', '2026'].concat(PLN().years);
const plRateL = k => (PLN().rateLbl || {})[k] || pct(PLN().rate[k], 0);
function plOil(k, y, kmg) {                                  // тыс. т
  const P = PLN(), r = kmg ? P.rate[k] : 1, p = DATA.prod[k];
  if (y === '2025') { const v = sum(p.mon.oil.fact.slice(0, 12).map(x => x || 0)); return v ? v * r : null; }
  if (y === '2026') return sum(p.mon.oil.plan.slice(12).map(x => x || 0)) * r;
  if (y === '2026f') return plFc26(k, 'oil') * r;
  const v = (kmg ? P.oilKmg : P.oil)[k][y]; return v == null ? null : v;
}
const plFact26 = (k, kmg) => sum(DATA.prod[k].mon.oil.fact.slice(12).map(x => x || 0)) * (kmg ? PLN().rate[k] : 1);
const plN26 = () => MONTHS26.filter(m => m <= LAST_COMMON()).length;
/* прогноз 2026: факт по месяцам, где он есть, + план оставшихся месяцев */
const plFcOv = k => { const P = PLN(); return P && P.fc26 && P.fc26[k] != null ? P.fc26[k] : null; };   // принятый прогноз 2026, тыс. т
function plFc26(k, key) { if (key === 'oil' && plFcOv(k) != null) return plFcOv(k); const m = DATA.prod[k].mon[key]; if (!m) return null; return sum(m.plan.slice(12).map((pl, i) => m.fact[12 + i] != null ? m.fact[12 + i] : (pl || 0))); }
const plFcNote = (only) => (`прогноз 2026 = факт янв–${MN[plN26() - 1]} + план ${plN26() < 12 ? MN.slice(plN26()).join(', ') : ''}`.trim() + FIELDS.filter(k => (!only || k === only) && plFcOv(k) != null).map(k => `; ${FS(k)} — принятый прогноз ${fmtF(plFcOv(k) / 1000, 1)} млн т`).join(''));
const plLbl = y => y === '2025' ? '2025 · факт' : y === '2026' ? '2026 · план' : y === '2026f' ? '2026 · прогноз' : y === '2027' ? '2027 · план (сумма месяцев)' : `${y} · бизнес-план`;
function plChart(keys, kmg) {
  const cats = plCats();
  return chartBox({
    title: kmg ? 'Добыча нефти, доля КМГ' : 'Добыча нефти, 100%', cats, height: 290,
    series: keys.map(k => ({ name: keys.length > 1 ? FS(k) : (kmg ? `Доля КМГ (${plRateL(k)})` : '100% проекта'), color: keys.length > 1 ? FC(k) : (kmg ? 'var(--c7)' : FC(k)), values: cats.map(y => { const v = plOil(k, y, kmg); return v == null ? null : v / 1000; }), unit: 'млн т', stack: 's' })),
    lFmt: v => fmtF(v, Math.abs(v) < 1 ? 2 : 1), yFmt: v => fmt(v), xFmt: y => y === '2025' ? '2025 ф' : y === '2026' ? '2026 п' : y, tipTitle: plLbl,
    tipExtra: i => { const y = cats[i]; return (keys.length > 1 ? tipRow('Итого', fmtF(sum(keys.map(k => plOil(k, y, kmg) || 0)) / 1000, 2) + ' млн т') : '') + (y === '2026' ? tipRow(`Факт янв–${MN[plN26() - 1]}`, fmtF(sum(keys.map(k => plFact26(k, kmg))) / 1000, 2) + ' млн т') : ''); }
  });
}
function plTable(keys) {
  const cats = plCats(), n = plN26();
  const cols = [{ t: 'Месторождение' }, { t: '2025 факт', v: true }, { t: '2026 план', v: true }, { t: `2026 факт янв–${MN[n - 1]}`, v: true }, { t: '2026 прогноз', v: true }].concat(PLN().years.map(y => ({ t: y === '2027' ? '2027 план' : `${y} БП`, v: true }))).concat([{ t: 'Итого 2027–2031', v: true }]);
  const rowOf = (k, kmg) => ({ cells: [`<button class="lnk" data-goto="${k}">${dotHTML(k)} ${esc(FS(k))}</button>${kmg ? ` <span class="txt" style="display:inline">(${esc(plRateL(k))})</span>` : ''}`, fmt(plOil(k, '2025', kmg), 0), fmt(plOil(k, '2026', kmg), 0), fmt(plFact26(k, kmg), 0), fmt(plOil(k, '2026f', kmg), 0)].concat(PLN().years.map(y => fmt(plOil(k, y, kmg), 0))).concat([`<b>${fmt(sum(PLN().years.map(y => plOil(k, y, kmg) || 0)), 0)}</b>`]) });
  const tot = kmg => ({ cls: 'tot', cells: ['Итого'].concat(['2025', '2026'].map(y => fmt(sum(keys.map(k => plOil(k, y, kmg) || 0)), 0))).concat([fmt(sum(keys.map(k => plFact26(k, kmg))), 0), fmt(sum(keys.map(k => plOil(k, '2026f', kmg) || 0)), 0)]).concat(PLN().years.map(y => fmt(sum(keys.map(k => plOil(k, y, kmg) || 0)), 0))).concat([fmt(sum(keys.flatMap(k => PLN().years.map(y => plOil(k, y, kmg) || 0))), 0)]) });
  const rows = [{ group: '100% проектов' }].concat(keys.map(k => rowOf(k, false))).concat(keys.length > 1 ? [tot(false)] : [])
    .concat([{ group: 'На долю КМГ' }]).concat(keys.map(k => rowOf(k, true))).concat(keys.length > 1 ? [tot(true)] : []);
  return table(cols, rows);
}
const plNote = () => `2025 — факт; 2026 — годовой план и прогноз (${plFcNote()}); 2027 — план из письма по КНП: по месяцам и итогом за год (сумма месяцев); 2028–2031 — бизнес-план. Доля КМГ в 2025–2026 — расчётно по долям участия (ТШО 20%, Кашаган 16,88%, КПО 10%, Дунга 60%); в 2027–2031 — как в источнике (по Кашагану в источнике эффективно ~16,55%).`;
/* главный экран: текущая добыча и план до 2031 — отдельно 100% и доля КМГ */
/* единый график: 2025–2026 по годам → 2027 по месяцам → 2028–2031 по годам (у месяцев своя шкала) */
function planTimeline(keys, kmg) {
  const P = PLN(), YA = ['2025', '2026', '2026f'], YB = P.years.slice(), key = 'oil' + (kmg ? 'Kmg' : '');
  const W = 1180, H = 372, L = 44, R = 12, T = 34, Bt = 70, ih = H - T - Bt;
  const ua = 1.3, gp = 0.9, units = (YA.length + YB.length) * ua + 12 + gp * 2, U = (W - L - R) / units;
  const slots = []; let x = L;
  const ann = y => ({ kind: 'y', y, w: U * ua, vals: keys.map(k => (plOil(k, y, kmg) || 0) / 1000) });
  YA.forEach(y => { slots.push({ ...ann(y), x }); x += U * ua; });
  const xm0 = x + U * gp * 0.5; x += U * gp;
  MN.forEach((m, i) => { slots.push({ kind: 'm', i, x, w: U, vals: keys.map(k => P.mon[k][key][i] || 0) }); x += U; });
  const xm1 = x + U * gp * 0.5; x += U * gp;
  YB.forEach(y => { slots.push({ ...ann(y), x }); x += U * ua; });
  const tot = s => sum(s.vals);
  const nA = nice(0, Math.max(...slots.filter(s => s.kind === 'y').map(tot)) * 1.12, 4), nM = nice(0, Math.max(...slots.filter(s => s.kind === 'm').map(tot)) * 1.12, 4);
  const yA = v => T + ih - v / nA.hi * ih, yM = v => T + ih - v / nM.hi * ih;
  let g = `<rect x="${xm0}" y="${T - 22}" width="${xm1 - xm0}" height="${ih + 22}" rx="8" class="plt-band"/>`;
  nA.t.forEach(v => { g += `<line class="gl" x1="${L}" x2="${xm0}" y1="${yA(v)}" y2="${yA(v)}"/><line class="gl" x1="${xm1}" x2="${W - R}" y1="${yA(v)}" y2="${yA(v)}"/><text x="${L - 6}" y="${yA(v) + 4}" text-anchor="end">${fmt(v)}</text>`; });
  nM.t.forEach(v => { g += `<line class="gl" x1="${xm0 + 34}" x2="${xm1 - 4}" y1="${yM(v)}" y2="${yM(v)}" style="opacity:.6"/><text x="${xm0 + 30}" y="${yM(v) + 4}" text-anchor="end">${fmt(v)}</text>`; });
  g += `<text x="${L - 6}" y="${T - 14}" text-anchor="end" class="plt-u">млн т</text><text x="${xm0 + 30}" y="${T - 14}" text-anchor="end" class="plt-u">тыс. т</text>`;
  slots.forEach((s, si) => {
    const bw = s.kind === 'y' ? s.w * 0.62 : s.w * 0.7, bx = s.x + (s.w - bw) / 2, Y = s.kind === 'y' ? yA : yM;
    if (s.kind === 'm') { s.x += 0; }
    let acc = 0, bars = '';
    s.vals.forEach((v, j) => { if (!v) return; const y1 = Y(acc + v), h = Y(acc) - y1; acc += v;
      bars += `<rect x="${bx}" y="${y1}" width="${bw}" height="${Math.max(0.5, h)}" rx="${keys.length === 1 || j === keys.length - 1 ? 2 : 0}" style="fill:${keys.length > 1 ? FC(keys[j]) : kmg ? 'var(--c7)' : FC(keys[j])}${s.y === '2026' ? ';opacity:.82' : s.y === '2026f' ? ';opacity:.55' : s.y === '2027' ? ';opacity:.9' : ''}"/>`; });
    const t = tot(s), lt = s.kind === 'y' ? fmtF(t, t < 1 ? 2 : 1) : fmt(t, t < 10 ? 1 : 0);
    const lab = s.kind === 'y' ? `<tspan x="${s.x + s.w / 2}">${s.y.slice(0, 4)}</tspan><tspan x="${s.x + s.w / 2}" dy="13" class="plt-k">${{ '2025': 'факт', '2026': 'план', '2026f': 'прогноз', '2027': 'итог плана' }[s.y] || 'БП'}</tspan>` : MN[s.i];
    const head = s.kind === 'y' ? plLbl(s.y) : `${MNF[s.i]} 2027 · план`, u = s.kind === 'y' ? 'млн т' : 'тыс. т';
    const tip = `<b>${esc(head)}${kmg ? ' · доля КМГ' : ''}</b>` + (keys.length > 1 ? keys.map((k, j) => tipRow(`<i class="sw" style="background:${FC(k)}"></i>${esc(FS(k))}`, (s.kind === 'y' ? fmtF(s.vals[j], 2) : fmt(s.vals[j], 0)) + ' ' + u)).join('') : '') + tipRow('Итого', (s.kind === 'y' ? fmtF(t, 2) : fmt(t, 0)) + ' ' + u) + (s.y === '2026' || s.y === '2026f' ? tipRow(`Факт янв–${MN[plN26() - 1]}`, fmtF(sum(keys.map(k => plFact26(k, kmg))) / 1000, 2) + ' млн т') : '') + (s.y === '2026f' ? tipRow('К плану 2026', pct(sum(keys.map(k => plOil(k, '2026f', kmg) || 0)) / sum(keys.map(k => plOil(k, '2026', kmg) || 0)), 1)) : '');
    g += `<g class="plt-s" data-tip="${esc(tip)}" style="--d:${si * 35}ms"><rect class="plt-hit" x="${s.x}" y="${T - 22}" width="${s.w}" height="${ih + 22 + 20}"/>${bars}<text class="dl dl-tot plt-t" x="${s.x + s.w / 2}" y="${Y(t) - 5}" text-anchor="middle">${lt}</text><text x="${s.x + s.w / 2}" y="${T + ih + 16}" text-anchor="middle"${s.kind === 'y' ? ' class="plt-yl"' : ''}>${lab}</text></g>`;
  });
  g += `<line class="base" x1="${L}" x2="${W - R}" y1="${T + ih}" y2="${T + ih}"/>`;
  const cap = (a, b, t) => `<text class="plt-cap" x="${(a + b) / 2}" y="${H - 10}" text-anchor="middle">${t}</text><line class="plt-br" x1="${a + 4}" x2="${b - 4}" y1="${H - 26}" y2="${H - 26}"/>`;
  g += cap(L, xm0, 'Факт · план · прогноз 2026') + cap(xm0, xm1, '2027 · план по месяцам, тыс. т') + cap(xm1, W - R, 'План 2027 и бизнес-план, млн т');
  const leg = keys.length > 1 ? `<div class="legend">${keys.map(k => `<span><span class="dot" style="background:${FC(k)}"></span>${esc(FS(k))}</span>`).join('')}</div>` : '';
  return `${leg}<div class="plt"><svg viewBox="0 0 ${W} ${H}" class="plt-svg" role="img" aria-label="План добычи нефти до 2031 года">${g}</svg><div class="tip"></div></div>`;
}
function planMainPanel(keys) {
  const kmg = sub('plMode', '100') === 'kmg';
  const sw = seg('plMode', [{ v: '100', t: '100% проектов' }, { v: 'kmg', t: 'Доля КМГ' }], kmg ? 'kmg' : '100');
  return panel(`Добыча нефти: текущая и план до 2031 года · ${kmg ? 'доля КМГ' : '100% проектов'}`, '', planTimeline(keys, kmg), plNote(), sw);
}
function planMain(keys) {
  if (!PLN()) return '';
  return `<h3 class="sub-h" data-nav="План добычи до 2031">Добыча нефти: текущая и план до 2031 года</h3>${planMainPanel(keys)}<details class="pl-det"><summary>Таблица: факт, план, прогноз 2026 и план до 2031 года (100% и доля КМГ), тыс. т</summary>${plTable(keys)}</details>`;
}
/* план 2027 по месяцам */
function plMon(keys, prod, kmg) {
  const M = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`), u = prod === 'oil' ? 'тыс. т' : 'млн м³';
  const key = prod + (kmg ? 'Kmg' : '');
  return chartBox({ title: 'План 2027', cats: M, series: keys.map(k => ({ name: FS(k), color: FC(k), values: PLN().mon[k][key], unit: u, stack: 's' })),
    xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c), labels: keys.length === 1,
    tipExtra: i => keys.length > 1 ? tipRow('Итого', fmt(sum(keys.map(k => PLN().mon[k][key][i] || 0))) + ' ' + u) : '' });
}
function plMonTable(keys, prod) {
  const u = prod === 'oil' ? 'тыс. т' : 'млн м³';
  const cols = [{ t: 'Месторождение' }].concat(MN.map(m => ({ t: m, v: true }))).concat([{ t: 'Итого 2027', v: true }]);
  const row = (k, kmg) => { const a = PLN().mon[k][prod + (kmg ? 'Kmg' : '')]; return { cells: [kmg ? `<span class="grp-ind">доля КМГ ${esc(plRateL(k))}</span>` : `${dotHTML(k)} <b>${esc(FS(k))}</b>`].concat(a.map(v => fmt(v, 0))).concat([`<b>${fmt(sum(a), 0)}</b>`]) }; };
  const rows = keys.flatMap(k => [row(k, false), row(k, true)]);
  if (keys.length > 1) [false, true].forEach(kmg => { const key = prod + (kmg ? 'Kmg' : ''); rows.push({ cls: 'tot', cells: [kmg ? 'Итого на долю КМГ' : 'Итого 100%'].concat(MN.map((_, i) => fmt(sum(keys.map(k => PLN().mon[k][key][i] || 0)), 0))).concat([fmt(sum(keys.flatMap(k => PLN().mon[k][key])), 0)]) }); });
  return `<p class="note" style="margin:0 0 8px">${u}</p>` + table(cols, rows);
}
/* полный блок во вкладке «Добыча» */
function planProd(keys) {
  if (!PLN()) return '';
  const one = keys.length === 1, k0 = keys[0];
  const t27 = kmg => sum(keys.map(k => plOil(k, '2027', kmg) || 0)), t26 = kmg => sum(keys.map(k => plOil(k, '2026', kmg) || 0));
  const bp = kmg => sum(keys.flatMap(k => PLN().years.map(y => plOil(k, y, kmg) || 0)));
  const peak = (() => { const v = PLN().years.map(y => sum(keys.map(k => plOil(k, y, false) || 0))); const i = v.indexOf(Math.max(...v)); return { y: PLN().years[i], v: v[i] }; })();
  let h = `<h3 class="sub-h" data-nav="План 2027–2031">План добычи 2027–2031${one ? ` · ${esc(FS(k0))}` : ''}</h3>`;
  h += kpis([
    { l: 'План добычи нефти 2027, 100%', v: fmt(t27(false) / 1000, 2), u: 'млн т', s: `к плану 2026: ${t27(false) - t26(false) >= 0 ? '+' : ''}${fmt((t27(false) - t26(false)) / 1000, 2)} млн т (${pct(t27(false) / t26(false) - 1, 1)})` },
    { l: 'План добычи нефти 2027, доля КМГ', v: fmt(t27(true) / 1000, 2), u: 'млн т', s: one ? `доля ${plRateL(k0)}` : `${pct(t27(true) / t27(false), 1)} от 100%` },
    { l: 'Бизнес-план 2027–2031, 100%', v: fmt(bp(false) / 1000, 1), u: 'млн т', s: `доля КМГ — ${fmt(bp(true) / 1000, 1)} млн т` },
    { l: 'Пик добычи по БП', v: peak.y, s: `${fmt(peak.v / 1000, 2)} млн т, 100%` }]);
  h += panel('100% проектов', '', planTimeline(keys, false)) + `<div style="margin-top:16px">${panel('На долю КМГ', '', planTimeline(keys, true))}</div><p class="note">${plNote()}</p>`;
  h += `<div style="margin-top:16px">${plTable(keys)}</div><p class="note">тыс. т</p>`;
  // помесячный план 2027
  const prod = sub('pl27P' + (one ? k0 : ''), 'oil') === 'gas' ? 'gas' : 'oil', u = prod === 'oil' ? 'тыс. т' : 'млн м³';
  const sw = seg('pl27P' + (one ? k0 : ''), [{ v: 'oil', t: 'Нефть' }, { v: 'gas', t: 'Газ' }], prod);
  h += `<div class="sub-h-row"><h3 class="sub-h" data-nav="План 2027 по месяцам">План на 2027 год по месяцам</h3>${sw}</div>`;
  h += `<div class="grid2">${panel(`${prod === 'oil' ? 'Нефть' : 'Газ'}, 100%`, u, plMon(keys, prod, false), one ? '' : 'Наведите на месяц, чтобы увидеть итог по всем КНП.')}${panel(`${prod === 'oil' ? 'Нефть' : 'Газ'}, доля КМГ`, u, plMon(keys, prod, true))}</div>`;
  h += `<div style="margin-top:16px">${plMonTable(keys, prod)}</div>`;
  const G = PLN().gas, gy = PLN().years.filter(y => keys.some(k => G[k] && G[k][y] != null && y !== '2027'));
  if (prod === 'gas' && gy.length) h += `<p class="note">Газ по годам в бизнес-плане есть только по ${keys.filter(k => PLN().years.some(y => y !== '2027' && G[k][y] != null)).map(FS).join(', ')}: ${gy.map(y => `${y} — ${keys.filter(k => G[k][y] != null).map(k => fmt(G[k][y], 0)).join(' / ')} млн м³`).join('; ')}.</p>`;
  return h;
}

RENDER.ov = {
  all() {
    const K = ovKeys(); if (!K.length) return `<section>${secHead('Общие данные', '')}<div class="empty-note">Нет данных</div></section>`;
    const M = K.map(k => ovF(k).m);
    let html = secHead('Общие данные по месторождениям', `Сроки контрактов, общие сведения, запасы, текущая и накопленная добыча, производственные объекты, экспортные маршруты, финансовые итоги и показатели эффективности. Данные на ${esc(OV().asof)}.`);
    html += kpis([
      { l: 'Текущая добыча нефти и ЖУ', v: '≈' + fmt(sum(M.map(m => m.oilDay)), 0), u: 'тыс. т/сут', s: K.map(k => `${FS(k)} ${ovF(k).m.oilDayText || fmt(ovF(k).m.oilDay)}`).join(' · ') },
      { l: 'Накопленная добыча нефти и ЖУ', v: fmt(sum(M.map(m => m.cumOil)), 0), u: 'млн т', s: (() => { const ds = [...new Set(K.map(k => ovF(k).cumAsof).filter(Boolean))]; return ds.length ? ds.map(d => `${K.filter(k => ovF(k).cumAsof === d).map(FS).join(', ')} — на ${d}`).join('; ') : 'за всё время работы'; })() },
      { l: 'Инвестиции', v: fmt(sum(M.map(m => m.invest)), 1), u: 'млрд $', s: K.filter(k => ovF(k).m.invest != null).map(FS).join(', ') },
      { l: 'Выплаты в бюджет РК', v: fmt(sum(M.map(m => m.rk)), 1), u: 'млрд $', s: 'нарастающим итогом с начала контрактов' }]);
    html += planMain(K);
    html += `<h3 class="sub-h">Контракты, добыча и запасы</h3>`;
    html += panel('Сроки контрактов', '', ovTimeline(K), `Заливка — истекшая часть срока на ${esc(OV().asof)}; вертикальная линия — текущая дата.`);
    html += `<div class="grid2">${panel('Текущая добыча нефти / ЖУ', 'тыс. т/сут', ovBars(K, 'oilDay', 'тыс. т/сут'), `Текущая суточная добыча по паспортам проектов на ${esc(OV().asof)}.`)}
      ${panel('Накопленная добыча нефти / ЖУ', 'млн т', ovBars(K, 'cumOil', 'млн т'))}
      ${panel('Остаточные извлекаемые запасы нефти / конденсата', 'млн т', ovBars(K, 'remOil', 'млн т'), ovNote)}
      ${panel('Отобрано от начальных извлекаемых запасов', '%', ovRings(K), `Накопленная добыча / (накопленная добыча + остаточные извлекаемые запасы).${K.filter(geoDepl).map(k => ` ${FS(k)} — ${deplNote(k)}.`).join('')}`)}</div>`;
    const fin = [['invest', 'Инвестиции', 'var(--c2)'], ['rk', 'Выплаты РК', 'var(--c1)'], ['kmg', 'КМГ (дивиденды / выплаты)', 'var(--c3)']];
    html += panel('Финансовые итоги с начала контрактов', 'млрд $', hbLegend(fin.map(([, n, c]) => ({ name: n, color: c }))) + hbars(K.map(k => ({ label: `${dotHTML(k)} ${esc(FS(k))}`, extra: esc(ovF(k).fin.period), bars: fin.map(([key, , c]) => { const v = ovF(k).m[key]; return { v, color: c, text: v == null ? 'нет данных' : `${fmt(v, v < 1 ? 3 : 1)} млрд $` }; }) }))),
      `С начала контрактов по ${esc(OV().asof)}. У ${FS('X')} вместо выплат акционерам — возмещаемые затраты акционерам (${fmt((ovF('X').fin.rows.find(r => /Возмещ/.test(r.l)) || {}).v, 1)} млрд $); у ${FS('X')} по КМГ — дивиденды, у остальных — выплаты КМГ.`);
    html += ovEffPanels(K);
    html += `<h3 class="sub-h">Карточки месторождений</h3><div class="ov-grid">${K.map(k => ovCard(k)).join('')}</div>`;
    const PSI = (DATA.passports || {}).items || {};
    if (Object.keys(PSI).length) html += `<h3 class="sub-h">Паспорта проектов</h3><div class="pass-list">${FIELDS.filter(k => PSI[k]).map(k => passportCard(k, FC(k))).join('')}</div>`;
    return `<section>${html}${srcNote(OV().src)}</section>`;
  },
  field(k) {
    const f = ovF(k); if (!f) return `<section>${secHead(`Общие данные · ${FN(k)}`, '')}<div class="empty-note">Нет данных</div></section>`;
    const m = f.m, c = f.contract;
    let html = secHead(`Общие данные · ${FN(k)}`, `Контракт (${c.type}) ${c.from}–${c.to} гг. Данные на ${esc(OV().asof)}.`);
    html += kpis([
      { l: `Текущая добыча: ${f.cur[0].l.toLowerCase()}`, v: m.oilDayText || fmt(m.oilDay), u: 'тыс. т/сут', s: f.cur[0].n || '' },
      { l: `Накопленная добыча${f.cumAsof ? ` на ${f.cumAsof}` : ''}: ${f.cum[0].l.toLowerCase()}`, v: fmt(m.cumOil, m.cumOil < 10 ? 2 : 1), u: 'млн т', s: f.cum[1] ? `${f.cum[1].l.toLowerCase()} — ${fmt(f.cum[1].v)} ${f.cum[1].u}` : '' },
      { l: 'Остаточные извлекаемые запасы', v: fmt(m.remOil), u: 'млн т', s: `отобрано ${pct(m.cumOil / (m.cumOil + m.remOil), 0)} от начальных извлекаемых` },
      { l: 'До окончания контракта', v: ovYears(ovLeft(k)), s: `${c.type}, ${c.from}–${c.to} гг.` }]);
    html += panel('Срок контракта', '', ovTimeline([k]));
    html += planMain([k]);
    html += `<div class="grid2">${ovCard(k, true)}<div class="stack">
      ${panel('Отобрано от начальных извлекаемых запасов', '%', ovRings([k]), (geoDepl(k) ? { [k]: `Выработанность: ${deplNote(k)}.` } : { X: 'Остаточные извлекаемые запасы — по категории С1.', Z: 'Накопленная добыча — жидкие углеводороды, запасы — конденсат.', D: 'Остаточные извлекаемые запасы — 20 млн т.' })[k] || 'Накопленная добыча / (накопленная добыча + остаточные извлекаемые запасы).')}
      ${panel(`Финансовые итоги ${f.fin.period}`, '', hbars(f.fin.rows.map(r => ({ label: esc(r.l), bars: [{ v: r.u === 'млн $' ? r.v / 1000 : r.v, color: r.sub || /КМГ/.test(r.l) ? 'var(--c3)' : FC(k), text: `${fmt(r.v, r.v < 10 ? 2 : 1)} ${r.u}` }] }))), f.fin.rows.some(r => r.n) ? f.fin.rows.filter(r => r.n).map(r => `${r.l} — ${r.n}.`).join(' ') : '')}
      ${f.eff ? panel('Показатели эффективности', '', ovList(ovEffList(f.eff))) : ''}
    </div></div>`;
    if (((DATA.passports || {}).items || {})[k]) html += `<h3 class="sub-h">Паспорт проекта</h3>${passportCard(k, FC(k))}`;
    return `<section>${html}${srcNote(OV().src)}</section>`;
  }
};

/* ============================================================
   ГЕОЛОГИЯ
   ============================================================ */
/* Накопленная добыча нефти, тыс. т: опорное значение из справки («Накопленная добыча на ДД.ММ.ГГГГ») + помесячный факт после этой даты.
   Так геология, справка и кольца в «Добыче» показывают одну и ту же цифру. */
function cumOilAnchor(k) {
  const r = ((DATA.refs || {})[k] || {}).geo; if (!r || !r.rows) return null;
  for (const row of r.rows) {
    const m = /Накопленная добыча на (\d{2})\.(\d{2})\.(\d{4})/.exec(String(row[0] || ''));
    const v = parseFloat(String(row[1]).replace(/[\s\u00a0]/g, '').replace(',', '.').replace(/[^0-9.]/g, ''));
    if (m && isFinite(v)) { let y = +m[3], mo = +m[2] - 1; if (mo === 0) { mo = 12; y--; } return { v, thru: `${y}-${String(mo).padStart(2, '0')}` }; }
  }
  return null;
}
function cumOilThrough(k, ym) {
  const a = cumOilAnchor(k), p = DATA.prod[k]; if (!a || !p || !p.mon.oil) return null;
  ym = ym || p.last; const ms = p.months, f = p.mon.oil.fact; let v = a.v;
  ms.forEach((m, i) => { const x = f[i] || 0; if (m > a.thru && m <= ym) v += x; else if (m > ym && m <= a.thru) v -= x; });
  return { v, ym };
}
const cumDateLabel = ym => { let y = +ym.slice(0, 4), m = +ym.slice(5) + 1; if (m > 12) { m = 1; y++; } return `01.${String(m).padStart(2, '0')}.${y}`; };

const GEO_COLS = {
  geoOil: { t: 'Геол. запасы нефти, млн т', d: 1 }, recOil: { t: 'Извл. запасы нефти, млн т', d: 1 },
  geoGas: { t: 'Геол. запасы газа, млрд м³', d: 1 }, recGas: { t: 'Извл. запасы газа, млрд м³', d: 1 },
  kin0: { t: 'КИН нач.', d: 3 }, kin: { t: 'КИН тек.', d: 3 }, kik0: { t: 'КИК нач.', d: 3 }, kik: { t: 'КИК тек.', d: 3 },
  curRec: { t: 'Тек. извл. запасы, млн т', d: 2 }, cum: { t: 'Накопл. добыча, млн т', d: 2 },
  cumOil: { t: 'Накопл. добыча нефти, млн т', d: 1 }, cumGas: { t: 'Накопл. добыча газа, млрд м³', d: 1 }, depl: { t: 'Выработанность по нефти, %', d: 1 }
};
function geoMain(k) {
  const g = DATA.geo[k];
  const t = g.totals[0];
  return t;
}

// ---------- Геология: описание месторождения, фонд скважин, схемы ----------
function geoInfo(k, I) {
  if (!I) return '';
  let left = '';
  if (I.lead) left += `<p class="gi-lead">${esc(I.lead)}</p>`;
  if (I.doc) left += `<p class="gi-doc"><span>Разработка ведётся согласно</span>${esc(I.doc)}</p>`;
  if (I.objects) left += `<h4 class="gi-h">Эксплуатационные объекты</h4><ul class="gi-obj">${I.objects.map(o => `<li><b>${esc(o[0])}</b><span>${esc(o[1])}</span></li>`).join('')}</ul>`;
  if (I.phases) left += `<h4 class="gi-h">Основные фазы разработки</h4><div class="gi-ph">${I.phases.map((f, i) => `<div class="gi-phi"><div class="gi-pht"><b>${esc(f.t)}</b><span>${esc(f.p)}</span></div><ul>${f.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>`;
  if (I.facts) left += `<h4 class="gi-h">Основные параметры</h4><dl class="gi-facts">${I.facts.map(f => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd></div>`).join('')}</dl>`;
  const imgs = (I.imgs || []).map(m => `<figure class="geo-img" style="flex:${m.px ? `0 0 ${m.px}px` : m.w || 1}"><img src="${m.src}" alt="${esc(m.cap)}" loading="lazy"><figcaption>${esc(m.cap)}</figcaption></figure>`).join('');
  const ip = imgs ? panel('Схема месторождения', 'нажмите, чтобы увеличить', `<div class="geo-imgs">${imgs}</div>`) : '';
  let html = `<h3 class="sub-h" data-nav="Описание и разработка">Описание месторождения и разработка</h3>` + (I.wide ? `${ip}<div style="margin-top:16px">${panel('Общие сведения', '', left)}</div>` : `<div class="grid2 gi-grid">${panel('Общие сведения', '', left)}${ip}</div>`);
  return html;
}

// ---------- Бурение: фонд скважин ----------
function wellsBlock(k) {
  const g = DATA.geo[k]; if (!g) return '';
  const I = g.info || {}; let html = '';
  const W0 = I.wells;
  if (W0) {
    const parts = W0.parts || [], pid = sub('wellsF' + k, 'all'), W = parts.find(p => p.id === pid) || W0;
    const wsel = parts.length ? `<div class="obj-sel"><span class="obj-sel-l">Месторождение</span>${seg('wellsF' + k, [{ v: 'all', t: 'Все' }].concat(parts.map(p => ({ v: p.id, t: p.id }))), W === W0 ? 'all' : W.id, '')}</div>` : '';
    const mx = Math.max(1, ...W.groups.map(x => x.n));
    const grp = hbars(W.groups.map(x => ({ label: esc(x.t), extra: x.note ? esc(x.note) : '', bars: [{ v: x.n, color: FC(k), text: fmt(x.n) + ' скв.' }] })), { max: mx });
    const main = W.groups.filter(x => x.items);
    const det = main.map(x => `<p class="eyebrow" style="margin:4px 0 8px">${esc(x.t)} — ${fmt(x.n)} скв.</p>` + hbars(x.items.map(it => ({ label: esc(it[0]), bars: [{ v: it[1], color: 'var(--c7)', text: fmt(it[1]) }] })), { max: Math.max(1, ...x.items.map(it => it[1])) })).join('<div style="height:12px"></div>');
    html += `<h3 class="sub-h" data-nav="Фонд скважин · ${FS(k)}">${esc(W.title)}</h3>` + wsel + kpis([{ l: 'Общий фонд скважин', v: fmt(W.total), u: 'скв.' }].concat(main.map(x => ({ l: x.t, v: fmt(x.n), u: 'скв.', s: x.items.map(it => `${it[0].toLowerCase()} — ${it[1]}`).slice(0, 3).join(', ') }))));
    html += `<div class="grid2">${panel('Структура фонда', 'скважин', grp)}${panel('Детализация', 'скважин', det)}</div>`;
    if (W0.note) html += `<p class="note">${esc(W0.note)}</p>`;
    if (W.grid) { const G = W.grid; html += `<div style="margin-top:16px">${panel(G.title, 'скважин', table([{ t: 'Остров' }].concat(G.cols.map(c => ({ t: c, v: true }))).concat([{ t: 'Всего', v: true }]), G.rows.map(r => ({ cells: [esc(r[0])].concat(r.slice(1).map(v => fmt(v))).concat([fmt(sum(r.slice(1)))]) })).concat([{ cls: 'tot', cells: ['Итого'].concat(G.cols.map((_, j) => fmt(sum(G.rows.map(r => r[j + 1]))))).concat([fmt(sum(G.rows.map(r => sum(r.slice(1)))))]) }])))}</div>`; }
  }
  (g.extras || []).filter(ex => ex.type === 'wells').forEach(ex => { html += `<h3 class="sub-h" data-nav="Фонд скважин · ${FS(k)}">${esc(ex.title)} · ${FN(k)}</h3>` + table([{ t: 'Тип скважин' }, { t: 'Кол-во', v: true }, { t: 'Объекты' }, { t: 'Горизонт' }, { t: 'Средняя глубина (абс. отм.), м', v: true }], ex.rows.map(r => ({ cells: [esc(r[0]), fmt(r[1]), esc(r[2]), esc(r[3]), esc(r[4])] }))); });
  return html;
}
function drillRigs(k, P, withKpi) {
  const R = P.rows, yrs = R.map(r => String(r[0])), nr = P.cols.length - 1, RC = ['var(--c1)', 'var(--c6)', 'var(--c7)', 'var(--c3)'];
  const tot = R.map(r => sum(r.slice(1, 1 + nr).map(v => v || 0))); let c = 0; const cum = tot.map(v => (c += v));
  const T = sum(tot), byRig = P.cols.slice(1).map((_, j) => sum(R.map(r => r[1 + j] || 0)));
  let html = `<h3 class="sub-h" data-nav="График бурения · ${FS(k)}">${esc(P.title)}</h3>`;
  if (withKpi) html += kpis([{ l: 'Скважин к бурению', v: fmt(T), u: 'скв.', s: `${yrs[0]}–${yrs[yrs.length - 1]} гг.` }, { l: 'Буровых установок', v: fmt(nr), u: 'ед.', s: P.cols.slice(1).join(', ') }]
    .concat(P.cols.slice(1).map((t, j) => ({ l: t, v: fmt(byRig[j]), u: 'скв.', s: pct(byRig[j] / T, 0) + ' программы' }))));
  const ch = chartBox({
    title: 'График бурения', cats: yrs, height: 300, lFmt: v => fmtF(v, 0), yFmt: v => fmtF(v, 0), rFmt: v => fmtF(v, 0),
    series: P.cols.slice(1).map((t, j) => ({ name: t, color: RC[j % RC.length], values: R.map(r => r[1 + j] || null), unit: 'скв.', stack: 's' }))
      .concat([{ name: 'Накопленным итогом (правая шкала)', kind: 'line', axis: 'right', color: '#F39B45', values: cum, unit: 'скв.' }])
  });
  const tbl = table(P.cols.map((t, i) => ({ t, v: i > 0 })).concat([{ t: 'Всего', v: true }, { t: 'Накопленно', v: true }]),
    R.map((r, i) => ({ cells: [String(r[0])].concat(r.slice(1, 1 + nr).map(v => v ? fmt(v) : '—')).concat([fmt(tot[i]), fmt(cum[i])]) }))
      .concat([{ cls: 'tot', cells: ['Итого'].concat(byRig.map(v => fmt(v))).concat([fmt(T), '']) }]));
  html += panel('Бурение по годам', 'скважин', ch, `Столбцы — скважины по буровым установкам, линия (правая шкала) — накопленный итог до ${fmt(T)} скв.`);
  html += `<div style="margin-top:16px">${tbl}</div>`;
  if (P.note) html += `<p class="note">${esc(P.note)}</p>`;
  return html;
}
function drillPlan(k, withKpi) {
  const P = (DATA.drill || {})[k]; if (!P) return '';
  if (P.kind === 'rigs') return drillRigs(k, P, withKpi);
  const R = P.rows, yrs = R.map(r => String(r[0])), oil = R.map(r => r[1]), gas = R.map(r => r[2]), inj = R.map(r => r[3] || 0);
  const tot = R.map(r => r[1] + r[2] + (r[3] || 0)); let c = 0; const cum = tot.map(v => (c += v));
  const T = sum(tot), O = sum(oil), G = sum(gas), J = sum(inj);
  const zero = yrs.filter((y, i) => !tot[i]);
  const pause = zero.length ? (zero.length > 1 && +zero[zero.length - 1] - +zero[0] === zero.length - 1 ? `${zero[0]}–${zero[zero.length - 1]}` : zero.join(', ')) : '';
  let html = `<h3 class="sub-h" data-nav="График бурения · ${FS(k)}">${esc(P.title)}</h3>`;
  if (withKpi) html += kpis([{ l: 'Скважин к бурению', v: fmt(T), u: 'скв.', s: `${yrs[0]}–${yrs[yrs.length - 1]} гг.` }, { l: 'Добывающие нефтяные', v: fmt(O), u: 'скв.', s: pct(O / T, 0) + ' программы' }, { l: 'Добывающие газовые', v: fmt(G), u: 'скв.', s: G ? `${yrs.filter((y, i) => gas[i]).join(', ')} гг.` : '' }].concat(J ? [{ l: 'Нагнетательные', v: fmt(J), u: 'скв.' }] : []).concat(pause ? [{ l: 'Пауза в бурении', v: pause, s: 'бурение не планируется' }] : []));
  const ch = chartBox({
    title: 'График бурения', cats: yrs, height: 300, lFmt: v => fmtF(v, 0), yFmt: v => fmtF(v, 0), rFmt: v => fmtF(v, 0),
    series: [{ name: 'Добывающие (нефть)', color: 'var(--c1)', values: oil, unit: 'скв.', stack: 's' }, { name: 'Добывающие (газ)', color: 'var(--c6)', values: gas.map(v => v || null), unit: 'скв.', stack: 's' }]
      .concat(J ? [{ name: 'Нагнетательные', color: 'var(--c7)', values: inj.map(v => v || null), unit: 'скв.', stack: 's' }] : [])
      .concat([{ name: 'Накопленным итогом (правая шкала)', kind: 'line', axis: 'right', color: '#F39B45', values: cum, unit: 'скв.' }])
  });
  const dash = v => v ? fmt(v) : '—';
  const tbl = table(P.cols.map((t, i) => ({ t, v: i > 0 })).concat([{ t: 'Всего', v: true }, { t: 'Накопленно', v: true }]),
    R.map((r, i) => ({ cells: [String(r[0]), dash(r[1]), dash(r[2]), dash(r[3]), fmt(tot[i]), fmt(cum[i])] }))
      .concat([{ cls: 'tot', cells: ['Итого', fmt(O), dash(G), dash(J), fmt(T), ''] }]));
  html += panel('Бурение по годам', 'скважин', ch, `Столбцы — скважины по типам, линия (правая шкала) — накопленный итог до ${fmt(T)} скв. Годы без бурения показаны нулём.`);
  html += `<div style="margin-top:16px">${tbl}</div>`;
  if (P.src) html += `<p class="note">Источник: ${esc(P.src)}.</p>`;
  return html;
}
RENDER.drill = {
  field(k) {
    let html = secHead(`Бурение · ${FN(k)}`, 'План бурения и фонд скважин.');
    const a = drillPlan(k, true), b = wellsBlock(k);
    if (!a && !b) html += `<div class="panel"><p class="note" style="margin:0">По ${FN(k)} данных о бурении и фонде скважин в модели пока нет.</p></div>`;
    return `<section>${html}${a}${b}</section>`;
  },
  all() {
    let html = secHead('Бурение', 'План бурения и фонд скважин по месторождениям.');
    FIELDS.forEach(k => { html += drillPlan(k, true); });
    FIELDS.forEach(k => { html += wellsBlock(k); });
    return `<section>${html}</section>`;
  }
};

RENDER.geo = {
  field(k) {
    const g = DATA.geo[k];
    const t = g.totals[0], c2 = g.totals.find(x => x.cat === 'С2');
    const ks = [
      { l: `Геологические запасы нефти (${t.cat})`, v: fmt(t.geoOil, 1), u: 'млн т', s: c2 ? `+ ${fmt(c2.geoOil, 1)} млн т по категории С2` : '' },
      { l: `Извлекаемые запасы нефти (${t.cat})`, v: fmt(t.recOil, 1), u: 'млн т', s: c2 ? `+ ${fmt(c2.recOil, 1)} млн т по категории С2` : '' },
    ];
    if (t.recGas != null) ks.push({ l: 'Извлекаемые запасы газа', v: fmt(t.recGas, 1), u: 'млрд м³', s: `геологические — ${fmt(t.geoGas, 1)} млрд м³` });
    if (t.kin0 != null) ks.push({ l: g.kinNote ? 'КИН утв. / тек.' : 'КИН начальный / текущий', v: `${fmtF(t.kin0, 3)} / ${fmtF(t.kin, 3)}`, s: g.cumDate ? `текущий КИН на ${esc(g.cumDate)}` : (t.kin0 ? `выработано ${pct(t.kin / t.kin0, 0)} от проектного КИН` : '') });
    else if (k === 'Y') { const y = g.objects[0]; ks.push({ l: `КИН утв. / тек. (${esc(y.obj)})`, v: `${fmtF(y.kin0, 3)} / ${fmtF(y.kin, 3)}`, s: 'текущий КИН на 01.01.2026' }); }
    if (t.cumOil != null) ks.push({ l: `Накопленная добыча нефти${(t.cumDate || g.cumDate) ? ` на ${esc(t.cumDate || g.cumDate)}` : ''}`, v: fmt(t.cumOil, 1), u: 'млн т', s: t.depl != null ? `выработанность извлекаемых запасов — ${fmtF(t.depl, 1)}%` : '' });
    const cu = t.cum != null ? cumOilThrough(k) : null;
    if (cu) ks.push({ l: `Накопленная добыча нефти на ${cumDateLabel(cu.ym)}`, v: fmt(cu.v / 1000, 2), u: 'млн т', s: `остаточные извлекаемые — ${fmt(t.recOil - cu.v / 1000, 2)} млн т` });
    else if (t.cum != null) ks.push({ l: 'Накопленная добыча нефти', v: fmt(t.cum, 2), u: 'млн т', s: `текущие извлекаемые — ${fmt(t.curRec, 2)} млн т` });
    const objs = g.objects;
    const lab = o => `${o.obj.replace('Объект ', '')}${objs.some(x => x.obj === o.obj && x !== o) ? ' · ' + o.cat : ''}`;
    const oilChart = chartBox({
      title: 'Запасы нефти по объектам', cats: objs.map(lab),
      series: [{ name: 'Геологические', color: FC(k), values: objs.map(o => o.geoOil), unit: 'млн т' },
      { name: 'Извлекаемые', color: 'var(--c7)', values: objs.map(o => o.recOil), unit: 'млн т' }],
      tipTitle: (c, i) => `${objs[i].obj} · ${objs[i].cat}`
    });
    let gasChart = '';
    if (objs.some(o => o.geoGas != null)) gasChart = panel('Запасы газа по объектам', 'млрд м³', chartBox({
      title: 'Запасы газа', cats: objs.map(lab),
      series: [{ name: 'Геологические', color: FC(k), values: objs.map(o => o.geoGas), unit: 'млрд м³', hatch: true },
      { name: 'Извлекаемые', color: 'var(--c7)', values: objs.map(o => o.recGas), unit: 'млрд м³', hatch: true }],
      tipTitle: (c, i) => `${objs[i].obj} · ${objs[i].cat}`
    }));
    else if (objs.some(o => o.kin0 != null)) {
      const kk = objs.filter(o => o.kin0 != null);
      gasChart = panel('Коэффициент извлечения нефти', 'д. ед.', hbLegend([{ name: 'КИН начальный', color: 'var(--c7)' }, { name: 'КИН текущий', color: FC(k) }]) +
        hbars(kk.map(o => ({ label: lab(o), bars: [{ v: o.kin0, color: 'var(--c7)', text: fmtF(o.kin0, 3) }, { v: o.kin, color: FC(k), text: o.kin == null ? '—' : fmtF(o.kin, 3) }] }))), 'Текущий КИН показан там, где он известен.');
    }
    // table
    const detail = g.detail || g.objects;
    const cols = g.cols.filter(c => detail.concat(g.totals).some(o => o[c] != null));
    const tbl = table([{ t: g.objLabel }, { t: 'Категория' }].concat(cols.map(c => ({ t: /^cum(Oil|Gas)$/.test(c) && g.cumDate ? GEO_COLS[c].t.replace(',', ` на ${g.cumDate},`) : GEO_COLS[c].t, v: true }))),
      detail.map(o => ({ cells: [esc(o.obj), esc(o.cat)].concat(cols.map(c => o[c] == null ? null : fmtF(o[c], GEO_COLS[c].d))) }))
        .concat(g.totals.map(o => ({ cls: 'tot', cells: [esc(o.obj), esc(o.cat)].concat(cols.map(c => o[c] == null ? null : fmtF(o[c], GEO_COLS[c].d))) }))), { fit: true });
    const GI = g.info || {};
    const view = g.info && sub('geoView') === 'dev' ? 'dev' : 'res';
    const vsel = g.info ? `<div class="obj-sel"><span class="obj-sel-l">Подраздел</span>${seg('geoView', [{ v: 'res', t: 'Запасы' }, { v: 'dev', t: 'Разработка' }], view, '')}</div>` : '';
    if (view === 'dev') {
      let h = secHead(`Геология · ${FN(k)}`, 'Сведения о месторождении и его разработке, эксплуатационные объекты. Фонд скважин — во вкладке «Бурение».') + vsel + kpis(ks) + geoInfo(k, g.info);
      (GI.tables || []).forEach(t => { h += `<h3 class="sub-h">${esc(t.title)}</h3>` + table(t.head.map((x, i) => ({ t: esc(x), v: i > 0 })), t.rows.map(r => ({ cells: [esc(r[0])].concat(r.slice(1).map(v => typeof v === 'number' ? fmtF(v, String(v).split('.')[1] ? String(v).split('.')[1].length : 0) : esc(v))) })), { fit: true }); });
      const DN = (GI.notes || []).concat(GI.devNotes || []);
      if (DN && DN.length) h += `<div class="panel geo-notes"><h4>Примечание</h4><ul>${DN.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>`;
      return `<section>${h}</section>`;
    }
    let html = secHead(`Геология · ${FN(k)}`, 'Запасы нефти и газа по объектам подсчёта и категориям, коэффициенты извлечения.') + vsel + kpis(ks) +
      `<h3 class="sub-h">Запасы по объектам</h3><div class="grid2">${panel('Запасы нефти по объектам', 'млн т', oilChart)}${gasChart}</div>` +
      `<h3 class="sub-h">Запасы по объектам и категориям</h3>${tbl}`;
    if (GI.devNotes && GI.notes && GI.notes.length) html += `<div class="panel geo-notes" style="margin-top:16px"><h4>Примечание</h4><ul>${GI.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>`;
    if (g.kinNote) html += `<p class="note">${g.kinNote}.</p>`;
    // extras
    g.extras.filter(ex => ex.type !== 'wells').forEach(ex => {
      html += `<h3 class="sub-h">${ex.title}</h3>`;
      if (ex.type === 'params') html += `<div class="params">${ex.rows.map(r => `<div><div class="v">${fmt(r[2])}<small>${esc(r[1] === '—' ? '' : r[1])}</small></div><div class="l">${esc(r[0])}</div></div>`).join('')}</div>`;
      if (ex.type === 'hbar') html += `<div class="panel">${hbars(ex.rows.map(r => ({ label: esc(r[0]), bars: [{ v: r[1], color: FC(k), text: fmtF(r[1], 2) + ' %' }] })))}<p class="note">Компонентный состав по образцам ВК, мол. %.</p></div>`;
      if (ex.type === 'residual') {
        const R = ex.data.rows;
        html += `<div class="grid2">${panel('Начальные и остаточные запасы', 'млн т / млрд м³', chartBox({
          title: 'Остаточные запасы', cats: R.map(r => r[0].replace(/,.*/, '').replace('запасы ', '')),
          series: [{ name: 'Всего на дату утверждения', color: FC(k), values: R.map(r => r[5]), hatch: true },
          { name: 'Остаточные на 01.01.2026', color: FC(k), values: R.map(r => r[6]) }],
          tipTitle: (c, i) => R[i][0]
        }))}${panel('Доля остаточных запасов', '', hbars(R.map(r => ({ label: esc(r[0]), bars: [{ v: r[6] / r[5], color: FC(k), text: pct(r[6] / r[5], 0) }] })), { max: 1 }), `Остаточные на 01.01.2026 к запасам на дату утверждения, Y вместе с участком «${KOR()}».`)}</div>` +
          `<div style="margin-top:16px">${table(ex.data.cols.map((c, i) => ({ t: c, v: i > 0 })), R.map(r => ({ cells: [esc(r[0])].concat(r.slice(1).map(v => fmt(v, 0))) })))}</div>`;
      }
      if (ex.type === 'paramsGrouped') {
        const groups = [...new Set(ex.rows.map(r => r[0]))];
        const names = [...new Set(ex.rows.map(r => r[1] + '|' + r[2]))];
        html += table([{ t: 'Параметр' }, { t: 'Ед. изм.' }].concat(groups.map(g => ({ t: g, v: true }))), names.map(nm => {
          const [a, u] = nm.split('|');
          return { cells: [esc(a), esc(u)].concat(groups.map(g => { const r = ex.rows.find(x => x[0] === g && x[1] === a); return r ? fmt(r[3], 3) : null; })) };
        }));
      }
      if (ex.type === 'recovery') {
        const rows = []; let cur = null;
        ex.rows.forEach(r => { if (r[0] !== cur) { cur = r[0]; rows.push({ group: esc(cur) }); } rows.push({ cls: cur === 'В целом' ? 'tot' : '', cells: [esc(r[1]), fmt(r[2], 1), fmt(r[3], 1), fmtF(r[4], 3)] }); });
        html += table([{ t: 'Вид запасов' }, { t: 'Геологические', v: true }, { t: 'Извлекаемые', v: true }, { t: 'Коэф. извлечения', v: true }], rows);
      }
    });
    const src = { D: 'книга D, лист «Геология».', X: 'книга X, листы «Геология», «Геология 1», «Геология 2».', Y: 'книга Y, листы «Геология 1», «Геология 2».', Z: 'книга Z, листы «Геология», «Геология 1»–«Геология 3».' }[k];
    html += refPanel('geo', k);
    return `<section>${html}${srcNote(src)}</section>`;
  },
  all() {
    const T = FIELDS.map(k => ({ k, t: k === 'Y' ? DATA.geo.Y.objects[0] : geoMain(k) }));
    const totGeo = sum(T.map(x => x.t.geoOil)), totRec = sum(T.map(x => x.t.recOil)), totGas = sum(T.map(x => x.t.recGas));
    const ks = kpis([
      { l: 'Геологические запасы нефти, 4 месторождения', v: fmt(totGeo / 1000, 2), u: 'млрд т', s: 'основные категории (А+В+С1 / В+С1)' },
      { l: 'Извлекаемые запасы нефти', v: fmt(totRec / 1000, 2), u: 'млрд т', s: `в среднем ${pct(totRec / totGeo, 0)} от геологических` },
      { l: 'Извлекаемые запасы газа', v: fmt(totGas / 1000, 2), u: 'трлн м³', s: 'по X, Y, Z' },
    ]);
    const bar = hbLegend([{ name: 'Геологические', color: 'var(--c8)' }, { name: 'Извлекаемые', color: 'var(--c7)' }]) + hbars(T.map(x => ({
      label: `<span class="dot" style="background:${FC(x.k)};margin-right:6px"></span>${FS(x.k)} · ${esc(x.t.cat)}`,
      extra: `извлекаемые — ${pct(x.t.recOil / x.t.geoOil, 0)}`,
      bars: [{ v: x.t.geoOil, color: 'var(--c8)', text: fmt(x.t.geoOil, 0) + ' млн т' }, { v: x.t.recOil, color: FC(x.k), text: fmt(x.t.recOil, 0) + ' млн т' }]
    })));
    const gas = hbars(T.filter(x => x.t.recGas != null).map(x => ({
      label: `<span class="dot" style="background:${FC(x.k)};margin-right:6px"></span>${FS(x.k)}`,
      extra: `извлекаемые — ${pct(x.t.recGas / x.t.geoGas, 0)}`,
      bars: [{ v: x.t.geoGas, color: 'var(--c8)', text: fmt(x.t.geoGas, 0) }, { v: x.t.recGas, color: FC(x.k), text: fmt(x.t.recGas, 0) }]
    })));
    const kin = table([{ t: 'Месторождение' }, { t: 'Категория' }, { t: 'Геол. запасы нефти, млн т', v: true }, { t: 'Извл. запасы нефти, млн т', v: true }, { t: 'Доля извлекаемых', v: true }, { t: 'КИН нач.', v: true }, { t: 'КИН тек.', v: true }, { t: 'Извл. запасы газа, млрд м³', v: true }],
      T.map(x => ({ cells: [`<button class="op-name" style="all:unset;cursor:pointer;font-weight:600" data-goto="${x.k}"><span class="dot" style="background:${FC(x.k)};margin-right:6px"></span>${FN(x.k)}</button>`, esc(x.t.cat), fmt(x.t.geoOil, 1), fmt(x.t.recOil, 1), pct(x.t.recOil / x.t.geoOil, 0), x.t.kin0 == null ? null : fmtF(x.t.kin0, 3), x.t.kin == null ? null : fmtF(x.t.kin, 3), x.t.recGas == null ? null : fmt(x.t.recGas, 1)] })));
    return `<section>${secHead('Геология · все месторождения', `Сравнение запасов по основной категории. По Y — основной участок, без участка «${KOR()}». Нажмите на месторождение, чтобы открыть подробности.`)}${ks}
      <div class="grid2">${panel('Запасы нефти', 'млн т', bar)}${panel('Запасы газа', 'млрд м³', hbLegend([{ name: 'Геологические', color: 'var(--c8)' }, { name: 'Извлекаемые', color: 'var(--c7)' }]) + gas, 'По месторождению D данных о запасах газа нет.')}</div>
      <h3 class="sub-h">Сводка по месторождениям</h3>${kin}${EXTRA.geoAll()}${srcNote('листы «Геология» каждой книги.')}</section>`;
  }
};

/* ============================================================
   ДОБЫЧА
   ============================================================ */
// общий месяц, по который есть факт у всех проектов, — для сравнений между проектами
const LAST_COMMON = () => FIELDS.map(k => DATA.prod[k].last).sort()[0];
function prodStats(k, key = 'oil', thru) {
  const p = DATA.prod[k], s = p.mon[key], M = p.months;
  const li = M.indexOf(thru && thru < p.last ? thru : p.last);
  const i26 = M.indexOf('2026-01');
  const fYTD = sum(s.fact.slice(i26, li + 1)), pYTD = sum(s.plan.slice(i26, li + 1));
  const plan26 = sum(s.plan.slice(i26, i26 + 12));
  const fact25 = sum(s.fact.slice(0, 12)), plan25 = sum(s.plan.slice(0, 12));
  return { fYTD, pYTD, plan26, fact25, plan25, ratio: ratio(fYTD, pYTD), li, i26, months: li - i26 + 1 };
}
const ytdLabel = n => `янв–${MN[n - 1]} 2026`;
RENDER.plan = {
  all() { return `<section>${secHead('План добычи 2027–2031 · все КНП', 'План на 2027 год по месяцам и бизнес-план 2028–2031: на 100% проектов и на долю КМГ.')}${PLN() ? planProd(FIELDS) : '<div class="empty-note">Нет данных</div>'}</section>`; },
  field(k) { return `<section>${secHead(`План добычи 2027–2031 · ${FN(k)}`, 'План на 2027 год по месяцам и бизнес-план 2028–2031: на 100% проекта и на долю КМГ.')}${PLN() ? planProd([k]) : '<div class="empty-note">Нет данных</div>'}</section>`; }
};
RENDER.prod = {
  field(k) {
    const p = DATA.prod[k];
    const keys = Object.keys(p.mon);
    const key = keys.includes(sub('prodKey' + k)) ? sub('prodKey' + k) : 'oil';
    const s = p.mon[key];
    const st = prodStats(k, key);
    const plKey = { oil: 'oil', agas: 'gas' }[key], has27 = !!(PLN() && plKey && PLN().mon[k][plKey]);
    const yearsAv = (has27 ? ['2027'] : []).concat(monYears(k, key));
    const yr = yearsAv.includes(sub('prodYear', '2026')) ? sub('prodYear', '2026') : '2026';
    const ks = kpis([
      { l: `${s.name}: факт ${ytdLabel(st.months)}`, v: fmt(st.fYTD), u: s.unit, s: `план за период — ${fmt(st.pYTD)} ${s.unit}` },
      { l: 'Выполнение плана с начала года', v: st.ratio == null ? '—' : pct(st.ratio), s: st.ratio == null ? '' : `отклонение ${st.fYTD - st.pYTD >= 0 ? '+' : ''}${fmt(st.fYTD - st.pYTD)} ${s.unit}` },
      { l: `${s.name}: план на 2026 год`, v: fmt(st.plan26), u: s.unit, s: st.plan26 ? `выполнено ${pct(st.fYTD / st.plan26, 0)} годового плана` : '' },
      { l: `${s.name}: факт 2025 года`, v: fmt(st.fact25), u: s.unit, s: st.plan25 ? `план 2025 — ${fmt(st.plan25)} ${s.unit}` : '' },
    ]);
    // annual chart
    const fam = kk => kk === 'oil' ? 'oil' : /м³/.test(p.mon[kk].unit) ? 'gas' : 'other';
    const aKey = fam(key) === 'other' ? null : fam(key);
    const A = p.annual[aKey || 'oil'];
    const years = Object.keys(A).filter(y => A[y] != null).sort();
    const ann26 = sum(p.mon[aKey === 'oil' ? 'oil' : 'agas'].plan.slice(12)) / 1000;
    const aUnit = aKey === 'oil' ? 'млн т' : 'млрд м³';
    const AP = annualPlan(k, aKey === 'oil' ? 'oil' : 'agas');
    const hk = DATA.hist && DATA.hist[k] && DATA.hist[k][aKey === 'oil' ? 'oil' : 'agas'];
    const consistent = !!hk && Object.keys(AP).length > 0 && (() => { const y = DATA.hist[k].to.slice(0, 4), r = monYear(k, aKey === 'oil' ? 'oil' : 'agas', y); const f = sum(r.fact) / 1000; return A[y] && Math.abs(f - A[y]) / A[y] < 0.03; })();
    const planLine = consistent ? [{ name: 'План', color: 'var(--ink-2)', kind: 'line', dash: true, values: years.map(y => AP[y] ?? null).concat([ann26]), unit: aUnit, dots: false }] : [];
    const BY = PLN() ? PLN().years.filter(y => (aKey === 'oil' ? PLN().oil[k][y] : (PLN().gas[k] || {})[y]) != null) : [];
    const byv = y => aKey === 'oil' ? PLN().oil[k][y] / 1000 : PLN().gas[k][y] / 1000;
    const pad = n => Array(n).fill(null);
    const fc26 = plFc26(k, aKey === 'oil' ? 'oil' : 'agas'), FCC = fc26 != null ? ['2026п'] : [];
    const n0 = years.length + 1 + FCC.length;
    const PRM = p.prm && p.prm[aKey === 'oil' ? 'oil' : 'gas'];
    const cats0 = years.concat(['2026']).concat(FCC).concat(BY);
    const PX = PRM ? Object.keys(PRM).filter(y => y > '2026' && !cats0.includes(y)).sort() : [];
    const annCats = cats0.concat(PX);
    const annSeries = [{ name: 'Факт', color: FC(k), values: years.map(y => A[y]).concat(pad(1 + FCC.length + BY.length)), unit: aUnit },
      { name: 'План 2026', color: FC(k), hatch: true, values: years.map(() => null).concat([ann26]).concat(pad(FCC.length + BY.length)), unit: aUnit, stack: 'Факт' }]
        .concat(FCC.length ? [{ name: 'Прогноз 2026', color: 'var(--c3)', values: pad(years.length + 1).concat([fc26 / 1000]).concat(pad(BY.length)), unit: aUnit, stack: 'Факт' }] : [])
        .concat(BY.length ? [{ name: 'План 2027 и бизнес-план 2028–2031', color: 'var(--c7)', hatch: true, values: pad(n0).concat(BY.map(byv)), unit: aUnit, stack: 'Факт' }] : [])
        .concat(planLine.map(l => ({ ...l, values: l.values.concat(pad(FCC.length + BY.length)) })))
        .map(sr => ({ ...sr, values: sr.values.concat(pad(PX.length)) }))
        .concat(PRM ? [{ name: p.prm.name || 'ПРМ', color: '#F39B45', kind: 'line', dash: true, values: annCats.map(y => y === '2026п' ? null : PRM[y] ?? null), unit: aUnit }] : []);
    const LN = k === 'D';   // Дунга: годовой график линиями
    const lnCats = years.concat(['2026']).concat(BY).concat(PX), iY = y => lnCats.indexOf(y), lnPad = () => pad(lnCats.length);
    const lnSet = (pairs) => { const v = lnPad(); pairs.forEach(([y, x]) => { if (iY(y) >= 0 && x != null) v[iY(y)] = x; }); return v; };
    const lnSeries = [{ name: 'Факт', color: FC(k), kind: 'line', values: lnSet(years.map(y => [y, A[y]])), unit: aUnit },
      { name: 'План 2026', color: 'var(--ink-2)', kind: 'line', values: lnSet([['2026', ann26]]), unit: aUnit, dots: true }]
      .concat(FCC.length ? [{ name: 'Прогноз 2026', color: 'var(--c3)', kind: 'line', dash: true, values: lnSet([[years[years.length - 1], A[years[years.length - 1]]], ['2026', fc26 / 1000]]), unit: aUnit }] : [])
      .concat(BY.length ? [{ name: `Бизнес план ${BY[0]}-${BY[BY.length - 1]} гг.`, color: '#1F9D74', kind: 'line', values: lnSet(BY.map(y => [y, byv(y)])), unit: aUnit }] : [])
      .concat(planLine.map(l => ({ ...l, values: lnSet(years.concat(['2026']).map((y, i) => [y, l.values[i]])) })))
      .concat(PRM ? [{ name: p.prm.name || 'ПРМ', color: '#F39B45', kind: 'line', dash: true, values: lnCats.map(y => PRM[y] ?? null), unit: aUnit }] : []);
    const annChart = LN ? chartBox({
      title: 'Добыча по годам', cats: lnCats, series: lnSeries, height: 250,
      tipTitle: y => y === '2026' ? `2026 · план и прогноз (${plFcNote(k)})` : BY.includes(y) ? `${y} · бизнес-план` : PX.includes(y) ? `${y} · ${p.prm.name || 'ПРМ'}` : `${y} · факт`
    }) : chartBox({
      title: 'Добыча по годам', cats: annCats, series: annSeries,
      xFmt: (c, i) => c === '2026п' ? 'пр.' : c, height: 250, tipTitle: y => y === '2026' ? '2026 · план' : y === '2026п' ? `2026 · прогноз (${plFcNote(k)})` : y === '2027' ? '2027 · план' : PX.includes(y) ? `${y} · ${p.prm.name || 'ПРМ'}` : +y > 2027 ? `${y} · бизнес-план` : `${y} · факт`
    });
    // monthly chart
    const MY = yr === '2027' ? { months: Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`), plan: PLN().mon[k][plKey], fact: Array(12).fill(null) } : monYear(k, key, yr);
    const MM = MY.months, plan = MY.plan, fact = MY.fact;
    const monChart = chartBox({
      title: 'План-факт по месяцам', cats: MM,
      series: [{ name: yr === '2027' ? 'План 2027' : 'План', color: FC(k), hatch: true, values: plan, unit: s.unit }].concat(yr === '2027' ? [] : [{ name: 'Факт', color: FC(k), values: fact, unit: s.unit }]),
      xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c),
      tipExtra: i => (fact[i] != null && plan[i]) ? `<div class="r"><span>Выполнение</span><span>${pct(fact[i] / plan[i])}</span></div>` : ''
    });
    // product YTD table
    const rows = keys.filter(kk => fam(kk) === fam(key)).map(kk => {
      const q = prodStats(k, kk), u = p.mon[kk];
      return { cells: [esc(u.name), esc(u.unit), fmt(q.pYTD), fmt(q.fYTD), (q.fYTD - q.pYTD >= 0 ? '+' : '') + fmt(q.fYTD - q.pYTD), q.ratio == null ? null : pill(q.ratio), fmt(q.plan26), fmt(q.fact25)] };
    });
    let html = secHead(`Добыча · ${FN(k)}`, `Помесячный план-факт ${yearsAv.length > 2 ? `${yearsAv[yearsAv.length - 1]}–2026` : '2025–2026'} и многолетняя динамика. Последний месяц с фактом — ${mLong(p.last)}.${k === 'X' ? ' Добыча — 100% месторождения (не на долю КМГ).' : ''}`,
      seg('prodKey' + k, keys.map(kk => ({ v: kk, t: p.mon[kk].name })), key, '')) + ks +
      `<div class="grid2">${panel(`${s.name} по месяцам, ${yr}${yr === '2027' ? ' · план' : ''}`, s.unit, monChart, yr === '2027' ? `План на 2027 год из письма по КНП${k === 'X' ? ' (Кашаган — «СКП общая»)' : ''}, 100% ${k === 'X' ? 'месторождения' : 'проекта'}. Итого за год — ${fmt(sum(plan.map(v => v || 0)))} ${s.unit}.` : '', (yearsAv.length > 3 ? ysel('prodYear', yearsAv, yr) : seg('prodYear', yearsAv.slice().sort().map(y => ({ v: y, t: y })), yr)))}
       ${(aKey ? panel(aKey === 'oil' ? `${p.mon.oil.name} по годам` : 'Газ по годам', aUnit, annChart, LN ? `Сплошная линия — факт; 2026 — годовой план (точка) и прогноз (${plFcNote(k)})${BY.length ? `; ${BY[0]}–${BY[BY.length - 1]} — бизнес-план` : ''}.` + (PRM && p.prm.note ? ` Пунктир — ${p.prm.name || 'ПРМ'}. ${p.prm.note}` : '') : BY.length ? `2026 — годовой план и прогноз («пр.»: ${plFcNote(k)}), 2027 — план, ${BY.length > 1 ? '2028–' + BY[BY.length - 1] + ' — бизнес-план' : ''} (заштриховано).`.replace(', (', ' (') + (PRM && p.prm.note ? ` Пунктир — ${p.prm.name || 'ПРМ'}. ${p.prm.note}` : '') : '2026 — годовой план.' + (PRM && p.prm.note ? ` Пунктир — ${p.prm.name || 'ПРМ'}. ${p.prm.note}` : '')) : '')}</div>
       ${EXTRA.prodField(k, key, st)}<h3 class="sub-h">${fam(key) === 'oil' ? `${p.mon.oil.name}: план-факт` : fam(key) === 'gas' ? 'Газ: план-факт по продуктам' : 'План-факт по продуктам'}, ${ytdLabel(st.months)}</h3>` +
      table([{ t: 'Продукт' }, { t: 'Ед. изм.' }, { t: 'План', v: true }, { t: 'Факт', v: true }, { t: 'Откл.', v: true }, { t: 'Выполнение', v: true }, { t: 'План 2026', v: true }, { t: 'Факт 2025', v: true }], rows);
    if (p.summary) html += `<h3 class="sub-h">${p.summary.title}</h3>` + table(p.summary.cols.map((c, i) => ({ t: c, v: i >= 2 && i <= 7 })),
      p.summary.rows.map(r => ({ cells: [esc(r[0]), esc(r[1]), fmt(r[2], 2), fmt(r[3], 2), fmt(r[4], 2), (r[5] >= 0 ? '+' : '') + fmt(r[5], 3), fmt(r[6], 2), (r[7] >= 0 ? '+' : '') + fmt(r[7], 3), `<span class="txt">${esc(r[8])}</span>`] })));
    const src = { D: 'книга D, листы «Добыча», «Добыча 1», «Добыча 2».', X: 'книга X, листы «Добыча 2025», «Добыча др. года», «СКП Проекты».', Y: 'книга Y, лист «Добыча Все».', Z: `книга Z, листы «Добыча 2025», «Добыча», «${FS('Z')} Другие года».` }[k];
    return `<section>${html}${srcNote(src)}</section>`;
  },
  all() {
    const cards = FIELDS.map(k => {
      const q = prodStats(k, 'oil', LAST_COMMON()), qg = prodStats(k, 'agas', LAST_COMMON());
      return `<button type="button" class="op" data-goto="${k}"><div class="op-top">${logoImg(k, 'op-logo')}<span class="op-name"><span class="dot" style="background:${FC(k)}"></span>${FS(k)}<small class="op-full">${esc(FN(k).replace(/^[^(]*\(|\)$/g, ''))}</small></span>${pill(q.ratio)}</div>
      <dl><dt>Нефть, факт ${ytdLabel(q.months)}</dt><dd>${fmt(q.fYTD)} тыс. т</dd><dt>План за период</dt><dd>${fmt(q.pYTD)} тыс. т</dd>
      <dt>План 2026</dt><dd>${fmt(q.plan26)} тыс. т</dd><dt>Факт 2025</dt><dd>${fmt(q.fact25)} тыс. т</dd>
      <dt>Газ, факт с нач. года</dt><dd>${fmt(qg.fYTD)} млн м³</dd></dl>${sparkProd(k)}</button>`;
    }).join('');
    const tot = FIELDS.map(k => prodStats(k, 'oil', LAST_COMMON()));
    const ks = kpis([
      { l: `Нефть, факт ${ytdLabel(tot[0].months)}`, v: fmt(sum(tot.map(t => t.fYTD)) / 1000, 2), u: 'млн т', s: 'сумма четырёх месторождений' },
      { l: 'План за тот же период', v: fmt(sum(tot.map(t => t.pYTD)) / 1000, 2), u: 'млн т', s: `выполнение ${pct(sum(tot.map(t => t.fYTD)) / sum(tot.map(t => t.pYTD)))}` },
      { l: 'План 2026 года', v: fmt(sum(tot.map(t => t.plan26)) / 1000, 1), u: 'млн т' },
      { l: 'Факт 2025 года', v: fmt(sum(tot.map(t => t.fact25)) / 1000, 1), u: 'млн т' },
    ]);
    const aKey = sub('prodAnnAll', 'oil');
    const allYears = [...new Set(FIELDS.flatMap(k => Object.keys(DATA.prod[k].annual[aKey])))].sort().filter(y => y >= (aKey === 'oil' ? '1998' : '2006'));
    const PY = ['2026'].concat(PLN() ? PLN().years : []).filter(y => aKey === 'oil' || y === '2026' || FIELDS.some(k => (PLN().gas[k] || {})[y] != null));
    const pv = (k, y) => { const gk = aKey === 'oil' ? 'oil' : 'agas'; if (y === '2026') return sum(DATA.prod[k].mon[gk].plan.slice(12).map(v => v || 0)) / 1000; const v = aKey === 'oil' ? PLN().oil[k][y] : (PLN().gas[k] || {})[y]; return v == null ? null : v / 1000; };
    const cats = allYears.concat(PY.filter(y => !allYears.includes(y))), last = allYears[allYears.length - 1];
    const annChart = chartBox({
      title: 'Добыча по годам', cats,
      series: FIELDS.map(k => ({ name: FS(k), color: FC(k), kind: 'line', values: cats.map(y => y > last ? null : DATA.prod[k].annual[aKey][y] ?? null), unit: aKey === 'oil' ? 'млн т' : 'млрд м³', dots: false }))
        .concat(PLN() ? FIELDS.map(k => ({ name: FS(k) + ' · план', noLegend: true, color: FC(k), kind: 'line', dash: true, values: cats.map(y => y === last ? DATA.prod[k].annual[aKey][y] ?? null : y > last ? pv(k, y) : null), unit: aKey === 'oil' ? 'млн т' : 'млрд м³', dots: false })) : []),
      height: 280, tipTitle: y => y > last ? (y === '2026' || y === '2027' ? `${y} · план` : `${y} · бизнес-план`) : y
    });
    const M = DATA.prod.D.months.slice(12);
    const exec = chartBox({
      title: 'Выполнение плана по месяцам', cats: M,
      series: FIELDS.map(k => { const s = DATA.prod[k].mon.oil; const ap = avg(s.plan.slice(12)); return { name: FS(k), color: FC(k), kind: 'line', values: M.map((m, i) => { const f = s.fact[12 + i], pl = s.plan[12 + i]; return f != null && pl && pl > ap * 0.3 ? f / pl * 100 : null; }), unit: '%' }; }),
      zero: false, refs: [{ v: 100, label: '100%' }], xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c), yFmt: v => fmt(v) + '%', tipFmt: v => fmtF(v, 1) + '%'
    });
    return `<section>${secHead('Добыча · все месторождения', 'Нефть: факт с начала 2026 года против плана, многолетняя динамика и выполнение плана по месяцам.')}${ks}<div class="ops">${cards}</div>
    ${prodDonuts()}
    <div class="grid2">${panel('Выполнение плана по нефти, 2026', 'факт / план, %', exec, lowPlanNote())}
    ${panel('Добыча по годам', aKey === 'oil' ? 'млн т' : 'млрд м³', annChart, `Сплошная линия — факт (D: 2000–2025; X: 2016–2025; Y: 2006–2025; Z: нефть (стабильная) с 2012, газ с 1998). Пунктир — план 2026–2027 и бизнес-план до 2031${aKey === 'gas' ? ' (газ по годам после 2027 — только Кашаган)' : ''}.`, seg('prodAnnAll', [{ v: 'oil', t: 'Нефть' }, { v: 'gas', t: 'Газ' }], aKey))}</div>
    ${EXTRA.prodAll()}${srcNote('листы «Добыча» каждой книги.')}</section>`;
  }
};

/* ============================================================
   МАРКЕТИНГ
   ============================================================ */
function mkStats(pr) {
  let li = -1;
  pr.dirs.forEach(d => { d.fact.forEach((v, i) => { if (v != null && v !== 0) li = Math.max(li, i); }); });
  const dirs = pr.dirs.map(d => {
    const f = sum(d.fact.slice(0, li + 1)), p = sum(d.plan.slice(0, li + 1));
    let pw = 0, w = 0;
    if (d.price) d.price.slice(0, li + 1).forEach((v, i) => { const q = d.fact[i]; if (v && q) { pw += v * q; w += q; } });
    return { name: d.name, f, p, r: ratio(f, p), price: w ? pw / w : null, planY: sum(d.plan) };
  });
  const f = sum(dirs.map(d => d.f)), p = sum(dirs.map(d => d.p));
  let pw = 0, w = 0; dirs.forEach(d => { if (d.price) { pw += d.price * d.f; w += d.f; } });
  if (pr.avgPrice) { pw = 0; w = 0; pr.avgPrice.slice(0, li + 1).forEach((v, i) => { const q = sum(pr.dirs.map(d => d.fact[i] || 0)); if (v && q) { pw += v * q; w += q; } }); }
  return { li, dirs, f, p, r: ratio(f, p), price: w ? pw / w : null, planY: sum(dirs.map(d => d.planY)) };
}
RENDER.mk = {
  field(k) {
    PANEL_NOTE = '';
    try { return this.fieldInner(k); } finally { PANEL_NOTE = ''; }
  },
  fieldInner(k) {
    const m = DATA.mk[k];
    const names = m.products.map(p => p.name);
    const pn = names.includes(sub('mk' + k)) ? sub('mk' + k) : names[0];
    const pr = m.products.find(p => p.name === pn);
    const st = mkStats(pr);
    const n = st.li + 1;
    const ks = [
      { l: `Реализация, факт ${ytdLabel(n)}`, v: fmt(st.f), u: pr.unit },
      { l: `${pr.planLabel || 'План'} за тот же период`, v: fmt(st.p), u: pr.unit, s: st.r == null ? '' : `выполнение ${pct(st.r)}` },
      { l: `${pr.planLabel || 'План'} на 2026 год`, v: fmt(st.planY), u: pr.unit },
    ];
    if (st.price != null) ks.push({ l: 'Средневзвешенная цена реализации', v: fmt(st.price, 1), u: pr.priceUnit, s: 'взвешено по фактическим объёмам' });
    const fact = (arr) => arr.map((v, i) => i <= st.li ? v : null);
    const multi = pr.dirs.length > 1;
    const series = [{ name: pr.planLabel || 'План', color: 'var(--c8)', hatch: true, stack: 'plan', values: pr.dirs[0].plan.map((_, i) => sum(pr.dirs.map(d => d.plan[i]))), unit: pr.unit }];
    pr.dirs.forEach((d, j) => series.push({ name: multi ? `Факт · ${d.name}` : 'Факт', color: multi ? PAL[j] : FC(k), stack: 'fact', values: fact(d.fact), unit: pr.unit }));
    if (pr.forecast) series.push({ name: 'Прогноз добычи', color: 'var(--ink-2)', kind: 'line', dash: true, values: pr.forecast, unit: pr.unit });
    const volChart = chartBox({ title: 'Объём реализации', cats: MONTHS26, series, xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c) });
    let priceChart = '';
    const pd = pr.dirs.filter(d => d.price && d.price.some(v => v));
    if (!pd.length && pr.avgPrice) priceChart = panel('Средняя цена реализации', pr.priceUnit, chartBox({ title: 'Цена', cats: MONTHS26, series: [{ name: 'Средняя цена', color: FC(k), kind: 'line', values: fact(pr.avgPrice).map(v => v || null), unit: pr.priceUnit }], zero: false, xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c) }), 'Цена указана общая по всем направлениям.');
    else if (pd.length) priceChart = panel('Цена реализации', pr.priceUnit, chartBox({
      title: 'Цена', cats: MONTHS26, series: pd.map((d, j) => ({ name: d.name, color: pd.length > 1 ? PAL[pr.dirs.indexOf(d)] : FC(k), kind: 'line', values: fact(d.price).map(v => v || null), unit: pr.priceUnit })),
      zero: false, xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c)
    }), 'Нулевые значения цены (нет отгрузки) не показаны.');
    else priceChart = panel('Выполнение плана по месяцам', '%', chartBox({
      title: 'Выполнение', cats: MONTHS26, series: [{ name: 'Факт / план', color: FC(k), kind: 'line', values: MONTHS26.map((_, i) => { const f = sum(pr.dirs.map(d => d.fact[i])), p = sum(pr.dirs.map(d => d.plan[i])); return i <= st.li && p ? f / p * 100 : null; }) }],
      zero: false, refs: [{ v: 100, label: '100%' }], yFmt: v => fmt(v) + '%', tipFmt: v => fmtF(v, 1) + '%', xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c)
    }), 'Цена реализации для этого продукта не указана.');
    const dirTbl = table([{ t: 'Направление' }, { t: 'План', v: true }, { t: 'Факт', v: true }, { t: 'Откл.', v: true }, { t: 'Выполнение', v: true }].concat(pd.length || pr.avgPrice ? [{ t: `Ср. цена, ${pr.priceUnit}`, v: true }] : []),
      st.dirs.map(d => ({ cells: [esc(d.name), fmt(d.p), fmt(d.f), (d.f - d.p >= 0 ? '+' : '') + fmt(d.f - d.p), d.p ? pill(d.r) : '<span class="pill neutral">без плана</span>'].concat(pd.length || pr.avgPrice ? [d.price == null ? null : fmt(d.price, 1)] : []) }))
        .concat(multi ? [{ cls: 'tot', cells: ['Итого', fmt(st.p), fmt(st.f), (st.f - st.p >= 0 ? '+' : '') + fmt(st.f - st.p), pill(st.r)].concat(pd.length || pr.avgPrice ? [st.price == null ? null : fmt(st.price, 1)] : []) }] : []));
    let html = secHead(`Маркетинг · ${k === 'X' ? 'КМГ Кашаган Б.В.' : FN(k)}`, `Реализация продукции в 2026 году: план, факт по направлениям и цены. Последний месяц с фактом — ${MNF[st.li]} 2026.`, seg('mk' + k, names.map(x => ({ v: x, t: x })), pn, '')) +
      kpis(ks) + `<div class="grid2">${panel(`${pr.name}: реализация по месяцам`, pr.unit, volChart, multi ? 'План — суммарно по направлениям (заштриховано), факт — по направлениям.' : 'Заштриховано — план.')}${priceChart}</div>
      <h3 class="sub-h">${pr.name}: итоги ${ytdLabel(n)} по направлениям</h3>${dirTbl}`;
    html += mkPlan27(k, pr);
    if (m.table) {
      const tli = Math.max(...m.table.map(r => lastIdx(r.fact)));
      const tn = tli + 1, per = n => `${n} мес. 2026`;
      const tsum = (a, n) => sum(a.slice(0, n));
      html += `<h3 class="sub-h">Сводная таблица реализации, ${ytdLabel(tn)}</h3>` + table([{ t: 'Товар' }, { t: 'Накоплено', v: true }, { t: `План ${per(tn)}`, v: true }, { t: `Факт ${per(tn)}`, v: true }, { t: 'Откл.', v: true }, { t: 'План 2026 (год)', v: true }],
        m.table.map(r => { const pl = tsum(r.plan, tn), fa = tsum(r.fact, tn), dv = fa - pl; return { cells: [esc(r.name), r.cum == null ? null : `${fmt(r.cum)} <span class="txt" style="display:inline">(${esc(r.cumLabel)})</span>`, fmt(pl), fmt(fa), `<span class="${dv < 0 ? 'bad-t' : 'good-t'}">${dv >= 0 ? '+' : ''}${fmt(dv)}</span>`, fmt(sum(r.plan))] }; }));
    }
    if (m.annual) {
      const ys = ['2022', '2023', '2024', '2025'];
      const rows = [];
      ['Нефть', 'Газ'].forEach(sec => {
        rows.push({ group: sec });
        m.annual.filter(a => a.section === sec).forEach(a => {
          const vu = Object.values(a.volume)[0]?.unit, pu = Object.values(a.price)[0]?.unit;
          const conv = vu === 'тонн' ? 1e-3 : vu === 'м3' ? 1e-6 : 1;
          const unit = vu === 'тонн' ? 'тыс. т' : vu === 'м3' ? 'млн м³' : vu;
          rows.push({ cells: [`${esc(a.dir)} · объём, ${unit}`].concat(ys.map(y => a.volume[y] ? fmt(a.volume[y].v * conv, 1) + (a.volume[y].t === 'План' ? ' <span class="sc">план</span>' : '') : null)) });
          rows.push({ cells: [`${esc(a.dir)} · цена, ${esc(pu || '')}`].concat(ys.map(y => a.price[y] ? fmt(a.price[y].v, 2) + (a.price[y].t === 'План' ? ' <span class="sc">план</span>' : '') : null)) });
        });
      });
      html += `<h3 class="sub-h">Реализация по годам и направлениям, 2022–2025</h3>` + table([{ t: 'Направление / показатель' }].concat(ys.map(y => ({ t: y, v: true }))), rows);
    }
    const src = { D: 'книга D, листы «маркетинг-нефть», «маркетинг-газ», «маркетинг-табл».', X: 'книга X, листы «маркетинг-нефть», «маркетинг-газ», «маркетинг-сера», «маркетинг-табл».', Y: 'книга Y, листы «маркетинг-нефть», «-газ», «-СУГ», «-сера», «-таб».', Z: 'книга Z, листы «маркетинг-нефть», «маркетинг-газ», «Маркетинг-таб», «доп данные».' }[k];
    html += refPanel('mk', k);
    return `<section>${html}${srcNote(src)}</section>`;
  },
  all() {
    const S2 = FIELDS.map(k => ({ k, st: mkStats(DATA.mk[k].products[0]) }));
    const cards = S2.map(({ k, st }) => `<button type="button" class="op" data-goto="${k}"><div class="op-top">${k === 'X' ? `<span class="lg op-logo"><img src="${(DATA.logos && DATA.logos.KBV) || KBV_LOGO}" alt="КМГ Кашаган Б.В." loading="lazy"></span>` : logoImg(k, 'op-logo')}<span class="op-name"><span class="dot" style="background:${FC(k)}"></span>${k === 'X' ? 'КМГК' : FS(k)}<small class="op-full"${k === 'X' ? ' style="font-size:.72em"' : ''}>${k === 'X' ? `доля КМГ в ${esc(FS(k))}` : esc(FN(k).replace(/^[^(]*\(|\)$/g, ''))}</small></span>${pill(st.r)}</div>
      <dl><dt>Нефть, факт ${ytdLabel(st.li + 1)}</dt><dd>${fmt(st.f)} тыс. т</dd><dt>План за период</dt><dd>${fmt(st.p)} тыс. т</dd>
      <dt>Ср. цена</dt><dd>${st.price == null ? '—' : fmt(st.price, 1) + ' ' + DATA.mk[k].products[0].priceUnit}</dd><dt>Направления</dt><dd>${DATA.mk[k].products[0].dirs.map(d => d.name).join(', ')}</dd></dl></button>`).join('');
    const ktk = FIELDS.filter(k => DATA.mk[k].products[0].dirs.some(d => d.name === 'КТК' && d.price && d.price.some(v => v)));
    const ktkChart = chartBox({
      title: 'Цена КТК', cats: MONTHS26, series: ktk.map(k => { const d = DATA.mk[k].products[0].dirs.find(d => d.name === 'КТК'); return { name: FS(k), color: FC(k), kind: 'line', values: d.price.map(v => v || null), unit: '$/барр.' }; }),
      zero: false, xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c)
    });
    const kv = FIELDS.filter(k => DATA.mk[k].products[0].dirs.some(d => d.name === 'КТК'));
    const ktkVol = chartBox({ title: 'Реализация через КТК', cats: MONTHS26.slice(0, MONTHS26.indexOf(LAST_COMMON()) + 1), series: kv.map(k => { const d = DATA.mk[k].products[0].dirs.find(d => d.name === 'КТК'); return { name: FS(k) + (k === 'X' ? '*' : ''), color: FC(k), values: d.fact.slice(0, MONTHS26.indexOf(LAST_COMMON()) + 1), unit: 'тыс. т' }; }), xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c),
      tipExtra: i => tipRow('Итого через КТК', fmt(sum(kv.map(k => DATA.mk[k].products[0].dirs.find(d => d.name === 'КТК').fact[i] || 0))) + ' тыс. т') });
    const ktkTot = hbars(kv.map(k => { const v = sum(DATA.mk[k].products[0].dirs.find(d => d.name === 'КТК').fact.slice(0, MONTHS26.indexOf(LAST_COMMON()) + 1).map(x => x || 0)); return { label: `<span class="dot" style="background:${FC(k)};margin-right:6px"></span>${FS(k)}${k === 'X' ? '*' : ''}`, bars: [{ v, color: FC(k), text: fmt(v) + ' тыс. т' }] }; }));
    const kShare = kv.includes('X') ? ` * ${FS('X')} — на долю КМГ Кашаган Б.В.` : '';
    const exec = hbars(S2.map(({ k, st }) => ({ label: `<span class="dot" style="background:${FC(k)};margin-right:6px"></span>${FS(k)}`, bars: [{ v: st.r, color: FC(k), text: pct(st.r) }] })), { max: Math.max(1.2, ...S2.map(x => x.st.r)) });
    return `<section>${secHead('Маркетинг · все месторождения', `Реализация нефти в 2026 году: выполнение плана и цены. Остальные продукты — во вкладке каждого месторождения.`)}<div class="ops">${cards}</div>
      <div class="grid2">${panel('Цена реализации через КТК', '$/барр.', ktkChart, 'Y в сравнение не входит: его цена указана в $/т без разбивки по направлениям.')}${panel('Выполнение плана реализации нефти', `факт / план, ${ytdLabel(S2[0].st.li + 1)}`, exec)}</div>
      <div class="grid2">${panel('Реализация нефти через КТК по месяцам', 'тыс. т', ktkVol, `Факт по месяцам 2026 года, все проекты.${kShare}`)}${panel('Через КТК с начала года', 'тыс. т', ktkTot, `Сумма за ${ytdLabel(MONTHS26.indexOf(LAST_COMMON()) + 1)}.${kShare}`)}</div>
      ${EXTRA.mkAll()}${srcNote('листы «маркетинг» каждой книги.')}</section>`;
  }
};
/* план реализации 2027 (по месяцам) и 2028–2031 (по годам) */
function mkPlan27(k, pr) {
  const P = pr.plan27; if (!P || !P.dirs.length) return '';
  const M = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`), u = pr.unit, multi = P.dirs.length > 1;
  const yrs = ['2027'].concat([...new Set(P.dirs.flatMap(d => Object.keys(d.y)))].sort());
  const yv = (d, y) => y === '2027' ? sum(d.m.map(v => v || 0)) : (d.y[y] ?? null);
  const plan26 = sum(pr.dirs.map(d => sum(d.plan.map(v => v || 0))));
  const col = (j, d) => multi ? PAL[Math.max(0, pr.dirs.findIndex(x => x.name === d.name))] || PAL[j] : FC(k);
  const mon = chartBox({ title: 'План реализации 2027', cats: M, labels: !multi, series: P.dirs.map((d, j) => ({ name: d.name, color: col(j, d), values: d.m, unit: u, stack: 's' })), xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c),
    tipExtra: i => multi ? tipRow('Итого', fmt(sum(P.dirs.map(d => d.m[i] || 0))) + ' ' + u) : '' });
  const cats = ['2026'].concat(yrs);
  const ann = chartBox({ title: 'План реализации по годам', cats, series: [{ name: 'План 2026', color: 'var(--c8)', hatch: true, values: cats.map(y => y === '2026' ? plan26 : null), unit: u, stack: 's' }].concat(P.dirs.map((d, j) => ({ name: d.name, color: col(j, d), values: cats.map(y => y === '2026' ? null : yv(d, y)), unit: u, stack: 's' }))),
    tipExtra: i => cats[i] !== '2026' && multi ? tipRow('Итого', fmt(sum(P.dirs.map(d => yv(d, cats[i]) || 0))) + ' ' + u) : '' });
  const tbl = table([{ t: 'Направление' }].concat(yrs.map(y => ({ t: y === '2027' ? '2027 план' : `${y} БП`, v: true }))),
    P.dirs.map(d => ({ cells: [esc(d.name)].concat(yrs.map(y => fmt(yv(d, y), 0))) })).concat(multi ? [{ cls: 'tot', cells: ['Итого'].concat(yrs.map(y => fmt(sum(P.dirs.map(d => yv(d, y) || 0)), 0))) }] : []));
  return `<h3 class="sub-h" data-nav="План реализации 2027–2031">${esc(pr.name)}: план реализации 2027–2031</h3><div class="grid2">${panel(`План на 2027 год по месяцам`, u, mon, multi ? 'По направлениям реализации.' : '')}${panel('План по годам', u, ann, '2026 — текущий годовой план (заштриховано), 2027 — план по месяцам, 2028–2031 — бизнес-план.')}</div><div style="margin-top:16px">${tbl}</div><p class="note">${esc(u)}</p>`;
}
function lowPlanNote() {
  const L = FIELDS.map(k => { const s = DATA.prod[k].mon.oil, ap = avg(s.plan.slice(12)); const ms = MONTHS26.filter((m, i) => s.plan[12 + i] && s.plan[12 + i] <= ap * 0.3 && m <= DATA.prod[k].last); return ms.length ? `${FS(k)}: ${ms.map(m => MNF[+m.slice(5) - 1]).join(', ')}` : ''; }).filter(Boolean);
  return L.length ? `Месяцы с аномально низким планом (капремонт или перенос работ — ${L.join('; ')} 2026) не показаны: отношение факта к плану там не информативно.` : '';
}
const MONTHS26 = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);

/* ============================================================
   ЭНЕРГЕТИКА
   ============================================================ */
function enSummary(k) {
  const e = DATA.en[k];
  if (k === 'D') { const cap = sum(e.units.map(u => u.cap)); const a = e.annual[e.annual.length - 1]; return { cap, out: a.gen, label: String(a.y) }; }
  if (k === 'X') { const cap = sum(e.gen.map(u => u.cap)); return { cap, out: sum(e.gen.map(u => u.winter)), label: 'зима', out2: sum(e.gen.map(u => u.summer)) }; }
  if (k === 'Y') { const li = e.months.length - 1; return { cap: sum(e.plants.map(p => e.byPlant[p].cap[li])), out: sum(e.plants.map(p => e.byPlant[p].gen[li])), label: mLong(e.lastMonth) }; }
  if (k === 'Z') { return { cap: sum(e.units.map(u => u.cap)), out: sum(e.units.map(u => u.fact)), label: 'факт' }; }
}



/* --- подразделы: кнопки быстрого перехода по подзаголовкам блоков --- */
function buildSubnav(main) {
  const sec = main.querySelector('section'); if (!sec) return;
  let hs = [...sec.querySelectorAll('.sub-h')].filter(h => !h.closest('.panel'));
  if (hs.length < 2) {                      // нет подзаголовков — переход по названиям панелей
    hs = [...sec.querySelectorAll('.panel .chart-head > h3, .pf-yr')].filter(h => !h.closest('.panel .panel') && h.textContent.trim());
    hs.forEach(h => h.classList.add('sub-anchor'));
    if (hs.length < 3 && !(S.tab === 'mk' && MAP_HTML)) return;
  }
  const mapBtn = S.tab === 'mk' && MAP_HTML ? '<button type="button" data-go="mapSec">Карта месторождений и маршрутов</button>' : '';
  const lab = h => { const t = h.dataset.nav || h.textContent.replace(/\s+/g, ' ').split(',')[0].trim(); return t.length > 42 ? t.slice(0, 40) + '…' : t; };
  hs.forEach((h, i) => h.id = 'sub-' + i);
  const nav = document.createElement('nav'); nav.className = 'subnav'; nav.setAttribute('aria-label', 'Подразделы');
  nav.innerHTML = `<div class="subnav-in"><button type="button" data-go="top" class="on">В начало</button>${hs.map((h, i) => `<button type="button" data-go="sub-${i}">${esc(lab(h))}</button>`).join('')}${mapBtn}</div>`;
  const head = sec.querySelector('.sec-head'); (head || sec.firstChild).after(nav);
  setNavH(); spySubnav();
}
function setNavH() { const n = document.querySelector('nav.disc'); if (n) document.documentElement.style.setProperty('--navH', n.offsetHeight + 'px'); }
function spySubnav() {
  const nav = document.querySelector('.subnav'); if (!nav) return;
  const off = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--navH')) || 0) + nav.offsetHeight + 24;
  const hs = [...document.querySelectorAll('#main .sub-h[id], #main .sub-anchor[id], #mapSec:not([hidden])')];
  let cur = 'top'; hs.forEach(h => { if (h.getBoundingClientRect().top - off <= 0) cur = h.id; });
  nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.go === cur));
  const on = nav.querySelector('button.on'); if (on && nav.dataset.cur !== cur) { nav.dataset.cur = cur; const sc = nav.querySelector('.subnav-in'); sc.scrollTo({ left: on.offsetLeft - sc.clientWidth / 2 + on.offsetWidth / 2, behavior: 'smooth' }); }
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.subnav button'); if (!b) return;
  if (b.dataset.go === 'top') { const sec = document.querySelector('#main section'); window.scrollTo({ top: sec ? sec.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--navH')) || 0) - 8 : 0, behavior: 'smooth' }); return; }
  const h = document.getElementById(b.dataset.go); if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
addEventListener('scroll', () => requestAnimationFrame(spySubnav), { passive: true });
addEventListener('resize', setNavH);

/* --- электроэнергетика: потребители, примечания, однолинейная схема --- */
const enCons = (e, c) => e.consCodes && e.consCodes[c] ? `${c} (${e.consCodes[c]})` : c;
const enNote = (e, name) => (e.notes || []).find(n => (n.units || []).includes(name));
function enSld(e, cfg = {}) {
  const S = e.sld; if (!S) return '';
  const per = cfg.period || mLong(e.lastMonth);
  const U = {}; (cfg.units || e.unitsLast || []).forEach(u => U[u.name] = u);
  const g = [], Z2 = [];
  const T = (x, y, t, cls = '', anchor = 'middle') => `<text x="${x}" y="${y}" class="sl-t ${cls}" text-anchor="${anchor}">${esc(t)}</text>`;
  (S.zones || []).forEach(z => { const lx = z.lx != null ? z.lx : z.x + 12, ly = z.ly != null ? z.ly : z.y + 24, la = z.la || 'start'; g.push(`<g class="sl-zone" style="--z:${z.color}"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="6"/></g>`); Z2.push(T(lx, ly, z.label, 'sl-zl' + (z.cls ? ' ' + z.cls : ''), la) + (z.sub ? T(lx, ly + (z.cls ? 14 : 16), z.sub, 'sl-zs', la) : '')); });
  (S.boxes || []).forEach(b => g.push(`<rect class="sl-box" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="4"/>${b.label ? T(b.lx != null ? b.lx : b.x + b.w / 2, b.ly != null ? b.ly : b.y + b.h + 15, b.label, 'sl-bl') : ''}`));
  (S.lines || []).forEach(l => g.push(`<polyline class="sl-ln${l.kv ? ' kv' + l.kv : ''}" points="${l.p.map(q => q.join(',')).join(' ')}"/>${l.label ? T(l.lx, l.ly, l.label, 'sl-ll', l.la || 'start') : ''}`));
  (S.buses || []).forEach(b => g.push(`<line class="sl-bus" x1="${b.x1}" y1="${b.y}" x2="${b.x2}" y2="${b.y}"/>${b.label ? T(b.lx != null ? b.lx : b.x1, b.y - 6, b.label, 'sl-ll', 'start') : ''}`));
  (S.brk || []).forEach(b => g.push(`<rect class="sl-brk" x="${b[0] - 7}" y="${b[1] - 7}" width="14" height="14" rx="2"/>`));
  (S.tr || []).forEach(t => g.push(`<g class="sl-tr"><circle cx="${t[0]}" cy="${t[1] - 6}" r="8"/><circle cx="${t[0]}" cy="${t[1] + 6}" r="8"/></g>${t[2] ? T(t[0] + (t[3] || 12), t[1] + 4, t[2], 'sl-ll', (t[3] || 12) < 0 ? 'end' : 'start') : ''}`));
  (S.loads || []).forEach(l => g.push(`<line class="sl-ln" x1="${l.x}" y1="${l.y1}" x2="${l.x}" y2="${l.y2 - 8}"/><path class="sl-arw" d="M${l.x - 6},${l.y2 - 10} L${l.x + 6},${l.y2 - 10} L${l.x},${l.y2} Z"/>${(l.label || '').split('\n').map((t, i) => T(l.x, l.y2 + 14 + i * 13, t, 'sl-ld')).join('')}`));
  (S.gens || []).forEach(q => {
    const u = U[q.id] || {}, n = enNote(e, q.id);
    const st = cfg.noFact ? 'na' : n ? n.status : (u.fact ? 'on' : 'off');
    const tip = `<b>${esc(q.id)}</b>${esc(u.site || u.type || '')}${u.plant ? ' · ' + esc(u.plant) : ''}<br>Уст. мощность: ${u.cap != null ? fmt(u.cap, 1) + ' МВт' : '—'}${q.np ? ` (на схеме ${esc(q.np)})` : ''}${cfg.noFact ? '' : `<br>Факт, ${esc(per)}: ${u.fact != null ? fmt(u.fact, 1) + ' МВт·ч' : 'не работал'}${u.cap && u.fact != null ? `<br>Загрузка: ${pct((u.fact || 0) / u.cap, 0)}` : ''}`}${n ? `<br><i>${esc(n.t)}</i>` : ''}`;
    g.push(`<g class="sl-gen ${st}${cfg.focus && u.plant !== cfg.focus ? ' dim' : ''}" tabindex="0" data-tip="${esc(tip)}"><circle cx="${q.x}" cy="${q.y}" r="17"/><path d="M${q.x - 9},${q.y} q4.5,-8 9,0 t9,0"/>${st === 'fault' || st === 'out' ? `<path class="sl-x" d="M${q.x - 11},${q.y - 11} L${q.x + 11},${q.y + 11} M${q.x + 11},${q.y - 11} L${q.x - 11},${q.y + 11}"/>` : ''}${T(q.x, q.y - 24, q.label || q.id.replace(/^ТГ-/, ''), 'sl-gl')}${u.fact != null ? T(q.x + 22, q.y + 4, u.fact ? fmt(u.fact, 0) : '0', 'sl-gv', 'start') : ''}</g>`);
  });
  (S.texts || []).forEach(t => g.push(T(t[0], t[1], t[2], t[3] || 'sl-ll', t[4] || 'middle')));
  g.push(...Z2);
  const leg = cfg.noFact ? `<div class="sl-leg"><span><i></i>газотурбинный генератор</span>${cfg.legNote ? `<span class="sl-legn">${esc(cfg.legNote)}</span>` : ''}</div>`
    : `<div class="sl-leg"><span><i class="on"></i>в работе</span><span><i class="off"></i>${esc(cfg.offLabel || 'остановлен')}</span>${cfg.short ? '' : '<span><i class="out"></i>выведен из эксплуатации</span><span><i class="fault"></i>выведен из строя (авария)</span>'}<span class="sl-legn">Число справа от генератора — выработка, МВт·ч, ${esc(per)}</span></div>`;
  return `<div class="sl-wrap"><div class="sl-scroll"><svg class="sl" viewBox="${cfg.clip ? cfg.clip[0] : 0} 0 ${cfg.clip ? cfg.clip[1] - cfg.clip[0] : S.w} ${S.h}"${cfg.clip ? ` style="width:${Math.min(100, (cfg.clip[1] - cfg.clip[0]) / S.w * 160).toFixed(1)}%;min-width:${Math.round(900 * (cfg.clip[1] - cfg.clip[0]) / S.w)}px;margin:0 auto"` : ''} role="img" aria-label="Однолинейная схема электроснабжения">${g.join('')}</svg></div>${leg}<div class="tip sl-tip"></div></div>`;
}
function enSldBind(root) {
  root.querySelectorAll('.sl-wrap').forEach(w => {
    const tip = w.querySelector('.sl-tip');
    const show = (el, ev) => { tip.innerHTML = el.dataset.tip; tip.style.opacity = 1; const r = w.getBoundingClientRect(), b = el.getBoundingClientRect(); let x = b.left - r.left + b.width / 2 + 14, y = b.top - r.top - 10; if (x + tip.offsetWidth > r.width) x = b.left - r.left - tip.offsetWidth - 14; tip.style.transform = `translate(${Math.max(0, x)}px,${Math.max(0, y)}px)`; };
    w.querySelectorAll('.sl-gen').forEach(el => { el.addEventListener('mouseenter', ev => show(el, ev)); el.addEventListener('focus', ev => show(el, ev)); el.addEventListener('mouseleave', () => tip.style.opacity = 0); el.addEventListener('blur', () => tip.style.opacity = 0); });
  });
  root.querySelectorAll('.en-map img, .geo-img img').forEach(img => img.addEventListener('click', () => {
    const m = document.createElement('div'); m.className = 'en-lb'; m.innerHTML = `<img src="${img.src}" alt=""><button type="button" aria-label="Закрыть">×</button>`;
    const close = () => m.remove(); m.addEventListener('click', close); document.addEventListener('keydown', function k(ev) { if (ev.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    document.body.appendChild(m);
  }));
}

RENDER.en = {
  field(k) {
    const e = DATA.en[k];
    let html = '';
    if (k === 'D') {
      const cap = sum(e.units.map(u => u.cap)); const a = e.annual[e.annual.length - 1];
      html += kpis([{ l: 'Установленная мощность', v: fmt(cap, 1), u: 'МВт', s: `${e.units.length} × ${fmt(e.units[0].cap, 1)} МВт, ${esc(e.units[0].type)}` },
      { l: `Генерация, ${a.y}`, v: fmt(a.gen, 2), u: 'МВт·ч',  s: `загрузка ${pct(a.gen / cap, 0)} от установленной` },
      { l: `Потребление, ${a.y}`, v: fmt(a.cons, 2), u: 'МВт·ч' }, { l: `Резерв свободной мощности, ${a.y}`, v: fmt(a.res, 2), u: 'МВт·ч' }]);
      const yrs = e.annual.map(a => String(a.y));
      html += `<div class="grid2">${panel('Генерация: выработка и свободный резерв', 'МВт·ч; уст. мощность — МВт', chartBox({
        title: 'Генерация', cats: yrs,
        series: [{ name: 'Выработка', color: FC(k), values: e.annual.map(a => a.gen), unit: 'МВт·ч', stack: 'g' }, { name: 'Резерв свободной мощности', color: FC(k), hatch: true, values: e.annual.map(a => a.res), unit: 'МВт·ч', stack: 'g' }],
        refs: [{ v: cap, label: `Установленная ${fmt(cap, 0)} МВт` }], yMax: cap * 1.1,
        tipExtra: i => `<div class="r"><span>Загрузка</span><span>${pct(e.annual[i].gen / cap, 0)}</span></div>`
      }), 'Выработка ГТГ плюс резерв свободной мощности. Пунктир — установленная мощность.')}
      ${panel('Потребление электроэнергии', 'МВт·ч', chartBox({
        title: 'Потребление', cats: yrs,
        series: [{ name: 'Потребление', color: 'var(--c7)', values: e.annual.map(a => a.cons), unit: 'МВт·ч' }]
      }), 'Потребление совпадает с выработкой во все годы: месторождение потребляет всю собственную генерацию.')}</div>
      <h3 class="sub-h">Газотурбинные генераторы</h3>${table([{ t: 'ГТГ' }, { t: 'Тип' }, { t: 'Уст. мощность, МВт', v: true }], e.units.map(u => ({ cells: [esc(u.name), esc(u.type), fmt(u.cap, 1)] })).concat([{ cls: 'tot', cells: ['Итого', '', fmt(cap, 1)] }]))}`;
      if (e.sld) html += `<h3 class="sub-h" data-nav="Упрощенная однолинейная схема">Упрощенная однолинейная схема электроснабжения ${esc(FS(k))}</h3><div class="panel">${enSld(e, { units: e.units, period: String(a.y), noFact: true, legNote: 'Выработка по отдельным ГТГ не учитывается — только по месторождению в целом.' })}<p class="note">Схема построена по составу генерации и потребления; номинальные напряжения и распределительная сеть не показаны. Наведите на генератор, чтобы увидеть тип и мощность.</p></div>`;
    }
    if (k === 'X') {
      const SITES = ['Наземная часть', 'Морская часть'];
      const part = SITES.includes(sub('xPart')) ? sub('xPart') : 'all';
      const cnt = {}; const labAll = e.gen.map(u => { cnt[u.name] = (cnt[u.name] || 0) + 1; return `${u.name} №${cnt[u.name]}`; });
      const gi = e.gen.map((u, i) => i).filter(i => part === 'all' || e.gen[i].site === part);
      const G = gi.map(i => e.gen[i]), lab = gi.map(i => labAll[i]);
      const CS = e.cons.filter(c => part === 'all' || c.site === part);
      const cap = sum(G.map(u => u.cap)), w = sum(G.map(u => u.winter)), su = sum(G.map(u => u.summer)), cons = sum(CS.map(c => c.cap));
      html += `<div class="obj-sel"><span class="obj-sel-l">Выберите объект</span>${seg('xPart', [{ v: 'all', t: 'Все объекты' }, { v: 'Морская часть', t: 'Морская часть' }, { v: 'Наземная часть', t: 'Наземная часть' }], part, '')}</div>`;
      html += kpis([{ l: 'Установленная мощность генерации', v: fmt(cap, 1), u: 'МВт', s: `${G.length} агрегатов, ${part === 'all' ? 'наземная и морская части' : part.toLowerCase()}` },
      { l: 'Фактическая выработка, зима', v: fmt(w, 1), u: 'МВт·ч', s: `загрузка ${pct(w / cap, 0)}` }, { l: 'Фактическая выработка, лето', v: fmt(su, 1), u: 'МВт·ч', s: `загрузка ${pct(su / cap, 0)}` }]);
      html += `<div class="grid2">${panel('Генерирующие агрегаты', 'МВт·ч; уст. мощность — МВт', chartBox({
        title: 'Генерация', cats: lab,
        series: [{ name: 'Установленная', color: 'var(--c8)', hatch: true, values: G.map(u => u.cap), unit: 'МВт' }, { name: 'Факт, зима', color: FC(k), values: G.map(u => u.winter), unit: 'МВт·ч' }, { name: 'Факт, лето', color: 'var(--c1)', values: G.map(u => u.summer), unit: 'МВт·ч' }],
        tipTitle: (c, i) => `${G[i].site} · ${c}`
      }), 'Пустые значения — агрегат в этом сезоне не работал.')}
      ${panel('Потребители', 'уст. мощность, МВт', SITES.filter(st => part === 'all' || st === part).map(site => `<p class="eyebrow" style="margin:6px 0 8px">${site}</p>` + hbars(CS.filter(c => c.site === site).sort((a, b) => (b.cap || 0) - (a.cap || 0)).map(c => ({ label: esc(c.name), bars: [{ v: c.cap, color: FC(k), text: c.cap == null ? '—' : fmt(c.cap, 2) }] })), { max: Math.max(...CS.map(c => c.cap || 0)) })).join('<div style="height:12px"></div>'))}</div>
      <h3 class="sub-h">Генерация по агрегатам</h3>` + table([{ t: 'Часть' }, { t: 'Агрегат' }, { t: 'Уст. мощность, МВт', v: true }, { t: 'Факт зима, МВт·ч', v: true }, { t: 'Факт лето, МВт·ч', v: true }, { t: 'Резервная мощность, МВт', v: true }],
        G.map((u, i) => ({ cells: [esc(u.site), esc(lab[i]), fmt(u.cap, 2), u.winter == null ? null : fmt(u.winter, 2), u.summer == null ? null : fmt(u.summer, 2), fmt(u.reserve, 2)] })).concat([{ cls: 'tot', cells: ['Итого', '', fmt(cap, 1), fmt(w, 1), fmt(su, 1), ''] }]));
      if (e.sld) {
        const sea = sub('xSeason', 'winter') === 'summer' ? 'summer' : 'winter';
        const us = e.gen.map((u, i) => ({ name: labAll[i], cap: u.cap, fact: u[sea], site: u.site }));
        const clip = part === 'Наземная часть' ? [0, 784] : part === 'Морская часть' ? [784, 1200] : null;
        html += `<div class="sub-h-row"><h3 class="sub-h" data-nav="Упрощенная однолинейная схема">Упрощенная однолинейная схема электроснабжения ${esc(FS(k))}${part === 'all' ? '' : ', ' + part.toLowerCase()}</h3>${seg('xSeason', [{ v: 'winter', t: 'Зима' }, { v: 'summer', t: 'Лето' }], sea)}</div><div class="panel">${enSld(e, { units: us, clip, period: sea === 'winter' ? 'зимний режим' : 'летний режим', offLabel: 'не работал в этом режиме', short: true })}<p class="note">Схема построена по составу генерации и потребителей; номинальные напряжения, трансформаторы${part === 'all' ? ' и связи между наземной и морской частями' : ''} не показаны. Под потребителями — установленная мощность. ГТГ — газотурбинный генератор; ПТГ — паротурбинный генератор.</p></div>`;
      }
    }
    if (k === 'Y') {
      const li = e.months.length - 1;
      const plant = e.plants.includes(sub('yPlant')) ? sub('yPlant') : 'all';
      const PL = plant === 'all' ? e.plants : [plant];
      const CMAP = { 'КТЛ': ['КТЛ'], 'ЗВП': ['ЗВП', 'ЗСГВП'], 'ЗТП': ['ЗТП', 'ЗСГТП'] };
      const CJ = e.cons.cols.map((c, j) => j).filter(j => plant === 'all' || (CMAP[plant] || []).includes(e.cons.cols[j]));
      const UL = e.unitsLast.filter(u => plant === 'all' || u.plant === plant);
      const pick = key => e.months.map((_, i) => sum(PL.map(p => e.byPlant[p][key][i])));
      const cap = pick('cap'), gen = pick('gen');
      const consTot = e.cons.rows.map(r => sum(CJ.map(j => r.v[j])));
      const genLast = gen[li], capLast = cap[li], cLast = consTot[consTot.length - 1];
      const lbl = plant === 'all' ? 'все объекты' : plant;
      html += `<div class="obj-sel"><span class="obj-sel-l">Выберите объект</span>${seg('yPlant', [{ v: 'all', t: 'Все объекты' }].concat(e.plants.map(p => ({ v: p, t: p }))), plant, '')}</div>`;
      html += kpis([{ l: 'Установленная мощность', v: fmt(capLast, 0), u: 'МВт', s: plant === 'all' ? `${UL.length} газотурбинных генераторов на ${e.plants.length} заводах` : `${UL.length} газотурбинных генераторов, ${plant}` },
      { l: 'Фактическая выработка', v: fmt(genLast, 1), u: 'МВт·ч', s: `загрузка ${pct(genLast / capLast, 0)}` },
      { l: `Потребление (${lbl})`, v: fmt(cLast, 1), u: 'МВт·ч', s: `баланс выработки и потребления: ${(genLast - cLast >= 0 ? '+' : '') + fmt(genLast - cLast, 1)} МВт·ч` },
      { l: 'Средняя загрузка за период', v: pct(sum(gen) / sum(cap)), s: `${mLabel(e.months[0])} – ${mLabel(e.lastMonth)}` }]);
      html += `<h3 class="sub-h">Генерация и потребление</h3><div class="grid2">${panel('Генерация: выработка', 'МВт·ч; уст. мощность — МВт', chartBox({
        title: 'Выработка', cats: e.months,
        series: [{ name: 'Установленная мощность', color: 'var(--c8)', hatch: true, values: cap, unit: 'МВт', stack: 'cap' }, { name: 'Фактическая выработка', color: FC(k), values: gen, unit: 'МВт·ч', stack: 'gen' }],
        xFmt: c => mLabel(c), tipTitle: c => mLong(c), tipExtra: i => cap[i] ? `<div class="r"><span>Загрузка</span><span>${pct(gen[i] / cap[i], 0)}</span></div>` : ''
      }), plant === 'all' ? 'Сумма по газотурбинным генераторам всех заводов.' : `Сумма по газотурбинным генераторам завода ${plant}.`)}
      ${panel('Потребление электроэнергии по объектам', 'МВт·ч', chartBox({
          title: 'Потребление', cats: e.cons.rows.map(r => r.m),
          series: CJ.map(j => ({ name: enCons(e, e.cons.cols[j]), color: PAL[j], values: e.cons.rows.map(r => r.v[j]), unit: 'МВт·ч', stack: 's' })),
          xFmt: c => mLabel(c), tipTitle: c => mLong(c), tipExtra: i => `<div class="r"><span>Всего</span><span>${fmt(consTot[i], 1)} МВт·ч</span></div>`
        }), plant === 'all' ? '' : `Потребители завода ${plant}: ${CJ.map(j => enCons(e, e.cons.cols[j])).join(', ')}. Промысловые объекты показаны только в режиме «Все объекты».`)}</div>`;
      const cm = e.cons.rows.map(r => r.m), mm = e.months.filter(m => cm.includes(m));
      const selM = mm.includes(sub('enMonth')) ? sub('enMonth') : e.lastMonth, mi = e.months.indexOf(selM);
      const isLast = selM === e.lastMonth;
      const UMAP = Object.assign({}, e.unitsByMonth || {}, { [e.lastMonth]: e.unitsLast }), uMonths = Object.keys(UMAP).sort();
      const hasU = !!UMAP[selM], uM = hasU ? selM : e.lastMonth, UMs = UMAP[uM].filter(u => plant === 'all' || u.plant === plant);
      const uOnly = uMonths.map(m => mLong(m)).join(' и ');
      const siteOf = { 'КТЛ': 'ГТС-1 + ГТС-2', 'ЗВП': 'ГТС-3', 'ЗТП': 'ГТС-4' };
      const bySite = hasU
        ? [...new Set(UMs.map(u => u.site))].map(st => { const us = UMs.filter(u => u.site === st); return { st, plant: us[0].plant, cap: sum(us.map(u => u.cap)), fact: sum(us.map(u => u.fact)) }; })
        : PL.map(p => ({ st: siteOf[p] || p, plant: p, cap: e.byPlant[p].cap[mi], fact: e.byPlant[p].gen[mi] }));
      const genM = gen[mi];
      const cRow = e.cons.rows.find(r => r.m === selM);
      const cSum = cRow ? sum(CJ.map(j => cRow.v[j])) : 0;
      const mk = u => { const n = enNote(e, u.name); return u.name + (n ? n.mark : ''); };
      const mSel = `<label class="ysel"><span>Месяц</span><select data-sel="enMonth">${mm.slice().reverse().map(m => `<option value="${m}"${m === selM ? ' selected' : ''}>${mLong(m)}</option>`).join('')}</select></label>`;
      html += `<div class="sub-h-row"><h3 class="sub-h">Выработка по ГТС, ${mLong(selM)}</h3>${mSel}</div><div class="grid2">${panel('Выработка по газотурбинным станциям', 'МВт·ч; уст. мощность — МВт', chartBox({
        title: 'ГТС', cats: bySite.map(x => x.st),
        series: [{ name: 'Установленная мощность', color: 'var(--c8)', hatch: true, values: bySite.map(x => x.cap), unit: 'МВт' }, { name: 'Фактическая выработка', color: FC(k), values: bySite.map(x => x.fact), unit: 'МВт·ч' }],
        tipTitle: (c, i) => `${c} · ${bySite[i].plant}`, tipExtra: i => bySite[i].cap ? `<div class="r"><span>Загрузка</span><span>${pct(bySite[i].fact / bySite[i].cap, 0)}</span></div>` : ''
      }), hasU ? bySite.map(x => `${x.st} — ${x.plant}`).join('; ') + '.' : (PL.includes('КТЛ') ? `ГТС-1 и ГТС-2 (оба — КТЛ) показаны вместе: раздельные данные по ним есть только за ${uOnly}.` : bySite.map(x => `${x.st} — ${x.plant}`).join('; ') + '.'))}
      ${panel(`Нагрузка по потребителям, ${mLong(selM)}`, 'МВт·ч', cRow ? donut(CJ.map(j => ({ label: enCons(e, e.cons.cols[j]), v: cRow.v[j], color: PAL[j], text: `${fmt(cRow.v[j], 1)} МВт·ч` })), { v: fmt(cSum, 1), l: 'МВт·ч всего' }) : '<div class="empty-note">Нет данных за этот месяц</div>', cRow ? `Выработка ${fmt(genM, 1)} МВт·ч, потребление ${fmt(cSum, 1)} МВт·ч; баланс ${(genM - cSum >= 0 ? '+' : '') + fmt(genM - cSum, 1)} МВт·ч.` : '')}</div>`;
      const NT = (e.notes || []).filter(n => UMs.some(u => enNote(e, u.name) === n));
      html += `<h3 class="sub-h" data-nav="Газотурбинные генераторы">Газотурбинные генераторы ${esc(UMs[0].name)} … ${esc(UMs[UMs.length - 1].name)}, ${mLong(uM)}</h3>`;
      html += panel(`Выработка газотурбинных генераторов`, 'МВт·ч; уст. мощность — МВт', chartBox({
        title: 'ТГ', cats: UMs.map(mk),
        series: [{ name: 'Установленная мощность', color: 'var(--c8)', hatch: true, values: UMs.map(u => u.cap), unit: 'МВт' }, { name: 'Фактическая выработка', color: FC(k), values: UMs.map(u => u.fact), unit: 'МВт·ч' }],
        tipTitle: (c, i) => `${UMs[i].name} · ${UMs[i].site}`, tipExtra: i => { const n = enNote(e, UMs[i].name); return (UMs[i].cap ? `<div class="r"><span>Загрузка</span><span>${pct(UMs[i].fact / UMs[i].cap, 0)}</span></div>` : '') + (n ? `<div style="max-width:240px;white-space:normal;margin-top:4px">${esc(n.t)}</div>` : ''); }
      }), NT.map(n => `${n.mark} ${esc(n.t)}`).join('<br>') + (hasU ? '' : `${NT.length ? '<br>' : ''}По отдельным газотурбинным генераторам данные есть только за ${uOnly}; показан ${mLong(uM)}.`));
      html += '<div style="margin-top:16px"></div>' + table([{ t: 'Объект' }, { t: 'Участок' }, { t: 'ГТГ' }, { t: 'Уст. мощность, МВт', v: true }, { t: 'Факт, МВт·ч', v: true }, { t: 'Загрузка', v: true }, { t: 'Состояние' }],
        UMs.map(u => { const n = enNote(e, u.name); return { cells: [esc(u.plant), esc(u.site), esc(u.name) + (n ? `<sup class="en-mk">${n.mark}</sup>` : ''), fmt(u.cap, 2), fmt(u.fact, 1), pct(u.fact / u.cap, 0), n ? `<span class="pill ${n.status === 'fault' ? 'bad' : 'neutral'}">${n.status === 'fault' ? 'авария' : 'выведен'}</span>` : u.fact ? '<span class="pill good">в работе</span>' : '<span class="pill neutral">остановлен</span>'] }; }));
      html += `<p class="note">Помесячные данные по газотурбинным генераторам (${e.rawRows} записей) сведены по заводам.</p>`;
      if (e.sld) html += `<h3 class="sub-h" data-nav="Упрощенная однолинейная схема">Упрощенная однолинейная схема электроснабжения объектов ${esc(FS(k))}</h3><div class="panel">${enSld(e, { focus: plant === 'all' ? null : plant })}<p class="note">${plant === 'all' ? '' : `Генераторы завода ${plant} выделены, остальные приглушены. `}Наведите на генератор, чтобы увидеть мощность, выработку и состояние. ВЛ — воздушная линия; ГТС — газотурбинная станция.</p></div>`;
    }
    if (k === 'Z') {
      const cap = sum(e.units.map(u => u.cap)), f = sum(e.units.map(u => u.fact));
      const R = e.mon.rows, C = e.mon.cols;
      const genIdx = C.map((c, i) => c.startsWith('ГТГ') ? i : -1).filter(i => i >= 0);
      const expIdx = C.map((c, i) => c.startsWith('Экспорт') ? i : -1).filter(i => i >= 0);
      const conIdx = C.map((c, i) => !genIdx.includes(i) && !expIdx.includes(i) ? i : -1).filter(i => i >= 0);
      html += kpis([{ l: 'Установленная мощность', v: fmt(cap, 1), u: 'МВт', s: `${e.units.length} ГТГ, ${esc(e.units[0].type)}` }, { l: 'Фактическая выработка', v: fmt(f, 1), u: 'МВт·ч', s: `загрузка ${pct(f / cap, 0)}` },
      { l: `Средняя выработка, ${mLabel(R[0].m)}–${mLabel(R[R.length - 1].m)}`, v: fmt(avg(R.map(r => sum(genIdx.map(i => r.v[i])))), 1), u: 'МВт·ч' },
      { l: 'Средний экспорт электроэнергии', v: fmt(avg(R.map(r => sum(expIdx.map(i => r.v[i])))), 1), u: 'МВт·ч', s: C.filter((c, i) => expIdx.includes(i)).map(c => c.replace('Экспорт ', '')).join(', ') }]);
      const cats = R.map(r => r.m);
      const tot = idx => R.map(r => sum(idx.map(i => r.v[i])));
      const G = tot(genIdx), U = tot(conIdx), X = tot(expIdx);
      const opt = extra => Object.assign({ cats, xFmt: c => mLabel(c), tipTitle: c => mLong(c) }, extra);
      html += `<h3 class="sub-h">Генерация</h3><div class="grid2">${panel('Выработка по ГТГ', 'МВт·ч; уст. мощность — МВт', chartBox(opt({
        title: 'Выработка', series: genIdx.map((i, j) => ({ name: C[i], color: PAL[j], values: R.map(r => r.v[i]), unit: 'МВт·ч', stack: 's' })),
        refs: [{ v: cap, label: `Установленная ${fmt(cap, 0)} МВт` }], yMax: cap * 1.08,
        tipExtra: i => `<div class="r"><span>Всего</span><span>${fmt(G[i], 1)} МВт·ч</span></div>`
      })), 'Данные есть за январь–апрель 2023.')}
      ${panel('Газотурбинные генераторы: мощность и выработка', 'МВт·ч; уст. мощность — МВт', chartBox({
          title: 'ГТГ', cats: e.units.map(u => u.name),
          series: [{ name: 'Установленная', color: 'var(--c8)', hatch: true, values: e.units.map(u => u.cap), unit: 'МВт' }, { name: 'Фактическая выработка', color: FC(k), values: e.units.map(u => u.fact), unit: 'МВт·ч' }],
          tipExtra: i => `<div class="r"><span>Загрузка</span><span>${pct(e.units[i].fact / e.units[i].cap, 0)}</span></div>`
        }))}</div>
      <h3 class="sub-h">Потребление и экспорт</h3><div class="grid2">${panel('Потребление по объектам', 'МВт·ч', chartBox(opt({
        title: 'Потребление', series: conIdx.map((i, j) => ({ name: C[i], color: ['var(--c7)', 'var(--c6)', 'var(--c5)', 'var(--c4)', 'var(--c1)'][j], values: R.map(r => r.v[i]), unit: 'МВт·ч', stack: 's' })),
        tipExtra: i => `<div class="r"><span>Всего</span><span>${fmt(U[i], 1)} МВт·ч</span></div>`
      })), 'Собственные нужды: КПК, УКПГ-2, УКПГ-3, промысловые объекты и прочие.')}
      ${panel('Экспорт электроэнергии', 'МВт·ч', chartBox(opt({
          title: 'Экспорт', series: expIdx.map((i, j) => ({ name: C[i].replace('Экспорт ', ''), color: ['var(--c2)', 'var(--c3)'][j], values: R.map(r => r.v[i]), unit: 'МВт·ч', stack: 's' })),
          tipExtra: i => `<div class="r"><span>Всего</span><span>${fmt(X[i], 1)} МВт·ч</span></div>`
        })), 'Поставки внешним потребителям.')}</div>
      <h3 class="sub-h">Баланс по месяцам</h3>${table([{ t: 'Месяц' }, { t: 'Выработка, МВт·ч', v: true }, { t: 'Потребление, МВт·ч', v: true }, { t: 'Экспорт, МВт·ч', v: true }, { t: 'Выработка − (потребление + экспорт)', v: true }],
        R.map((r, i) => ({ cells: [mLong(r.m), fmt(G[i], 1), fmt(U[i], 1), fmt(X[i], 1), fmt(Math.abs(G[i] - U[i] - X[i]) < 0.05 ? 0 : G[i] - U[i] - X[i], 1)] })))}
      <p class="note">Значения — МВт·ч в час (среднечасовая выработка за месяц). В январе–феврале выработка полностью распределена между потреблением и экспортом. В марте–апреле около 15–16 МВт·ч выработки не отнесены ни к потреблению, ни к экспорту.</p>`;
      if (e.sld) html += `<h3 class="sub-h" data-nav="Упрощенная однолинейная схема">Упрощенная однолинейная схема электроснабжения ${esc(FS(k))}</h3><div class="panel">${enSld(e, { units: e.units, period: 'средняя фактическая' })}<p class="note">Наведите на генератор, чтобы увидеть установленную и фактическую мощность. ГТЭС — газотурбинная электростанция; КПК — Карачаганакский перерабатывающий комплекс; ВЛ — воздушная линия.</p></div>`;
    }
    const src = { D: 'книга D, листы «Энергетика», «Энергетика 1».', X: 'книга X, листы «Генерация», «Потребление».', Y: 'книга Y, листы «Энергетика», «Энергетика 1».', Z: 'книга Z, листы «Энергетика» (выработка), «Потребление 2», «Экспорт 3», «Энергетика 1».' }[k];
    return `<section>${secHead(`Электроэнергетика · ${FN(k)}`, k === 'Z' ? 'Генерация (выработка), потребление и экспорт электроэнергии. Выработка, потребление и экспорт — в МВт·ч, то есть объём электроэнергии за 1 час; установленная мощность агрегатов — в МВт.' : 'Генерация (выработка) и потребление электроэнергии. Выработка и потребление — в МВт·ч, то есть объём электроэнергии за 1 час; установленная мощность агрегатов — в МВт.')}${html}${srcNote(src)}</section>`;
  },
  all() {
    const E = FIELDS.map(k => ({ k, ...enSummary(k) }));
    const rows = E.map(x => ({ label: `<span class="dot" style="background:${FC(x.k)};margin-right:6px"></span>${FS(x.k)}`, bars: [{ v: x.cap, color: 'var(--c8)', text: fmt(x.cap, 0) + ' МВт' }, { v: x.out, color: FC(x.k), text: fmt(x.out, 0) + ' МВт·ч' }] }));
    const load = hbars(E.map(x => ({ label: `<span class="dot" style="background:${FC(x.k)};margin-right:6px"></span>${FS(x.k)} <span class="txt" style="display:inline">(${esc(x.label)})</span>`, bars: [{ v: x.out / x.cap, color: FC(x.k), text: pct(x.out / x.cap, 0) }] })), { max: 1 });
    return `<section>${secHead('Электроэнергетика · все месторождения', 'Установленная мощность собственной генерации (МВт) и фактическая выработка (МВт·ч — объём электроэнергии за 1 час). Периоды данных разные — они указаны в подписях.')}
      ${kpis([{ l: 'Установленная мощность, всего', v: fmt(sum(E.map(x => x.cap)), 0), u: 'МВт', s: 'четыре месторождения' }, { l: 'Фактическая выработка, всего', v: fmt(sum(E.map(x => x.out)), 0), u: 'МВт·ч', s: 'по последним доступным данным' }])}
      <div class="grid2">${panel('Установленная мощность и фактическая выработка', 'МВт / МВт·ч', hbLegend([{ name: 'Установленная мощность, МВт', color: 'var(--c8)' }, { name: 'Фактическая выработка, МВт·ч', color: 'var(--c7)' }]) + hbars(rows))}
      ${panel('Загрузка генерации', 'факт / установленная', load, 'D — среднегодовая генерация 2026; X — зимний режим; Y — последний месяц; Z — фактическая выработка ГТГ.')}</div>
      ${EXTRA.enAll()}${srcNote('листы «Энергетика» каждой книги.')}</section>`;
  }
};

/* ============================================================
   ЭКОЛОГИЯ
   ============================================================ */
function ecoYears(k) {
  const e = DATA.eco[k];
  const out = {};
  if (k === 'D') {
    e.rows.forEach(r => {
      const y = r.d.slice(0, 4);
      if (r.d === '2024-12-31' && r.quota) { out['2024'] = { t: r.total, q: r.quota, n: 12, full: true }; return; }
      if (!r.total) return;
      out[y] = out[y] || { t: 0, q: null, n: 0 };
      out[y].t += r.total; out[y].n += 3; if (r.quota) out[y].q = r.quota;
    });
  } else if (k === 'Y') {
    e.bySource.forEach(r => { out[r.label.includes('мес') ? '2026' : r.label] = { t: r.total, q: r.quota, n: r.label.includes('мес') ? 7 : 12, qAnnual: true }; });
  } else {
    e.rows.forEach(r => { const y = r.d.slice(0, 4); out[y] = out[y] || { t: 0, q: 0, n: 0 }; out[y].t += r.total || 0; out[y].q += r.quota || 0; out[y].n++; });
  }
  return out;
}
RENDER.eco = {
  field(k) {
    const e = DATA.eco[k];
    const Y = ecoYears(k);
    const ys = Object.keys(Y).sort();
    let html = '';
    const unit = 'тыс. т CO₂-экв.';
    const lastY = ys[ys.length - 1], prevY = ys[ys.length - 2];
    const qShare = y => { const o = Y[y]; if (!o || !o.q) return null; const q = o.qAnnual || k === 'D' ? o.q * (o.n / 12) : o.q; return o.t / q; };
    const ks = [];
    if (prevY) ks.push({ l: `Выбросы ПГ, ${prevY}`, v: fmt(Y[prevY].t, 1), u: unit, s: qShare(prevY) != null ? `${pct(qShare(prevY), 0)} от квоты` : 'квота не указана' });
    ks.push({ l: `Выбросы ПГ, ${lastY}${Y[lastY].n < 12 ? ` (${Y[lastY].n} мес.)` : ''}`, v: fmt(Y[lastY].t, 1), u: unit, s: qShare(lastY) != null ? `${pct(qShare(lastY), 0)} от квоты за тот же период` : '' });
    const anyQ = ys.filter(y => Y[y].q).pop();
    if (anyQ) ks.push({ l: `Квота выбросов, ${anyQ}`, v: fmt(Y[anyQ].qAnnual || k === 'D' ? Y[anyQ].q : Y[anyQ].q / Y[anyQ].n * 12, 1), u: unit, s: 'годовая' });
    html += kpis(ks);
    if (e.kind === 'month' || e.kind === 'quarter') {
      let rows = e.rows.filter(r => r.total);
      if (k === 'D') rows = rows.filter(r => r.d !== '2024-12-31');
      const range = sub('ecoRange' + k, 'recent');
      if (e.kind === 'month' && range === 'recent') rows = rows.filter(r => r.d >= '2025-01');
      const cats = rows.map(r => r.d);
      const lbl = c => e.kind === 'quarter' ? `${Math.ceil(+c.slice(5, 7) / 3)} кв. ${c.slice(2, 4)}` : mLabel(c);
      const series = e.sources.map((s, j) => ({ name: s, color: PAL[j], values: rows.map(r => r.v[j]), unit: 'тыс. т', stack: 's' }));
      if (e.kind === 'month') series.push({ name: 'Квота (в месяц)', color: 'var(--bad)', kind: 'line', dash: true, values: rows.map(r => r.quota), unit: 'тыс. т', dots: false });
      html += `<div class="grid2">${panel(e.kind === 'quarter' ? 'Выбросы по источникам, поквартально' : 'Выбросы по источникам, помесячно', 'тыс. т CO₂-экв.', chartBox({
        title: 'Выбросы', cats, series, xFmt: lbl, tipTitle: c => e.kind === 'quarter' ? lbl(c) : mLong(c),
        tipExtra: i => `<div class="r"><span>Итого</span><span>${fmt(rows[i].total, 1)} тыс. т</span></div>`
      }), k === 'D' ? 'Данных за II–III кв. 2026 пока нет.' : '', e.kind === 'month' ? seg('ecoRange' + k, [{ v: 'recent', t: '2025–2026' }, { v: 'all', t: 'Вся история' }], range) : '')}
      ${panel('Выбросы и квота по годам', 'тыс. т CO₂-экв.', chartBox({
          title: 'По годам', cats: ys,
          series: [{ name: 'Выбросы', color: FC(k), values: ys.map(y => Y[y].t), unit: 'тыс. т' }, { name: 'Квота', color: 'var(--bad)', hatch: true, values: ys.map(y => Y[y].q || null), unit: 'тыс. т' }],
          xFmt: y => Y[y].n < 12 ? `${y}*` : y, tipTitle: y => Y[y].n < 12 ? `${y} (${Y[y].n} мес.)` : y
        }), `* неполный год. ${k === 'D' ? 'Для D квота задана на год (2025 — 68 341 т); 2024 — годовой итог.' : 'Квота — сумма месячных квот за те же месяцы.'}`)}</div>`;
      html += `<h3 class="sub-h">Данные по периодам</h3>` + table([{ t: 'Период' }].concat(e.sources.map(s => ({ t: esc(s.replace(/^ПГ на долю /, '').replace(/^./, c => c.toUpperCase())), v: true }))).concat([{ t: 'Итого', v: true }, { t: 'Квота', v: true }]),
        (k === 'D' ? e.rows.filter(r => r.total) : e.rows.filter(r => r.total)).slice().reverse().map(r => ({ cells: [k === 'D' ? (r.d === '2024-12-31' ? '2024 (год)' : `${Math.ceil(+r.d.slice(5, 7) / 3)} кв. ${r.d.slice(0, 4)}`) : mLong(r.d)].concat(r.v.map(v => fmt(v, 2))).concat([`<b>${fmt(r.total, 1)}</b>`, r.quota == null ? null : fmt(r.quota, 1)]) })), { max: 420 });
    }
    if (k === 'Y') {
      const A = e.annual, F = e.forecast;
      const cats = A.map(a => a[0]).concat(F.map(f => f[0]));
      html += `<div class="grid2">${panel('Выбросы парниковых газов: факт и прогноз', 'тыс. т CO₂-экв.', chartBox({
        title: 'ПГ', cats,
        series: [{ name: 'Факт', color: FC(k), values: A.map(a => a[1]).concat(F.map(() => null)), unit: 'тыс. т' }, { name: 'Прогноз выбросов', color: FC(k), hatch: true, values: A.map(() => null).concat(F.map(f => f[2])), unit: 'тыс. т', stack: 'Факт' },
        { name: 'НПР (квота)', color: 'var(--bad)', kind: 'line', dash: true, values: A.map(() => null).concat(F.map(f => f[1])), unit: 'тыс. т' }]
      }), 'НПР — национальный план распределения квот.')}
      ${panel('Выбросы по источникам', 'тыс. т CO₂-экв.', chartBox({
          title: 'По источникам', cats: e.bySource.map(r => r.label),
          series: e.sources.map((s, j) => ({ name: s, color: PAL[j], values: e.bySource.map(r => r.v[j]), unit: 'тыс. т', stack: 's' })).concat([{ name: 'Квота', color: 'var(--bad)', hatch: true, values: e.bySource.map(r => r.quota), unit: 'тыс. т', stack: 'q' }]),
          tipExtra: i => `<div class="r"><span>Итого</span><span>${fmt(e.bySource[i].total)} тыс. т</span></div>`
        }), 'Квота за 7 мес. 2026 указана годовая.')}</div>`;
      html += `<h3 class="sub-h">Прогноз 2026–2030</h3>` + table([{ t: 'Год' }, { t: 'НПР (квота)', v: true }, { t: 'Прогнозные выбросы', v: true }, { t: 'Превышение / запас', v: true }], F.map(f => ({ cells: [f[0], fmt(f[1]), fmt(f[2]), f[2] > f[1] ? `<span class="bad-t">+${fmt(f[2] - f[1])} (${pct(f[2] / f[1] - 1, 0)})</span>` : `<span class="good-t">запас ${fmt(f[1] - f[2])} (${pct(1 - f[2] / f[1], 0)})</span>`] })));
      if (e.note) html += `<p class="note">${esc(e.note)}</p>`;
    }
    const src = { D: 'книга D, лист «Экология».', X: 'книга X, лист «Экология».', Y: 'книга Y, листы «Экология», «Экология 1», «Экология 2».', Z: 'книга Z, лист «Экология».' }[k];
    html += refPanel('eco', k);
    return `<section>${secHead(`Экология · ${FN(k)}`, 'Выбросы парниковых газов по источникам и их соотношение с квотой.')}${html}${srcNote(src)}</section>`;
  },
  all() {
    const ys = ['2024', '2025'];
    const Y = Object.fromEntries(FIELDS.map(k => [k, ecoYears(k)]));
    const share = (k, y) => { const o = Y[k][y]; if (!o || !o.q) return null; const q = o.qAnnual || k === 'D' ? o.q * (o.n / 12) : o.q; return o.t / q; };
    const rows = FIELDS.map(k => ({ label: `<span class="dot" style="background:${FC(k)};margin-right:6px"></span>${FS(k)}`, bars: ys.map((y, j) => ({ v: share(k, y), color: FC(k), hatch: j === 0, text: share(k, y) == null ? `${y}: нет квоты` : `${y}: ${pct(share(k, y), 0)}` })) }));
    const tot = FIELDS.map(k => ({ label: `<span class="dot" style="background:${FC(k)};margin-right:6px"></span>${FS(k)}`, bars: ys.map((y, j) => ({ v: Y[k][y]?.t, color: FC(k), hatch: j === 0, text: Y[k][y] ? `${y}: ${fmt(Y[k][y].t, 0)}` : '—' })) }));
    const tbl = table([{ t: 'Месторождение' }, { t: 'Выбросы 2024', v: true }, { t: 'Квота 2024', v: true }, { t: 'Выбросы 2025', v: true }, { t: 'Квота 2025', v: true }, { t: '2025 к квоте', v: true }],
      FIELDS.map(k => { const a = Y[k]['2024'], b = Y[k]['2025']; return { cells: [`<button style="all:unset;cursor:pointer;font-weight:600" data-goto="${k}"><span class="dot" style="background:${FC(k)};margin-right:6px"></span>${FN(k)}</button>`, a ? fmt(a.t, 1) : null, a && a.q ? fmt(a.q, 1) : null, b ? fmt(b.t, 1) : null, b && b.q ? fmt(b.q, 1) : null, share(k, '2025') == null ? '<span class="pill neutral">нет квоты</span>' : pill(share(k, '2025'), false, pct(share(k, '2025'), 0))] }; }));
    return `<section>${secHead('Экология · все месторождения', 'Годовые выбросы парниковых газов и их отношение к квоте, тыс. т CO₂-экв.')}
      <div class="grid2">${panel('Выбросы к квоте', '2024 — заштриховано, 2025 — сплошная', hbars(rows, { max: Math.max(1.2, ...FIELDS.flatMap(k => ys.map(y => share(k, y) || 0)))}), 'Больше 100% — превышение квоты.')}
      ${panel('Объём выбросов', 'тыс. т CO₂-экв.', hbars(tot), 'Масштабы сильно различаются: Y выбрасывает в десятки раз больше остальных.')}</div>
      <h3 class="sub-h">Сводка</h3>${tbl}${EXTRA.ecoAll()}${srcNote('листы «Экология» каждой книги.')}</section>`;
  }
};

/* ============================================================
   НАДЁЖНОСТЬ
   ============================================================ */
function relYear(k) {
  const out = {};
  DATA.rel[k].pts.forEach(([m, p, f]) => { if (p > 1.05) return; /* план выше 100% — ошибка источника, месяц не учитывается */ const y = m.slice(0, 4); out[y] = out[y] || { p: [], f: [] }; if (p != null) out[y].p.push(p); if (f != null) out[y].f.push(f); });
  return Object.fromEntries(Object.entries(out).map(([y, o]) => [y, { p: avg(o.p), f: avg(o.f), n: o.f.length }]));
}
RENDER.rel = {
  field(k) {
    const r = DATA.rel[k];
    const range = sub('relRange', 'recent');
    let pts = r.pts.filter(p => p[0] <= '2026-12');
    if (range === 'recent') pts = pts.filter(p => p[0] >= '2024-01');
    const Yr = relYear(k);
    const y26 = Yr['2026'] || {}, y25 = Yr['2025'] || {};
    const ks = kpis([
      { l: `Эффективность, факт 2026 (${y26.n} мес.)`, v: pct(y26.f), s: `план — ${pct(avg(r.pts.filter(p => p[0] >= '2026-01' && p[2] != null && !(p[1] > 1.05)).map(p => p[1])))}${r.pts.some(p => p[0] >= '2026-01' && p[1] > 1.05) ? ' · без месяца с планом >100%' : ''}` },
      { l: 'Эффективность, факт 2025', v: pct(y25.f), s: `план — ${pct(y25.p)}` },
      { l: 'Минимум за 2025–2026', v: pct(Math.min(...r.pts.filter(p => p[0] >= '2025' && p[2] != null).map(p => p[2]))), s: mLong(r.pts.filter(p => p[0] >= '2025' && p[2] != null).reduce((a, b) => b[2] < a[2] ? b : a)[0]) },
      { l: 'События и комментарии', v: String(r.events.length), s: 'за весь период' }]);
    const chart = chartBox({
      title: 'Эффективность', cats: pts.map(p => p[0]),
      series: [{ name: 'План', color: 'var(--ink-2)', kind: 'line', dash: true, values: pts.map(p => p[1] == null ? null : p[1] * 100), dots: false }, { name: 'Факт', color: FC(k), kind: 'line', values: pts.map(p => p[2] == null ? null : p[2] * 100), dots: range === 'recent' }],
      zero: false, yFmt: v => fmt(v) + '%', tipFmt: v => fmtF(v, 1) + '%',
      xFmt: (c, i) => range === 'recent' ? mLabel(c) : (c.endsWith('-01') ? c.slice(0, 4) : ''), tipTitle: c => mLong(c),
      tipExtra: i => { const ev = r.events.find(e => pts[i][0] >= e.from && pts[i][0] <= e.to); return ev ? `<div style="white-space:normal;max-width:260px;margin-top:4px;opacity:.85">${esc(ev.t.slice(0, 140))}${ev.t.length > 140 ? '…' : ''}</div>` : ''; }
    });
    const yrs = Object.keys(Yr).filter(y => y <= '2026' && Yr[y].f != null).sort();
    const ann = chartBox({
      title: 'Среднегодовая', cats: yrs,
      series: [{ name: 'План', color: FC(k), hatch: true, values: yrs.map(y => Yr[y].p * 100) }, { name: 'Факт', color: FC(k), values: yrs.map(y => Yr[y].f * 100) }],
      yFmt: v => fmt(v) + '%', tipFmt: v => fmtF(v, 1) + '%', xFmt: y => y.slice(2) === y ? y : `'${y.slice(2)}`, tipTitle: y => Yr[y].n < 12 ? `${y} (${Yr[y].n} мес.)` : y
    });
    let html = secHead(`Надёжность · ${FN(k)}`, 'Эффективность работы производственных объектов: план и факт по месяцам, ключевые события.') + ks +
      `<div class="grid2">${panel('Эффективность по месяцам', '%', chart, 'Наведите на точку, чтобы увидеть событие месяца.', seg('relRange', [{ v: 'recent', t: '2024–2026' }, { v: 'all', t: 'С 2015' }], range))}
      ${panel('Среднегодовая эффективность', '%', ann, 'До 2018 года — по одному значению на год.')}</div>`;
    if (r.throughput) {
      const T = r.throughput.filter(t => t[0] >= '2024-01' && (t[3] || t[4]));
      html += `<div style="margin-top:16px">${panel('Суточная производительность', 'т/сут', chartBox({
        title: 'Производительность', cats: T.map(t => t[0]),
        series: [{ name: 'План', color: 'var(--ink-2)', kind: 'line', dash: true, values: T.map(t => t[2]), dots: false, unit: 'т/сут' }, { name: 'Факт (макс.)', color: 'var(--c7)', kind: 'line', values: T.map(t => t[3]), unit: 'т/сут' }, { name: 'Факт (средн.)', color: FC(k), kind: 'line', values: T.map(t => t[4]), unit: 'т/сут' }],
        zero: false, xFmt: c => mLabel(c), tipTitle: c => mLong(c),
        tipExtra: i => `<div class="r"><span>План на месяц</span><span>${fmt(T[i][1])} т</span></div>`
      }), 'Данные с 2024 года.')}</div>`;
    }
    html += `<h3 class="sub-h">События</h3><div class="panel"><ul class="events">${r.events.slice().reverse().map(e => `<li><span class="when">${e.from === e.to ? mLong(e.from) : `${mLabel(e.from)} – ${mLabel(e.to)}`}</span><span>${esc(e.t)}</span></li>`).join('') || '<li><span></span><span class="txt">Событий нет.</span></li>'}</ul></div>`;
    const src = `книга ${k}, лист «Надежность».`;
    return `<section>${html}${srcNote(src)}</section>`;
  },
  all() {
    const M = [...new Set(FIELDS.flatMap(k => DATA.rel[k].pts.map(p => p[0])))].filter(m => m >= '2025-01' && m <= '2026-12').sort();
    const series = FIELDS.map(k => { const d = Object.fromEntries(DATA.rel[k].pts.map(p => [p[0], p[2]])); return { name: FS(k), color: FC(k), kind: 'line', values: M.map(m => d[m] == null ? null : d[m] * 100) }; });
    const ch = chartBox({ title: 'Эффективность', cats: M, series, zero: false, yFmt: v => fmt(v) + '%', tipFmt: v => fmtF(v, 1) + '%', xFmt: c => mLabel(c), tipTitle: c => mLong(c) });
    const yrs = ['2022', '2023', '2024', '2025', '2026'];
    const Y = Object.fromEntries(FIELDS.map(k => [k, relYear(k)]));
    const tbl = table([{ t: 'Месторождение' }].concat(yrs.map(y => ({ t: y === '2026' ? '2026 (с нач. года)' : y, v: true }))),
      FIELDS.map(k => ({ cells: [`<button style="all:unset;cursor:pointer;font-weight:600" data-goto="${k}"><span class="dot" style="background:${FC(k)};margin-right:6px"></span>${FN(k)}</button>`].concat(yrs.map(y => { const o = Y[k][y]; if (!o || o.f == null) return null; return `${pct(o.f)} <span class="${o.f >= o.p ? 'good-t' : 'bad-t'}" style="font-size:12px">${o.f >= o.p ? '▲' : '▼'}</span>`; })) })));
    const last = FIELDS.map(k => { const y = Y[k]['2026']; return { label: `<span class="dot" style="background:${FC(k)};margin-right:6px"></span>${FS(k)}`, bars: [{ v: y.p, color: FC(k), hatch: true, text: 'план ' + pct(y.p) }, { v: y.f, color: FC(k), text: 'факт ' + pct(y.f) }] }; });
    return `<section>${secHead('Надёжность · все месторождения', 'Фактическая эффективность объектов по месяцам и среднегодовые значения.')}
      <div class="grid2">${panel('Фактическая эффективность, 2025–2026', '%', ch, 'Провал Y в начале 2026 — форс-мажоры: выход из строя трансформаторов и ограничения приёмки.')}${panel('2026 с начала года: план и факт', 'средняя за месяцы с фактом', hbars(last, { max: 1 }))}</div>
      <h3 class="sub-h">Среднегодовая фактическая эффективность</h3>${tbl}<p class="note">▲ — факт выше плана, ▼ — ниже плана за год.</p>${EXTRA.relAll()}${srcNote('листы «Надежность» каждой книги.')}</section>`;
  }
};

/* ============================================================
   МЕСТНОЕ СОДЕРЖАНИЕ
   ============================================================ */
const CATS = ['Товары', 'Работы', 'Услуги'];
const CATC = { 'Товары': 'var(--c1)', 'Работы': 'var(--c2)', 'Услуги': 'var(--c3)' };
RENDER.lc = {
  field(k) {
    const tru = DATA.lc.tru[k], dyn = DATA.lc.dyn[k], nat = DATA.lc.nat[k];
    const years = [...new Set(tru.map(t => t.y))].sort();
    const facts = tru.filter(t => t.st === 'Факт');
    const lastY = years.filter(y => facts.some(t => t.y === y)).pop();
    const dl = dyn.filter(d => d.share != null).pop();
    const dlMs = dyn.filter(d => d.ms != null).pop();
    const natShareIdx = nat.cols.findIndex(c => /Доля|Национализация/.test(c)) + 1;
    const nl = nat.rows.filter(r => r[natShareIdx] != null && r[natShareIdx] > 0 && !/план/i.test(r[0])).pop();
    const ks = [
      { l: `${dlMs ? 'Доля МС в общих затратах' : 'Доля КС в ТРУ'}, ${dl.y}`, v: pct(dl.share, 0), s: dyn.length > 1 ? `${dyn[0].y}: ${pct(dyn[0].share, 0)}` : '' },
    ];
    if (dlMs) ks.push({ l: `Затраты на МС, ${dlMs.y}`, v: fmt(dlMs.ms, 1), u: 'млн $' });
    if (nl) ks.push({ l: `Доля казахстанского персонала, ${nl[0]}`, v: pct(nl[natShareIdx], 1), s: nat.cols[natShareIdx - 1] });
    const tl = CATS.map(c => facts.find(x => x.y === lastY && x.cat === c));
    if (tl.some(Boolean)) ks.push({ l: `Доля МС в ТРУ, ${lastY}`, v: tl.map(t => t ? fmt(t.share * 100, 0) : '—').join(' / ') + '<small>%</small>', s: 'товары / работы / услуги' });
    let html = secHead(`Местное содержание · ${FN(k)}`, 'Доля казахстанского содержания в закупках товаров, работ и услуг (ТРУ), затраты на МС и национализация персонала.') + kpis(ks);
    const SM = DATA.lc.sum && DATA.lc.sum[k];
    if (SM) html += `<div class="panel lc-sum"><div class="chart-head"><h3>Казахстанское содержание: сводка</h3><span class="unit">${esc(SM.unit || 'млн $ (доля КС, %)')}</span></div><div class="tbl-wrap"><table><thead><tr><th>Показатель</th>${SM.cols.map(c => `<th class="v${/план/.test(c) ? ' pl' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${SM.rows.map(r => `<tr class="${/^(КС в ТРУ|Всего ТРУ)$/.test(r[0]) ? 'tot' : ''}"><td${/^(Товары|Работы|Услуги)$/.test(r[0]) ? ' class="lc-ind"' : ''}>${esc(r[0])}</td>${r.slice(1).map((v, i) => `<td class="v${/план/.test(SM.cols[i]) ? ' pl' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
    // TRU chart: cats=years, series per category (fact solid, plan hatched)
    const hasPlan = tru.some(t => t.st === 'План');
    const series = [];
    CATS.forEach(c => {
      if (hasPlan) series.push({ name: `${c} · план`, color: CATC[c], hatch: true, values: years.map(y => { const t = tru.find(x => x.y === y && x.cat === c && x.st === 'План'); return t ? t.share * 100 : null; }), stack: c + 'p' });
      series.push({ name: hasPlan ? `${c} · факт` : c, color: CATC[c], values: years.map(y => { const t = tru.find(x => x.y === y && x.cat === c && x.st === 'Факт'); return t ? t.share * 100 : null; }), stack: c + 'f' });
    });
    const truChart = chartBox({ title: 'ТРУ', cats: years, series, yFmt: v => fmt(v) + '%', tipFmt: v => fmtF(v, 1) + '%', yMax: 100, height: 260 });
    const dynChart = chartBox({
      title: 'Динамика', cats: dyn.map(d => d.y),
      series: dlMs ? [{ name: 'Затраты на МС', color: FC(k), values: dyn.map(d => d.ms), unit: 'млн $' }, { name: 'Доля МС в общих затратах', color: 'var(--ink-2)', kind: 'line', axis: 'right', values: dyn.map(d => d.share == null ? null : d.share * 100) }]
        : [{ name: 'Доля КС в ТРУ', color: FC(k), kind: 'line', values: dyn.map(d => d.share == null ? null : d.share * 100) }],
      zero: !dlMs ? false : undefined, yFmt: dlMs ? undefined : v => fmt(v) + '%',
      rFmt: v => fmt(v) + '%', tipFmt: (v, s) => s.axis === 'right' || !dlMs ? fmtF(v, 1) + '%' : fmt(v, 1) + ' млн $', rZero: true
    });
    html += `<div class="grid2">${panel('Доля МС в закупках ТРУ', '%', truChart, '')}${panel(dlMs ? 'Затраты на МС и их доля' : 'Доля КС в закупках ТРУ', dlMs ? 'млн $ · %' : '%', dynChart, '')}</div>`;
    // nationalization chart
    const nr = nat.rows.filter(r => r.slice(1).some(v => v != null && v !== 0));
    const countCols = nat.cols.map((c, i) => i + 1).filter(i => i !== natShareIdx && !/Руководство/.test(nat.cols[i - 1]));
    const natSeries = countCols.map((ci, j) => ({ name: nat.cols[ci - 1], color: j ? 'var(--c7)' : FC(k), values: nr.map(r => r[ci] || null), hatch: /план/i.test(nat.cols[ci - 1]) }))
      .concat([{ name: nat.cols[natShareIdx - 1], color: 'var(--ink-2)', kind: 'line', axis: 'right', values: nr.map(r => r[natShareIdx] ? r[natShareIdx] * 100 : null) }]);
    const mgmt = nat.cols.indexOf('Руководство');
    if (mgmt >= 0) natSeries.push({ name: 'Доля казахстанцев в руководстве', color: 'var(--c5)', kind: 'line', axis: 'right', values: nr.map(r => r[mgmt + 1] == null ? null : r[mgmt + 1] * 100) });
    const natS = natSeries.filter(s => s.values.some(v => v != null));
    if (!natS.some(s => s.kind !== 'line')) natS.forEach(s => { s.axis = 'left'; });
    const natChart = chartBox({ title: 'Национализация', cats: nr.map(r => r[0]), series: natS, zero: natS.some(s => s.kind !== 'line'), yFmt: natS.some(s => s.kind !== 'line') ? undefined : v => fmt(v, 1) + '%', rFmt: v => fmt(v) + '%', tipFmt: (v, s) => s.kind === 'line' ? fmtF(v, 1) + '%' : fmt(v), rZero: false });
    const natNote = { D: 'Количество позиций — штатные позиции; доля казахстанского персонала — правая шкала.', X: 'План и факт — количество национализированных позиций за год; доли — правая шкала.', Y: 'Численность персонала — столбцы; доли — правая шкала.', Z: 'Доля казахстанского персонала и доля казахстанцев в руководстве; 2026 — план.' }[k];
    const truTbl = table([{ t: 'Год' }, { t: 'Статус' }, { t: 'Категория' }, { t: 'Доля МС', v: true }, { t: 'Затраты на МС, млн $', v: true }, { t: 'Затраты всего, млн $', v: true }],
      tru.slice().sort((a, b) => b.y.localeCompare(a.y) || a.st.localeCompare(b.st) || CATS.indexOf(a.cat) - CATS.indexOf(b.cat)).map(t => ({ cells: [esc(t.y), t.st === 'План' ? '<span class="sc">план</span>' : 'факт', esc(t.cat), pct(t.share, 1), t.ms == null ? null : fmt(t.ms, 1), t.all == null ? null : fmt(t.all, 1)] })), { max: 380 });
    html += `<div class="grid2" style="margin-top:16px">${panel('Национализация персонала', '', natChart, natNote)}<div class="panel"><div class="chart-head"><h3>Закупки ТРУ: данные</h3></div>${truTbl}</div></div>`;
    const NT = DATA.lc.notes && DATA.lc.notes[k];
    if (NT && NT.length) html += `<div class="panel lc-notes" style="margin-top:16px"><div class="chart-head"><h3>Примечания</h3></div><ul>${NT.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
    const src = `книга ${k}, листы «ТРУ», «Динамика доли затрат», «Национализация».`;
    return `<section>${html}${srcNote(src)}</section>`;
  },
  all() {
    const yrs = [...new Set(FIELDS.flatMap(k => DATA.lc.dyn[k].map(d => d.y)))].sort();
    const share = chartBox({ title: 'Доля МС', cats: yrs, series: FIELDS.map(k => ({ name: FS(k), color: FC(k), kind: 'line', values: yrs.map(y => { const d = DATA.lc.dyn[k].find(x => x.y === y); return d && d.share != null ? d.share * 100 : null; }) })), zero: false, yFmt: v => fmt(v) + '%', tipFmt: v => fmtF(v, 1) + '%', xFmt: y => y.replace(' 1-2 кв.', '*') });
    const natY = [...new Set(FIELDS.flatMap(k => DATA.lc.nat[k].rows.map(r => r[0])))].sort();
    const ni = k => DATA.lc.nat[k].cols.findIndex(c => /Доля|Национализация/.test(c)) + 1;
    const nat = chartBox({ title: 'Национализация', cats: natY, series: FIELDS.map(k => ({ name: FS(k), color: FC(k), kind: 'line', values: natY.map(y => { const r = DATA.lc.nat[k].rows.find(x => x[0] === y); return r && r[ni(k)] ? r[ni(k)] * 100 : null; }) })), zero: false, yFmt: v => fmt(v) + '%', tipFmt: v => fmtF(v, 1) + '%', xFmt: y => y.replace(' 1-2 кв.', '*') });
    const lastFact = k => { const f = DATA.lc.tru[k].filter(t => t.st === 'Факт'); const y = [...new Set(f.map(t => t.y))].sort().pop(); return { y, rows: f.filter(t => t.y === y) }; };
    const truRows = FIELDS.map(k => { const L = lastFact(k); return { label: `<span class="dot" style="background:${FC(k)};margin-right:6px"></span>${FS(k)} <span class="txt" style="display:inline">(${esc(L.y)})</span>`, bars: CATS.map(c => { const t = L.rows.find(x => x.cat === c); return { v: t ? t.share : null, color: CATC[c], text: t ? `${c.toLowerCase()} ${pct(t.share, 0)}` : '—' }; }) }; });
    return `<section>${secHead('Местное содержание · все месторождения', 'Доля МС в затратах, в закупках ТРУ и доля казахстанского персонала.')}
      <div class="grid2">${panel('Доля МС в общих затратах', '%', share, '2026 9 мес. — факт за январь–сентябрь.')}${panel('Доля казахстанского персонала', '%', nat, '2026 9 мес. — факт за январь–сентябрь; 2026 план — плановое значение.')}</div>
      <div style="margin-top:16px">${panel('Доля МС в закупках ТРУ, последний год с фактом', '%', hbLegend(CATS.map(c => ({ name: c, color: CATC[c] }))) + hbars(truRows, { max: 1 }))}</div>
      ${EXTRA.lcAll()}${srcNote('листы «ТРУ», «Динамика доли затрат», «Национализация» каждой книги.')}</section>`;
  }
};

/* Map (Marketing tab): one persistent iframe so it does not reload on re-render */
let mapIfr = null;
function syncMap() {
  const sec = $('#mapSec');
  sec.hidden = S.tab !== 'mk';
  if (S.tab === 'mk' && !mapIfr && MAP_HTML) {
    mapIfr = document.createElement('iframe');
    mapIfr.title = 'Карта месторождений и нефтепроводов';
    mapIfr.setAttribute('allowfullscreen', '');
    mapIfr.srcdoc = MAP_HTML;
    $('#mapFrame').appendChild(mapIfr);
  }
}
function mapTheme() { try { const d = mapIfr && mapIfr.contentDocument; if (d) { const t = document.documentElement.dataset.theme; if (t) d.documentElement.dataset.theme = t; if (d.defaultView.recolorScheme) d.defaultView.recolorScheme(); } } catch (e) { } }
$('#mapNew').addEventListener('click', () => { try { const u = URL.createObjectURL(new Blob([MAP_HTML], { type: 'text/html' })); window.open(u, '_blank', 'noopener'); } catch (e) { } });
$('#mapFull').addEventListener('click', () => { const el = $('#mapFrame'); (el.requestFullscreen || el.webkitRequestFullscreen || (() => { })).call(el); });

/* ============================================================
   FX: анимации, герой-поток, новые визуализации
   ============================================================ */
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dotHTML = k => `<span class="dot" style="background:${FC(k)}"></span>`;

/* --- счётчики: числа «набегают» от нуля до значения --- */
const NUM_RE = /-?\d[\d\u00a0\u202f]*(?:,\d+)?/g;
const nfFix = {};
const NF = d => nfFix[d] || (nfFix[d] = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d }));
function countUp(el, dur = 950) {
  if (REDUCED) return;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = []; let n;
  while ((n = walker.nextNode())) { if (!n.parentElement.closest('small') && /\d/.test(n.nodeValue)) nodes.push(n); }
  nodes.forEach(node => {
    const orig = node.nodeValue, parts = []; let last = 0, m;
    NUM_RE.lastIndex = 0;
    while ((m = NUM_RE.exec(orig))) {
      parts.push(orig.slice(last, m.index));
      const s = m[0], dec = (s.split(',')[1] || '').length;
      parts.push({ v: parseFloat(s.replace(/[\u00a0\u202f]/g, '').replace(',', '.')), dec });
      last = m.index + s.length;
    }
    parts.push(orig.slice(last));
    const t0 = performance.now();
    const step = now => {
      const k = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - k, 3);
      if (k >= 1) { node.nodeValue = orig; return; }
      node.nodeValue = parts.map(p => typeof p === 'object' ? NF(p.dec).format(p.v * e) : p).join('');
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/* --- вход раздела: блоки появляются по очереди --- */
let revealIO = null;
function entrance(root) {
  if (REDUCED) return;
  const blocks = [];
  const add = (el, d) => { el.classList.add('fx-rise', 'rv'); el.style.setProperty('--d', d + 'ms'); blocks.push(el); };
  $$('section', root).forEach(sec => [...sec.children].forEach(ch => {
    if (ch.matches('.grid2, .ops, .proj, .ov-grid')) [...ch.children].forEach((x, j) => add(x, j * 90)); else add(ch, 0);
  }));
  const run = el => { el.classList.add('seen'); $$('.kpi .v, .cu, .hb-v, .dn-leg .v, .dn-leg .p, .dn-v', el).forEach(x => countUp(x)); };
  if (revealIO) revealIO.disconnect();
  if (!('IntersectionObserver' in window)) { blocks.forEach(run); return; }
  revealIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { run(e.target); revealIO.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  blocks.forEach(el => revealIO.observe(el));
}

/* --- скользящий индикатор активной вкладки --- */
let inkPrev = null;
function placeInk() {
  const tabs = $('#tabs'), sel = tabs.querySelector('[aria-selected="true"]');
  if (!sel) return;
  let ink = tabs.querySelector('.tab-ink');
  if (!ink) { ink = document.createElement('span'); ink.className = 'tab-ink'; ink.setAttribute('aria-hidden', 'true'); tabs.appendChild(ink); tabs.classList.add('has-ink'); }
  const to = { x: sel.offsetLeft, w: sel.offsetWidth };
  if (inkPrev && !REDUCED) {
    ink.style.transition = 'none';
    ink.style.transform = `translateX(${inkPrev.x}px)`; ink.style.width = inkPrev.w + 'px';
    void ink.offsetWidth; ink.style.transition = '';
  }
  ink.style.transform = `translateX(${to.x}px)`; ink.style.width = to.w + 'px';
  inkPrev = to;
  if (sel.offsetLeft < tabs.scrollLeft || sel.offsetLeft + sel.offsetWidth > tabs.scrollLeft + tabs.clientWidth)
    tabs.scrollTo({ left: sel.offsetLeft - 16, behavior: REDUCED ? 'auto' : 'smooth' });
}

/* --- кольцевые индикаторы --- */
let fxSeq = 0;
const polar = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
function rings(items) {
  return `<div class="rings">${items.map((it, i) => {
    const ok = !(it.r == null || isNaN(it.r)), r = ok ? clamp(it.r, 0, 1) : 0, len = (r * 100).toFixed(2), id = 'fxr' + (++fxSeq);
    const N = 36;
    const ticks = Array.from({ length: N }, (_, j) => {
      const on = (j + 0.5) / N <= r, ang = j / N * 2 * Math.PI - Math.PI / 2;
      const [x1, y1] = polar(50, 50, 48, ang), [x2, y2] = polar(50, 50, 53, ang);
      return `<line class="rg-tk${on ? ' on' : ''}" x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" style="--tc:${it.color};--d1:${300 + j * 28}ms;--d2:${(j * 2400 / N).toFixed(0)}ms"/>`;
    }).join('');
    const mark = it.mark != null ? `<line class="rg-mark" x1="50" y1="3" x2="50" y2="17" transform="rotate(${(it.mark * 360).toFixed(1)} 50 50)"/>` : '';
    const [ex, ey] = polar(50, 50, 40, r * 2 * Math.PI - Math.PI / 2);
    const end = ok && r > 0.02 ? `<circle class="rg-halo" cx="${ex.toFixed(2)}" cy="${ey.toFixed(2)}" r="4.5" style="stroke:${it.color};animation-delay:${1200 + i * 300}ms"/><circle class="rg-end" cx="${ex.toFixed(2)}" cy="${ey.toFixed(2)}" r="3.2" style="fill:${it.color}"/>` : '';
    return `<div class="rg" style="--i:${i}"><div class="rg-dial"><svg viewBox="-6 -6 112 112" aria-hidden="true">` +
      `<defs><mask id="${id}"><circle cx="50" cy="50" r="40" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" pathLength="100" stroke-dasharray="${len} 100" transform="rotate(-90 50 50)"/></mask></defs>` +
      `<g class="rg-breath">${ticks}<circle class="rg-t" cx="50" cy="50" r="40"/>` +
      `<circle class="rg-a" cx="50" cy="50" r="40" pathLength="100" stroke-dasharray="${len} 100" transform="rotate(-90 50 50)" style="stroke:${it.color};animation-delay:${150 + i * 120}ms"/>` +
      `<circle class="rg-flow" cx="50" cy="50" r="40" pathLength="100" stroke-dasharray="1.6 3.2" transform="rotate(-90 50 50)" mask="url(#${id})"/>${mark}${end}</g></svg>` +
      `<span class="rg-v cu">${ok ? it.text : '—'}</span></div><span class="rg-l">${it.label}</span>${it.sub ? `<span class="rg-s">${it.sub}</span>` : ''}</div>`;
  }).join('')}</div>`;
}

/* --- кольцевая диаграмма (доли) --- */
function donut(items, center) {
  const tot = sum(items.map(i => i.v || 0));
  if (!tot) return '<div class="empty">Нет данных для диаграммы</div>';
  const id = 'fxd' + (++fxSeq);
  let off = 0;
  const geo = items.map(it => { const p = (it.v || 0) / tot * 100, gap = items.length > 1 ? Math.min(0.8, p / 3) : 0, g = { p, len: Math.max(0.05, p - gap), off }; off += p; return g; });
  const segs = items.map((it, i) => `<circle class="dn-seg" data-dn-i="${i}" data-p="${esc(pct(it.v / tot))}" data-l="${esc(it.label)}" cx="90" cy="90" r="70" pathLength="100" stroke-dasharray="${geo[i].len.toFixed(3)} ${(100 - geo[i].len).toFixed(3)}" stroke-dashoffset="${(-geo[i].off).toFixed(3)}" style="stroke:${it.color};animation-delay:${200 + i * 140}ms"><title>${esc(it.label)}: ${esc(it.text)}</title></circle>`).join('');
  const maskSegs = items.map((it, i) => `<circle cx="90" cy="90" r="70" fill="none" stroke="#fff" stroke-width="24" pathLength="100" stroke-dasharray="${geo[i].len.toFixed(3)} ${(100 - geo[i].len).toFixed(3)}" stroke-dashoffset="${(-geo[i].off).toFixed(3)}"/>`).join('');
  const N = 90;
  const ticks = Array.from({ length: N }, (_, j) => {
    const f = (j + 0.5) / N * 100, k = geo.findIndex(g => f >= g.off && f < g.off + g.p), ang = j / N * 2 * Math.PI - Math.PI / 2;
    const [x1, y1] = polar(90, 90, 87, ang), [x2, y2] = polar(90, 90, 93, ang);
    return `<line class="dn-tk" x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" style="--tc:${items[Math.max(0, k)].color};--d1:${300 + j * 12}ms;--d2:${(j * 3000 / N).toFixed(0)}ms"/>`;
  }).join('');
  const leg = items.map((it, i) => `<li data-dn-i="${i}" style="--i:${i}"><span class="dot" style="background:${it.color}"></span><span>${esc(it.label)}</span><span class="v">${esc(it.text)}</span><span class="p">${pct(it.v / tot)}</span></li>`).join('');
  return `<div class="donut"><svg viewBox="-8 -8 196 196" role="img" aria-label="${esc(center.l)}"><defs><mask id="${id}"><g transform="rotate(-90 90 90)">${maskSegs}</g></mask></defs>` +
    `<circle class="dn-wave" cx="90" cy="90" r="82"/><circle class="dn-wave" cx="90" cy="90" r="82" style="animation-delay:1.3s"/>` +
    `<g class="dn-breath">${ticks}<g transform="rotate(-90 90 90)"><circle cx="90" cy="90" r="70" style="fill:none;stroke:var(--surface-2);stroke-width:24"/>${segs}</g>` +
    `<circle class="dn-flow" cx="90" cy="90" r="70" pathLength="100" stroke-dasharray="0.45 2.55" mask="url(#${id})"/></g>` +
    `<text class="dn-v" x="90" y="92" text-anchor="middle"${String(center.v).length > 6 ? ` style="font-size:${Math.max(13, Math.round(22 * 6 / String(center.v).length))}px"` : ''}>${esc(center.v)}</text><text class="dn-l" x="90" y="112" text-anchor="middle">${esc(center.l)}</text></svg><ul class="dn-leg">${leg}</ul></div>`;
}

/* --- тепловая карта: строки — месторождения, столбцы — месяцы --- */
function heatmap(o) {
  const cols = o.cols;
  let h = `<div class="hm"><div class="hm-scroll"><div class="hm-g" style="grid-template-columns:minmax(52px,auto) repeat(${cols.length},minmax(30px,1fr))"><span></span>`;
  h += cols.map(c => `<span class="hm-h">${c.year ? `<i>${c.year}</i>` : ''}${c.label}</span>`).join('');
  o.rows.forEach((r, ri) => {
    h += `<span class="hm-r">${r.label}</span>`;
    cols.forEach((c, ci) => {
      const x = o.cell(r, c);
      if (!x) { h += `<span class="hm-c na" style="--i:${ci};--r:${ri}" data-tip="${esc(`<b>${FS(r.k)} · ${mLong(c.key)}</b>нет данных`)}"></span>`; return; }
      const a = x.d == null ? 0 : x.d >= 0 ? clamp(x.d / o.scale.pos, 0, 1) : clamp(-x.d / o.scale.neg, 0, 1);
      const bg = x.d == null ? 'var(--surface-2)' : `color-mix(in srgb,var(--${x.d >= 0 ? 'good' : 'bad'}) ${Math.round(8 + 37 * a)}%,var(--surface))`;
      h += `<span class="hm-c" style="--i:${ci};--r:${ri};background:${bg}" data-tip="${esc(x.tip)}">${x.t}</span>`;
    });
  });
  return h + `</div></div><div class="tip"></div></div><div class="hm-leg"><span>${o.legend[0]}</span><i class="hm-ramp"></i><span>${o.legend[1]}</span></div>`;
}


/* --- история добычи: помесячно по годам --- */
function monYears(k, key) {
  const ys = ['2026', '2025'], h = DATA.hist && DATA.hist[k];
  if (h && h[key]) for (let y = +h.to.slice(0, 4); y >= +h.from.slice(0, 4); y--) ys.push(String(y));
  return ys;
}
function monYear(k, key, y) {
  const p = DATA.prod[k];
  const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  if (y >= '2025') { const off = y === '2025' ? 0 : 12; const s = p.mon[key]; return s ? { months, plan: s.plan.slice(off, off + 12), fact: s.fact.slice(off, off + 12), last: p.last } : null; }
  const h = DATA.hist && DATA.hist[k];
  if (!h || !h[key] || y < h.from.slice(0, 4) || y > h.to.slice(0, 4)) return null;
  const i0 = (+y - +h.from.slice(0, 4)) * 12;
  return { months, plan: h[key].plan.slice(i0, i0 + 12), fact: h[key].fact.slice(i0, i0 + 12), last: h.to };
}
function annualPlan(k, key) {
  const out = {}, h = DATA.hist && DATA.hist[k], p = DATA.prod[k];
  if (h && h[key]) for (let y = +h.from.slice(0, 4); y <= +h.to.slice(0, 4); y++) { const r = monYear(k, key, String(y)); if (r.plan.every(v => v != null)) out[y] = sum(r.plan) / 1000; }
  const m = p.mon[key]; if (m && m.plan.slice(0, 12).every(v => v != null)) out['2025'] = sum(m.plan.slice(0, 12)) / 1000;
  return out;
}
function ysel(id, years, cur) {
  return `<label class="ysel"><span>Год</span><select data-sel="${id}">${years.map(y => `<option value="${y}"${y === cur ? ' selected' : ''}>${y}</option>`).join('')}</select></label>`;
}
document.addEventListener('change', e => { const t = e.target.closest && e.target.closest('select[data-sel]'); if (!t) return; S.sub[t.dataset.sel] = t.value; render('soft'); });

/* --- карта «план-факт» по месяцам: понятные ячейки с процентом и значениями --- */
const PF_BINS = [['g2', '≥ 105%'], ['g1', '100–105%'], ['a', '95–100%'], ['r1', '85–95%'], ['r2', '< 85%']];
const pfBin = q => q >= 1.05 ? 'g2' : q >= 1 ? 'g1' : q >= 0.95 ? 'a' : q >= 0.85 ? 'r1' : 'r2';
const pfBinD = d => d >= 0.02 ? 'g2' : d >= 0 ? 'g1' : d >= -0.02 ? 'a' : d >= -0.1 ? 'r1' : 'r2';
const MONTHS25 = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`);
const fmtV = v => v == null ? '—' : fmt(v, Math.abs(v) >= 100 ? 0 : 1);
function pfmap(o) {
  const cols = o.cols;
  let h = `<div class="hm pf"><div class="hm-scroll"><div class="hm-g" style="grid-template-columns:minmax(58px,auto) ${cols.map(c => c.total ? 'minmax(112px,1.5fr)' : `minmax(${o.minw || 62}px,1fr)`).join(' ')}"><span></span>`;
  h += cols.map(c => `<span class="hm-h${c.total ? ' tot' : ''}">${c.label}</span>`).join('');
  o.rows.forEach((r, ri) => {
    h += `<span class="hm-r${r.total ? ' tot' : ''}">${r.label}</span>`;
    cols.forEach((c, ci) => {
      const x = o.cell(r, c);
      const cls = `hm-c pf-c${c.total ? ' ctot' : ''}${r.total ? ' rtot' : ''}`;
      if (!x) { h += `<span class="${cls} na" style="--i:${ci};--r:${ri}" data-tip="${esc(`<b>${esc(r.name || r.k)} · ${c.total ? esc(c.label) : mLong(c.key)}</b>нет данных`)}"><small>нет данных</small></span>`; return; }
      h += `<span class="${cls} ${x.cls}" style="--i:${ci};--r:${ri}" data-tip="${esc(x.tip)}"><b>${x.main}</b>${x.sub ? `<small>${x.sub}</small>` : ''}</span>`;
    });
  });
  const leg = (o.bins || PF_BINS).map(([c, l]) => `<span><i class="pf-sw ${c}"></i>${l}</span>`).join('') +
    (o.future ? `<span><i class="pf-sw fut"></i>впереди — только план</span>` : '') + (o.anomaly ? `<span><i class="pf-sw an"></i>* план аномально низкий</span>` : '');
  return h + `</div></div><div class="tip"></div></div><div class="pf-leg">${leg}</div>`;
}
/* ячейка «план-факт» для объёмов */
function pfCellVol(name, label, f, pl, unit, opts = {}) {
  const head = `<b>${esc(name)} · ${esc(label)}</b>`;
  if (opts.future) return pl ? { cls: 'fut', main: 'план', sub: fmtV(pl), tip: head + tipRow('План', `${fmtV(pl)} ${unit}`) + 'Месяц ещё не наступил или факта пока нет' } : null;
  if (f == null || !pl) return f == null ? null : { cls: 'an', main: '—', sub: fmtV(f), tip: head + tipRow('Факт', `${fmtV(f)} ${unit}`) + 'План не задан' };
  const q = f / pl, dev = f - pl;
  const tip = head + tipRow('План', `${fmtV(pl)} ${unit}`) + tipRow('Факт', `${fmtV(f)} ${unit}`) + tipRow('Отклонение', `${dev >= 0 ? '+' : ''}${fmtV(dev)} ${unit}`) + tipRow('Выполнение', pct(q));
  if (opts.anomaly) return { cls: 'an', main: '*', sub: `${fmtV(f)} / ${fmtV(pl)}`, tip: tip + 'План аномально низкий (капремонт или перенос работ) — процент не информативен' };
  return { cls: pfBin(q), main: pct(q, 0), sub: `${fmtV(f)} / ${fmtV(pl)}`, tip };
}
/* добыча нефти: одна таблица на год (2026, 2025 и история, где она есть) */
function prodPF(year) {
  const M = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const R0 = {};
  FIELDS.forEach(k => {
    const r = monYear(k, 'oil', year);
    if (!r) { R0[k] = null; return; }
    const ap = avg(r.plan.filter(v => v != null));
    R0[k] = M.map((m, j) => ({ m, f: m <= r.last ? r.fact[j] : null, pl: r.plan[j], fut: m > r.last, an: !!(r.plan[j] && r.plan[j] <= ap * 0.3) }));
  });
  const have = FIELDS.filter(k => R0[k]);
  const lastAll = have.map(k => DATA.prod[k].last).sort()[0];
  const n = year === '2026' ? MONTHS26.filter(m => m <= lastAll).length : 12;
  const cols = M.map(m => ({ key: m, label: MN[+m.slice(5) - 1] })).concat([{ key: 'tot', total: true, label: year === '2026' ? `Итого ${ytdLabel(n).replace(' 2026', '')}` : `Итого ${year}` }]);
  const rows = FIELDS.map(k => ({ k, name: FN(k), label: `${dotHTML(k)}${FS(k)}${R0[k] ? '' : '<small class="pf-nod">только годовые итоги</small>'}` }));
  if (have.length === FIELDS.length) rows.push({ k: 'all', name: 'Все месторождения', label: 'Итого', total: true });
  return pfmap({
    cols, rows, future: year === '2026', anomaly: true, minw: 76,
    cell: (r, c) => {
      if (!r.total && !R0[r.k]) return { cls: 'na', main: '', sub: '', tip: `<b>${esc(r.name)} · ${year}</b>За этот год есть только годовые итоги` };
      if (c.total) {
        const pick = rr => rr.filter(x => x.f != null && !x.fut).slice(0, n);
        const parts = r.total ? FIELDS.map(k => pick(R0[k])) : [pick(R0[r.k])];
        return pfCellVol(r.name, c.label, sum(parts.flat().map(x => x.f)), sum(parts.flat().map(x => x.pl)), 'тыс. т');
      }
      const j = M.indexOf(c.key);
      if (r.total) {
        const xs = FIELDS.map(k => R0[k][j]);
        if (xs.every(x => x.fut)) return pfCellVol(r.name, mLong(c.key), null, sum(xs.map(x => x.pl)), 'тыс. т', { future: true });
        if (xs.some(x => x.f == null)) return null;
        return pfCellVol(r.name, mLong(c.key), sum(xs.map(x => x.f)), sum(xs.map(x => x.pl)), 'тыс. т');
      }
      const x = R0[r.k][j];
      return pfCellVol(r.name, mLong(c.key), x.f, x.pl, 'тыс. т', { future: x.fut, anomaly: x.an });
    }
  });
}
function prodPFBlock() {
  const years = [...new Set(FIELDS.flatMap(k => monYears(k, 'oil')))].sort().reverse();
  const yr = years.includes(sub('pfProdYear', '2026')) ? sub('pfProdYear', '2026') : '2026';
  const how = 'Как читать: сверху — выполнение плана, снизу — <b>факт / план</b>. Наведите на ячейку для подробностей.';
  const hist = years.length > 2 ? ` Помесячная история есть с ${years[years.length - 1]} года (${FIELDS.filter(k => monYears(k, 'oil').length > 2).map(FS).join(', ')}); по остальным — только годовые итоги.` : '';
  return panel('Добыча нефти: план и факт по месяцам', 'тыс. т', `<p class="pf-how">${how}</p>${prodPF(yr)}`, 'Цвет — выполнение плана месяца. * — месяц с аномально низким планом (капремонт), процент там не информативен.' + hist, ysel('pfProdYear', years, yr));
}

/* реализация нефти 2026 */
function mkPF() {
  const cols = MONTHS26.map(m => ({ key: m, label: MN[+m.slice(5) - 1] })).concat([{ key: 'tot', total: true, label: 'Итого с нач. года' }]);
  const rows = FIELDS.map(k => ({ k, name: FN(k), label: `${dotHTML(k)}${FS(k)}` }));
  return pfmap({
    cols, rows, future: true, anomaly: true, minw: 66,
    cell: (r, c) => {
      const pr = DATA.mk[r.k].products[0], st = mkStats(pr), u = pr.unit;
      if (c.total) return pfCellVol(r.name, `янв–${MN[st.li]} 2026`, st.f, st.p, u);
      const j = MONTHS26.indexOf(c.key);
      const pl = sum(pr.dirs.map(d => d.plan[j])), hasF = pr.dirs.some(d => d.fact[j] != null);
      const f = hasF ? sum(pr.dirs.map(d => d.fact[j])) : null;
      const ap = avg(MONTHS26.map((_, i) => sum(pr.dirs.map(d => d.plan[i]))));
      if (j > st.li) return pfCellVol(r.name, mLong(c.key), null, pl, u, { future: true });
      return pfCellVol(r.name, mLong(c.key), f, pl, u, { anomaly: pl <= ap * 0.3 });
    }
  });
}
/* надёжность: эффективность, факт против плана */
function relPF(year) {
  const M = year === '2025' ? MONTHS25 : MONTHS26;
  const last = LAST_COMMON();
  const cols = M.map(m => ({ key: m, label: MN[+m.slice(5) - 1] })).concat([{ key: 'tot', total: true, label: year === '2025' ? 'Среднее 2025' : 'Среднее с нач. года' }]);
  const rows = FIELDS.map(k => ({ k, name: FN(k), label: `${dotHTML(k)}${FS(k)}` }));
  const get = (k, m) => DATA.rel[k].pts.find(x => x[0] === m);
  return pfmap({
    cols, rows, future: year !== '2025', anomaly: true, minw: 60, bins: [['g2', '≥ +2 п.п.'], ['g1', '0…+2 п.п.'], ['a', '0…−2 п.п.'], ['r1', '−2…−10 п.п.'], ['r2', 'ниже −10 п.п.']],
    cell: (r, c) => {
      const head = l => `<b>${esc(r.name)} · ${esc(l)}</b>`;
      if (c.total) {
        const ps = M.filter(m => m <= last).map(m => get(r.k, m)).filter(p => p && p[2] != null && !(p[1] > 1.05));
        if (!ps.length) return null;
        const f = avg(ps.map(p => p[2])), pl = avg(ps.map(p => p[1]).filter(v => v));
        return { cls: pl ? pfBinD(f - pl) : 'an', main: pct(f, 0), sub: pl ? `план ${pct(pl, 0)}` : '', tip: head(c.label) + tipRow('Факт, среднее', pct(f)) + (pl ? tipRow('План, среднее', pct(pl)) : '') + tipRow('Месяцев с фактом', ps.length) };
      }
      const p = get(r.k, c.key);
      if (!p) return c.key > last ? { cls: 'fut', main: '—', sub: '', tip: head(mLong(c.key)) + 'Плана и факта пока нет' } : null;
      if (p[1] > 1.05) return { cls: 'an', main: '*', sub: p[2] != null ? `факт ${pct(p[2], 0)}` : '', tip: head(mLong(c.key)) + tipRow('План', pct(p[1])) + (p[2] != null ? tipRow('Факт', pct(p[2])) : '') + 'План выше 100% — похоже на ошибку в данных, месяц не учитывается в среднем' };
      if (c.key > last || p[2] == null) return p[1] ? { cls: 'fut', main: 'план', sub: pct(p[1], 0), tip: head(mLong(c.key)) + tipRow('План', pct(p[1])) + 'Факта пока нет' } : { cls: 'fut', main: '—', sub: '', tip: head(mLong(c.key)) + 'Плана и факта пока нет' };
      const d = p[1] ? p[2] - p[1] : null;
      return { cls: d == null ? 'an' : pfBinD(d), main: pct(p[2], 0), sub: p[1] ? `план ${pct(p[1], 0)}` : '', tip: head(mLong(c.key)) + tipRow('Факт', pct(p[2])) + (p[1] ? tipRow('План', pct(p[1])) + tipRow('Разница', `${d >= 0 ? '+' : ''}${fmtF(d * 100, 1)} п.п.`) : '') };
    }
  });
}
/* блок с переключателем: 2025 скрыт по умолчанию */
function pfBlock(id, title, unit, build, note, how) {
  const mode = sub(id, '2026');
  const sw = seg(id, [{ v: '2026', t: 'Только 2026' }, { v: 'both', t: 'Показать 2025' }], mode);
  const body = (mode === 'both' ? `<p class="pf-yr">2025 год</p>${build('2025')}<p class="pf-yr">2026 год</p>` : '') + build('2026');
  return panel(title, unit, `<p class="pf-how">${how || 'Как читать: сверху — выполнение плана, снизу — <b>факт / план</b>. Наведите на ячейку для подробностей.'}</p>${body}`, note, sw);
}


/* ============================================================
   Экономика v2: обзор, схема раздела продукции, CAPEX/OPEX, денежные потоки, показатели
   ============================================================ */
const ECON_SRC = new Proxy({}, { get: (_, k) => `книга ${FS(k)}` });
const KOR = () => ((DATA.geo.Y.objects || [])[1] || {}).obj || '';
function grpRow(k, re) { const e = DATA.econ && DATA.econ[k]; return e ? e.grp.rows.find(r => re.test(r.name)) : null; }
const ECON_PAL = ['var(--c1)', 'var(--c3)', 'var(--c5)', 'var(--c6)', 'var(--c4)'];
const fm = v => v == null || isNaN(v) ? '—' : fmtF(v, Math.abs(v) >= 100 ? 0 : 1);
/* выбор диапазона лет */
function yrRange(id, years, def) {
  const a = sub(id + 'A', def[0]), b = sub(id + 'B', def[1]);
  const from = years.includes(a) ? a : def[0], to = years.includes(b) ? b : def[1];
  const opt = cur => years.map(y => `<option value="${y}"${y === cur ? ' selected' : ''}>${y}</option>`).join('');
  return { from: +from, to: +Math.max(+from, +to), html: `<div class="yr-range" role="group" aria-label="Период"><span>Период</span><select data-sel="${id}A" aria-label="С года">${opt(from)}</select><i>—</i><select data-sel="${id}B" aria-label="По год">${opt(to)}</select></div>` };
}
/* ---------- обзор ---------- */
function econOverview(r) {
  const inR = y => +y >= r.from && +y <= r.to;
  // годовые ряды — млн т и млрд м³; 2026 год — факт с начала года из помесячных данных (тыс. т и млн м³ → /1000)
  const ann = (k, key, monKey) => { const A = DATA.prod[k].annual[key] || {}; let v = sum(Object.keys(A).filter(inR).map(y => A[y] || 0));
    if (inR(2026) && DATA.prod[k].mon[monKey]) v += sum(DATA.prod[k].mon[monKey].fact.slice(12).map(x => x || 0)) / 1000; return v; };
  const oil = FIELDS.map(k => ann(k, 'oil', 'oil'));
  const gas = FIELDS.map(k => ann(k, 'gas', 'agas'));
  const col = (k, re) => { const S = DATA.econ[k].scheme; const i = S.cols.findIndex(c => re.test(c)); return i < 0 ? 0 : sum(S.rows.filter(x => inR(x.y)).map(x => x.v[i] || 0)); };
  const rep = FIELDS.map(k => { const C = DATA.econ[k].cash; const i = C.cols.findIndex(c => /Республики/.test(c)); return i < 0 ? 0 : sum(C.rows.filter(x => inR(x.y)).map(x => x.v[i] || 0)); });
  const cashCol = (k, re) => { const C = DATA.econ[k].cash; const i = C.cols.findIndex(c => re.test(c)); return i < 0 ? null : sum(C.rows.filter(x => inR(x.y)).map(x => x.v[i] || 0)); };
  const kmg = FIELDS.map(k => cashCol(k, /без НУиВ/) ?? cashCol(k, /на долю КМГ/) ?? col(k, /на долю KMG/));
  const dn = (vals, unit, center) => donut(FIELDS.map((k, i) => ({ label: FS(k), v: Math.max(0, vals[i]), color: FC(k), text: `${fm(vals[i])} ${unit}` })), { v: fm(sum(vals)), l: center });
  return `<div class="econ-donuts">
    ${panel('Добыча нефти', 'млн т', dn(oil, 'млн т', 'млн т'), `Сумма за ${r.from}–${r.to}; 2026 год — факт с начала года. По годам ряды начинаются: ${FIELDS.map(k => `${FS(k)} — с ${Object.keys(DATA.prod[k].annual.oil)[0]}`).join(', ')}.`)}
    ${panel('Добыча газа', 'млрд м³', dn(gas, 'млрд м³', 'млрд м³'), `Сумма за ${r.from}–${r.to}; 2026 год — факт с начала года.`)}
    ${panel('Выплаты Республике', 'млн $', dn(rep, 'млн $', 'млн $'))}
    ${panel('ЧДП / дивиденды, доля КМГ', 'млн $', dn(kmg, 'млн $', 'млн $'), 'ТШО — дивиденды на долю КМГ без НУиВ (за вычетом налога у источника выплаты).' + (kmg.some(v => v < 0) ? ' Отрицательная сумма — проект в инвестиционной фазе за выбранный период; на диаграмме показана как 0.' : ''))}
  </div>`;
}
function liftChart() {
  const yr = sub('liftY', '2026'), j = yr === '2025' ? 1 : 2;
  const parts = ['Персонал', 'Ремонт', 'Прочие'], pal = ['var(--c6)', 'var(--c3)', 'var(--c1)'];
  return panel('Лифтинг затраты', '$/барр.', chartBox({ title: 'Лифтинг', cats: FIELDS.map(FS),
    series: parts.map((p, i) => ({ name: p, color: pal[i], values: FIELDS.map(k => (DATA.econ[k].lift.find(r => r[0] === p) || [])[j] ?? null), unit: '$/барр.', stack: 'l' })) }),
    `${yr === '2025' ? 'Факт 2025 года' : 'План на 2026 год'}. Единицы — $/барр.`, seg('liftY', [{ v: '2025', t: '2025' }, { v: '2026', t: '2026' }], yr));
}
/* --- сводные кольца по шаблону «Главная страница экономика КНП» --- */
const mainYears = () => [...new Set(FIELDS.flatMap(k => Object.keys((DATA.econMain || { rows: {} }).rows[k] || {})))].sort();
function mainVal(k, y, i) {
  if (y === '2026' && i < 2) { const mm = DATA.prod[k].mon[i ? 'agas' : 'oil']; return mm ? sum(mm.fact.slice(12).map(x => x || 0)) : null; }
  const row = ((DATA.econMain || { rows: {} }).rows[k] || {})[y]; return row ? row[i] : null;
}
const mainSum = (k, r, i) => {
  if (i === 0 && r.from <= +mainYears()[0] && r.to >= 2026) { const c = cumOilThrough(k); if (c) return c.v; }
  return sum(mainYears().filter(y => +y >= r.from && +y <= r.to).map(y => mainVal(k, y, i) || 0));
};
function mainDonut(r, i, unit, title, note) {
  const vals = FIELDS.map(k => mainSum(k, r, i));
  return panel(title, unit, donut(FIELDS.map((k, n) => ({ label: FS(k), v: Math.max(0, vals[n]), color: FC(k), text: `${fm(vals[n])} ${unit}` })), { v: fm(sum(vals)), l: unit }), note);
}
function prodDonuts() {
  const ys = mainYears(), r = yrRange('pMain', ys, [ys[0], '2026']);
  const n26 = MONTHS26.filter(m => m <= LAST_COMMON()).length;
  const note = `${r.from}–${Math.min(r.to, 2025)} — годовые данные; 2026 год — факт за ${n26} мес.`;
  const cuD = r.from <= +ys[0] && r.to >= 2026 ? cumOilThrough('D') : null;
  const noteCum = cuD ? ` ${FS('D')} за весь период — накопленная добыча на ${cumDateLabel(cuD.ym)} плюс факт последующих месяцев.` : '';
  return `<h3 class="sub-h">Накопленная добыча</h3><div class="econ-range">${r.html}</div><div class="econ-donuts">${mainDonut(r, 0, 'тыс. т', 'Добыча нефти', note + noteCum)}${mainDonut(r, 1, 'млн м³', 'Добыча газа', note)}</div>`;
}

/* --- Free cash flow и цена безубыточности (шаблон «Главная страница экономика КНП») --- */
function fcfBlock() {
  const F = (DATA.econMain || {}).fcf || []; if (!F.length) return { chart: '', table: '' };
  const rows = FIELDS.flatMap(k => F.filter(x => x.k === k).sort((a, b) => a.y - b.y).map((x, i, arr) => ({ cls: i === arr.length - 1 ? 'grp-end' : '', cells: [i === 0 ? `<span class="dot" style="background:${FC(k)};margin-right:6px"></span><b>${FS(k)}</b>` : '', `${x.y}${x.y === 2026 ? '*' : ''}`, x.fcf == null ? null : fmtF(x.fcf, 0), x.beNP == null ? null : fmtF(x.beNP, 0), x.beCF == null ? null : fmtF(x.beCF, 0)] })));
  const ys = [...new Set(F.map(x => x.y))].sort();
  const ch = chartBox({ title: 'Free cash flow', cats: FIELDS.map(FS), series: ys.map((y, i) => ({ name: y === 2026 ? `${y} (план)` : String(y), color: ['var(--c8)', 'var(--c3)', 'var(--c1)'][i] || 'var(--c2)', hatch: y === 2026, values: FIELDS.map(k => (F.find(x => x.k === k && x.y === y) || {}).fcf ?? null), unit: 'млн $' })) });
  return { chart: panel('Free cash flow по годам', 'млн $', ch, '2026 год — плановые показатели.'), table: panel('Free cash flow и цена безубыточности', '', table([{ t: 'Оператор' }, { t: 'Год' }, { t: 'Free CF, млн $', v: true }, { t: 'Breakeven по P&L, $/bbl', v: true }, { t: 'Breakeven по CF, $/bbl', v: true }], rows), '*2026 год — плановые показатели.') };
}

/* --- лифтинг затраты: столбцы с подписями сегментов и итогом --- */
function liftBars() {
  const yr = sub('liftY', '2026'), j = yr === '2025' ? 1 : 2;
  const parts = [['Персонал', 'var(--c6)'], ['Ремонт', 'var(--c3)'], ['Прочие', 'var(--c1)']];
  const D_ = FIELDS.map(k => parts.map(([p]) => (DATA.econ[k].lift.find(x => x[0] === p) || [])[j] || 0));
  const tot = D_.map(a => sum(a)), max = Math.max(...tot) * 1.28 || 1;
  const W = 560, H = 290, L = 34, B = 34, T = 20, bw = 74, gap = (W - L - FIELDS.length * bw) / (FIELDS.length + 1);
  const y = v => H - B - v / max * (H - B - T);
  const ticks = [0, 2, 4, 6, 8, 10, 12].filter(v => v <= max);
  let g = ticks.map(v => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="lb-grid"/><text class="lb-ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  FIELDS.forEach((k, i) => {
    const x = L + gap + i * (bw + gap); let acc = 0;
    const segs = parts.map(([p, c], n) => { const v = D_[i][n], y1 = y(acc + v), h = y(acc) - y1; acc += v;
      return `<rect x="${x}" y="${y1}" width="${bw}" height="${Math.max(0, h)}" style="fill:${c}"/>${h > 16 ? `<g class="lb-lab"><rect x="${x + bw / 2 - 17}" y="${y1 + h / 2 - 9}" width="34" height="18" rx="4"/><text x="${x + bw / 2}" y="${y1 + h / 2 + 4}" text-anchor="middle">${fmtF(v, 1)}</text></g>` : ''}`; }).join('');
    g += `<g class="lb-bar" style="animation-delay:${150 + i * 120}ms"><title>${esc(FS(k))}: ${parts.map(([p], n) => `${p} ${fmtF(D_[i][n], 2)}`).join(', ')}; итого ${fmtF(tot[i], 2)} $/барр.</title>${segs}</g>
      <text class="lb-tl" x="${x + bw / 2}" y="${y(tot[i]) - 22}" text-anchor="middle">итого</text><text class="lb-tot" x="${x + bw / 2}" y="${y(tot[i]) - 7}" text-anchor="middle">${fmtF(tot[i], 2)}</text>
      <text class="lb-x" x="${x + bw / 2}" y="${H - B + 18}" text-anchor="middle">${esc(FS(k))}</text>`;
  });
  const leg = parts.map(([p, c]) => `<span><i style="background:${c}"></i>${p}</span>`).join('') + `<span class="lb-sum">Итого лифтинг — над столбцом</span>`;
  return panel('Лифтинг затраты', '$/барр.', `<div class="lb-leg">${leg}</div><svg class="lb-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Лифтинг затраты">${g}</svg>`,
    `${yr === '2025' ? 'Факт 2025 года' : 'План на 2026 год'}. Над столбцом — итого лифтинг затрат. Единицы — $/барр.`, seg('liftY', [{ v: '2025', t: '2025' }, { v: '2026', t: '2026' }], yr));
}

/* ---------- схема раздела продукции (SVG, анимированная) ---------- */
function schemeSVG(k, r) {
  const S = DATA.econ[k].scheme, inR = y => y >= r.from && y <= r.to;
  const V = re => { const i = S.cols.findIndex(c => re.test(c)); return i < 0 ? null : sum(S.rows.filter(x => inR(x.y)).map(x => x.v[i] || 0)); };
  const nodes = [], edges = [];
  const N = (id, x, y, w, h, label, val, cls) => { if (val == null) return; nodes.push({ id, x, y, w, h, label, val, cls }); };
  const E = (a, b, pct, mode) => edges.push({ a, b, pct, mode });
  const ratio = (a, b) => a != null && b ? a / b : null;
  let partners = [];
  if (k !== 'Y') {
    const gross = V(/^Валовая выручка/), prior = V(/^Приоритетный платеж/), net0 = V(/^Чистая выручка/), net = net0 != null ? net0 : gross;
    const cost = V(/^Cost Oil/), prof = V(/^Profit Oil$/), poc = V(/^Profit Oil Подрядчика/), pos = V(/^Profit Oil Государства/);
    const rec = V(/^Поступления Подрядчика/), capex = V(/^Capex/), opex = V(/^Opex/), ncf = V(/^Чистый денежный поток/);
    const tax = V(/^Налоги/), bon = V(/^Бонусы/), soc = V(/^Соцпроекты/), state = V(/^Государство/);
    const hasPrior = prior != null && Math.abs(prior) > 0.5;
    const R = [10, 124, 238, 352, 480, 600, 740];
    N('gross', 450, R[0], 300, 62, 'Валовая выручка', gross, 'rev');
    if (hasPrior) { N('prior', 880, R[1], 270, 58, 'Приоритетный платёж', prior, 'st'); N('net', 300, R[1], 300, 58, 'Чистая выручка', net, 'rev'); E('gross', 'net', ratio(net, gross)); E('gross', 'prior', ratio(prior, gross)); }
    const top = hasPrior ? 'net' : 'gross', base = hasPrior ? net : gross;
    N('cost', 220, R[2], 300, 58, 'Cost Oil', cost, 'ct'); N('profit', 620, R[2], 290, 58, 'Profit Oil', prof, 'rev');
    E(top, 'cost', ratio(cost, base)); E(top, 'profit', ratio(prof, base));
    N('poc', 580, R[3], 300, 58, 'Profit Oil Подрядчика', poc, 'ct'); N('pos', 900, R[3], 260, 58, 'Profit Oil Государства', pos, 'st');
    E('profit', 'poc', ratio(poc, prof)); E('profit', 'pos', ratio(pos, prof));
    N('rec', 220, R[4], 300, 62, 'Поступления Подрядчика', rec, 'ct2');
    E('cost', 'rec', null); E('poc', 'rec', null, 'side');
    N('capex', 0, R[4] - 14, 180, 46, 'Capex', capex, 'cx'); N('opex', 0, R[4] + 42, 180, 46, 'Opex', opex, 'cx');
    E('rec', 'capex', null, 'left'); E('rec', 'opex', null, 'left');
    N('ncf', 220, R[5], 300, 58, 'Чистый денежный поток Подрядчика', ncf, 'ct2');
    E('rec', 'ncf', null);
    N('tax', 600, R[4] - 30, 250, 46, `Налоги (по доле ${KMGK()})`, tax, 'st'); N('bon', 600, R[4] + 26, 250, 46, 'Бонусы', bon, 'st'); N('soc', 600, R[4] + 82, 250, 46, 'Соцпроекты', soc, 'st');
    E('rec', 'tax', null, 'right'); E('rec', 'bon', null, 'right'); E('rec', 'soc', null, 'right');
    N('state', 900, R[4] + 10, 260, 62, 'Государство', state, 'st2');
    ['tax', 'bon', 'soc', 'pos'].forEach(x => E(x, 'state', null, x === 'pos' ? 'down' : 'right'));
    if (hasPrior) E('prior', 'state', null, 'rightdown');
    partners = S.cols.filter(c => /^на (долю )?/.test(c)).map(c => ({ c, v: V(new RegExp('^' + c.replace(/[()]/g, '\\$&') + '$')) }));
    const pw = Math.min(220, (1180 - (partners.length - 1) * 12) / partners.length), px0 = (1180 - (partners.length * pw + (partners.length - 1) * 12)) / 2;
    partners.forEach((p, i) => { N('p' + i, px0 + i * (pw + 12), R[6], pw, 58, p.c.replace(/^на (долю )?/, 'на долю '), p.v, 'pt'); E('ncf', 'p' + i, ratio(p.v, ncf), 'fan'); });
  } else {
    const inc = V(/^Общий доход/), cost = V(/^Всего расходы/), roy = V(/^Роялти$/), opx = V(/^Opex/), trn = V(/^Транспортные/), am = V(/^Амортизация/), oth = V(/^Другие расходы/);
    const pbt = V(/^Прибыль до/), cit = V(/^КПН/), np = V(/^Чистая прибыль/), plusA = V(/^\.\+Амортизация/), minusC = V(/^\.-Capex/), taxes = V(/^Налоги и роялти/), div = V(/^Дивиденты партнерам/);
    const R = [10, 124, 250, 380, 540];
    N('inc', 450, R[0], 300, 62, 'Общий доход', inc, 'rev');
    N('cost', 40, R[1], 300, 58, 'Всего расходы', cost, 'ct'); N('roy', 390, R[1], 190, 58, 'Роялти', roy, 'st'); N('pbt', 640, R[1], 320, 58, 'Прибыль до налогообложения', pbt, 'rev');
    E('inc', 'cost', ratio(cost, inc)); E('inc', 'roy', ratio(roy, inc)); E('inc', 'pbt', ratio(pbt, inc));
    [['opx', 'Opex', opx], ['trn', 'Транспорт', trn], ['am', 'Амортизация', am], ['oth', 'Другие', oth]].forEach(([id, l, v], i) => { N(id, 34 + i * 150, R[2], 140, 50, l, v, 'cx'); E('cost', id, ratio(v, cost), 'fan'); });
    N('np', 640, R[2], 260, 58, 'Чистая прибыль', np, 'ct2'); N('cit', 940, R[2], 230, 58, 'КПН', cit, 'st');
    E('pbt', 'np', ratio(np, pbt)); E('pbt', 'cit', ratio(cit, pbt));
    N('pa', 330, R[3] - 12, 210, 46, '+ Амортизация', plusA, 'ct'); N('mc', 330, R[3] + 44, 210, 46, '− Capex', minusC != null ? -Math.abs(minusC) : null, 'cx');
    N('div', 640, R[3], 260, 62, 'Дивиденды партнёрам', div, 'ct2');
    E('np', 'div', null); E('pa', 'div', null, 'right'); E('mc', 'div', null, 'right');
    N('state', 940, R[3], 230, 62, 'Государство', taxes, 'st2');
    E('cit', 'state', null); E('roy', 'state', null, 'roy');
    partners = S.cols.filter(c => /^на /.test(c)).map(c => ({ c, v: V(new RegExp('^' + c.replace(/[()]/g, '\\$&') + '$')) }));
    const pw = 260;
    partners.forEach((p, i) => { N('p' + i, 40 + i * (pw + 30), R[4], pw, 58, p.c.replace(/^на (долю )?/, 'на долю '), p.v, 'pt'); E('div', 'p' + i, ratio(p.v, div), 'fan'); });
    const ki = partners.findIndex(p => /KMG|КМГ/.test(p.c)), kn = V(/^КМГ без НУиВ$/);
    if (ki >= 0 && kn != null) { N('kmgnet', 40 + ki * (pw + 30), R[4] + 96, pw, 50, 'КМГ без НУиВ (за вычетом налога)', kn, 'ct2'); E('p' + ki, 'kmgnet', ratio(kn, partners[ki].v)); }
  }
  const by = Object.fromEntries(nodes.map(n => [n.id, n]));
  const H = Math.max(...nodes.map(n => n.y + n.h)) + 14;
  const path = e => {
    const a = by[e.a], b = by[e.b]; if (!a || !b) return '';
    const ax = a.x + a.w / 2, ay = a.y + a.h, bx = b.x + b.w / 2, by_ = b.y;
    if (e.mode === 'left') return `M${a.x} ${a.y + a.h / 2} H${b.x + b.w + 10} V${b.y + b.h / 2} H${b.x + b.w}`;
    if (e.mode === 'right') return `M${a.x + a.w} ${a.y + a.h / 2} H${b.x - 30} V${b.y + b.h / 2} H${b.x}`;
    if (e.mode === 'side') return `M${a.x + (a.x > b.x ? 0 : a.w)} ${a.y + a.h / 2} H${b.x + b.w / 2 + (a.x > b.x ? 40 : -40)} V${b.y}`;
    if (e.mode === 'rightdown') return `M${a.x + a.w} ${a.y + a.h / 2} H${b.x + b.w + 14} V${b.y + b.h / 2} H${b.x + b.w}`;
    if (e.mode === 'roy') return `M${a.x + a.w} ${a.y + a.h / 2} H610 V${b.y - 36} H${b.x + 40} V${b.y}`;
    if (e.mode === 'long') return `M${ax} ${ay} V${ay + 150} H${b.x + 30} V${b.y}`;
    const my = e.mode === 'fan' ? b.y - 26 : (ay + by_) / 2;
    return `M${ax} ${ay} V${my} H${bx} V${by_}`;
  };
  const lbl = e => { if (e.pct == null || !isFinite(e.pct)) return ''; const b = by[e.b], a = by[e.a]; if (!b || !a) return '';
    const t = pct(e.pct, e.mode === 'fan' || Math.abs(e.pct) < 0.05 ? 2 : 0), w = t.length * 7.2 + 14;
    const x = b.x + b.w / 2, y = e.mode === 'fan' ? b.y - 26 : (a.y + a.h + b.y) / 2;
    return `<g class="sc-pill"><rect x="${x - w / 2}" y="${y - 10}" width="${w}" height="20" rx="10"/><text x="${x}" y="${y + 4.2}" text-anchor="middle">${t}</text></g>`; };
  const ord = id => nodes.findIndex(n => n.id === id);
  edges.forEach(e => { const A = by[e.a], B = by[e.b]; e.v = A && B ? (['rec', 'state', 'div'].includes(e.b) ? A.val : B.val) : null; });
  const E2 = edges.filter(e => by[e.a] && by[e.b]);
  const svg = `<svg class="scheme fl-svg" viewBox="0 0 1180 ${H}" role="img" aria-label="Схема раздела продукции"><defs><marker id="arw${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="sc-arw"/></marker></defs>
    ${E2.map((e, i) => { const d = path(e); return d ? `<g class="fl-e sc-e" data-e="${i}" data-a="${e.a}" data-b="${e.b}"><path class="fl-hit" d="${d}"/><path class="sc-edge" pathLength="1" d="${d}" marker-end="url(#arw${k})" style="animation-delay:${200 + Math.max(ord(e.a), ord(e.b)) * 70}ms"/></g>` : ''; }).join('')}
    ${E2.map(lbl).join('')}
    ${nodes.map((n, i) => `<g class="sc-node ${n.cls} fl-n" data-n="${n.id}" tabindex="0" role="button" aria-label="${esc(n.label)}: ${fm(n.val)} млн $" style="animation-delay:${i * 70}ms"><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="8"/><text class="sc-v scu${n.h < 50 ? ' sm' : ''}" x="${n.x + n.w / 2}" y="${n.y + n.h / 2 - 3}">${fm(n.val)}</text><text class="sc-l" x="${n.x + n.w / 2}" y="${n.y + n.h - 8}">${esc(n.label)}${n.w >= 230 ? ', млн $' : ''}</text></g>`).join('')}
  </svg>`;
  const NOTE = { rec: 'Cost Oil + Profit Oil Подрядчика', state: 'Profit Oil Государства + налоги + бонусы + соцпроекты (+ приоритетный платёж, если есть)', ncf: 'Поступления − Capex − Opex − платежи государству', div: 'Чистая прибыль + амортизация − Capex', mc: 'Вычитается при расчёте дивидендов' };
  FLOW_DATA[k] = { nodes: nodes.map(n => ({ id: n.id, label: n.label, val: n.val, note: NOTE[n.id] || '' })), edges: E2.map(e => ({ a: e.a, b: e.b, v: e.v, pct: e.pct })) };
  return `<div class="flow sc-flow" data-k="${k}"><div class="fl-tools"><span></span><div><button type="button" class="fl-btn" data-fl="reset">Сбросить выделение</button><button type="button" class="fl-btn" data-fl="full">Во весь экран</button></div></div>
    <div class="fl-scroll sc-scroll">${svg}</div><div class="tip fl-tip"></div><div class="fl-detail" hidden></div></div>`;
}
/* ============================================================
   Схема раздела продукции v3: поточная диаграмма по этапам (Sankey-стиль)
   ============================================================ */
const FLOW_DATA = {};
const FLOW_C = { rev: '#12304A', flow: '#2476B9', cost: '#F39B45', gov: '#20A675', neg: '#D85C5C', part: '#8291A5' };
function flowModel(k, r) {
  const S = DATA.econ[k].scheme, inR = y => y >= r.from && y <= r.to;
  const V = re => { const i = S.cols.findIndex(c => re.test(c)); return i < 0 ? null : sum(S.rows.filter(x => inR(x.y)).map(x => x.v[i] || 0)); };
  const nodes = [], edges = [];
  const N = (id, col, label, val, kind, note) => { if (val == null) return; nodes.push({ id, col, label, val, kind: val < 0 && kind !== 'gov' ? 'neg' : kind, note }); };
  const E = (a, b, v) => edges.push({ a, b, v });
  let stages, kpi;
  if (k !== 'Y') {
    const gross = V(/^Валовая выручка/), prior = V(/^Приоритетный платеж/), net0 = V(/^Чистая выручка/);
    const hasPrior = prior != null && Math.abs(prior) > 0.5, net = net0 != null ? net0 : gross;
    const cost = V(/^Cost Oil/), prof = V(/^Profit Oil$/), poc = V(/^Profit Oil Подрядчика/), pos = V(/^Profit Oil Государства/);
    const rec = V(/^Поступления Подрядчика/), capex = V(/^Capex/), opex = V(/^Opex/), ncf = V(/^Чистый денежный поток/);
    const tax = V(/^Налоги/), bon = V(/^Бонусы/), soc = V(/^Соцпроекты/), state = V(/^Государство/);
    const c0 = hasPrior ? 1 : 0;
    N('gross', 0, 'Валовая выручка', gross, 'rev');
    if (hasPrior) { N('prior', 1, 'Приоритетный платёж', prior, 'gov'); N('net', 1, 'Чистая выручка', net, 'flow'); E('gross', 'prior', prior); E('gross', 'net', net); }
    const top = hasPrior ? 'net' : 'gross';
    N('profit', 1 + c0, 'Profit Oil', prof, 'flow'); N('cost', 1 + c0, 'Cost Oil', cost, 'cost', 'Возмещение затрат Подрядчика');
    E(top, 'profit', prof); E(top, 'cost', cost);
    N('pos', 2 + c0, 'Profit Oil Государства', pos, 'gov'); N('poc', 2 + c0, 'Profit Oil Подрядчика', poc, 'flow');
    E('profit', 'pos', pos); E('profit', 'poc', poc);
    N('rec', 3 + c0, 'Поступления Подрядчика', rec, 'flow', 'Cost Oil + Profit Oil Подрядчика');
    E('cost', 'rec', cost); E('poc', 'rec', poc);
    N('tax', 4 + c0, `Налоги (по доле ${KMGK()})`, tax, 'gov'); N('bon', 4 + c0, 'Бонусы', bon, 'gov'); N('soc', 4 + c0, 'Соцпроекты', soc, 'gov');
    N('capex', 4 + c0, 'Capex', capex, 'cost'); N('opex', 4 + c0, 'Opex', opex, 'cost'); N('ncf', 4 + c0, 'ЧДП Подрядчика', ncf, 'flow', 'Чистый денежный поток Подрядчика: поступления − Capex − Opex − платежи государству');
    ['tax', 'bon', 'soc', 'capex', 'opex', 'ncf'].forEach(x => E('rec', x, nodes.find(n => n.id === x)?.val));
    N('state', 5 + c0, 'Государство, всего', state, 'gov', 'Profit Oil Государства + налоги + бонусы + соцпроекты' + (hasPrior ? ' + приоритетный платёж' : ''));
    ['pos', 'tax', 'bon', 'soc'].concat(hasPrior ? ['prior'] : []).forEach(x => E(x, 'state', nodes.find(n => n.id === x)?.val));
    S.cols.filter(c => /^на /.test(c)).forEach((c, i) => { const v = V(new RegExp('^' + c.replace(/[()]/g, '\\$&') + '$')); N('p' + i, 5 + c0, c.replace(/^на (долю )?/, ''), v, 'part'); E('ncf', 'p' + i, v); });
    stages = (hasPrior ? ['Выручка', 'Вычеты', 'Раздел продукции', 'Доли сторон', 'Поступления', 'Расходы и платежи', 'Распределение'] : ['Выручка', 'Раздел продукции', 'Доли сторон', 'Поступления', 'Расходы и платежи', 'Распределение']);
    kpi = [['Валовая выручка', gross, null, 'rev'], ['Cost Oil', cost, cost / gross, 'cost'], ['Profit Oil', prof, prof / gross, 'flow'], ['Государство, всего', state, state / gross, 'gov'], ['Поступления Подрядчика', rec, rec / gross, 'flow']];
  } else {
    const inc = V(/^Общий доход/), cost = V(/^Всего расходы/), roy = V(/^Роялти$/), opx = V(/^Opex/), trn = V(/^Транспортные/), am = V(/^Амортизация/), oth = V(/^Другие расходы/);
    const pbt = V(/^Прибыль до/), cit = V(/^КПН/), np = V(/^Чистая прибыль/), capex = V(/^\.-Capex/), taxes = V(/^Налоги и роялти/), div = V(/^Дивиденты партнерам/);
    N('inc', 0, 'Общий доход', inc, 'rev');
    N('roy', 1, 'Роялти', roy, 'gov'); N('pbt', 1, 'Прибыль до налогообложения', pbt, 'flow'); N('cost', 1, 'Всего расходы', cost, 'cost');
    E('inc', 'roy', roy); E('inc', 'pbt', pbt); E('inc', 'cost', cost);
    N('cit', 2, 'КПН', cit, 'gov'); N('np', 2, 'Чистая прибыль', np, 'flow');
    N('opx', 2, 'Opex', opx, 'cost'); N('trn', 2, 'Транспорт', trn, 'cost'); N('am', 2, 'Амортизация', am, 'cost'); N('oth', 2, 'Другие расходы', oth, 'cost');
    E('pbt', 'cit', cit); E('pbt', 'np', np); [['opx', opx], ['trn', trn], ['am', am], ['oth', oth]].forEach(([x, v]) => E('cost', x, v));
    N('div', 3, 'Дивиденды партнёрам', div, 'flow', 'Чистая прибыль + амортизация − Capex');
    N('capex', 3, 'Capex', capex != null ? Math.abs(capex) : null, 'cost', 'Вычитается при расчёте дивидендов');
    E('np', 'div', np); E('am', 'div', am); E('np', 'capex', capex != null ? Math.abs(capex) : null);
    N('state', 4, 'Государство', taxes, 'gov', 'Налоги и роялти: роялти + КПН');
    E('roy', 'state', roy); E('cit', 'state', cit);
    S.cols.filter(c => /^на /.test(c)).forEach((c, i) => { const v = V(new RegExp('^' + c.replace(/[()]/g, '\\$&') + '$')); N('p' + i, 4, c.replace(/^на (долю )?/, ''), v, 'part'); E('div', 'p' + i, v); });
    const kc = S.cols.filter(c => /^на /.test(c)).findIndex(c => /KMG|КМГ/.test(c)), kn = V(/^КМГ без НУиВ$/);
    if (kc >= 0 && kn != null) { N('kmgnet', 5, 'КМГ без НУиВ', kn, 'flow', 'Дивиденды на долю КМГ за вычетом налога у источника выплаты'); E('p' + kc, 'kmgnet', kn); }
    stages = ['Доход', 'Распределение дохода', 'Прибыль и затраты', 'Денежный поток', 'Распределение'].concat(kc >= 0 && kn != null ? ['После налога'] : []);
    kpi = [['Общий доход', inc, null, 'rev'], ['Всего расходы', cost, cost / inc, 'cost'], ['Прибыль до налогообложения', pbt, pbt / inc, 'flow'], ['Государство (налоги и роялти)', taxes, taxes / inc, 'gov'], ['Дивиденды партнёрам', div, div / inc, 'flow']];
  }
  const ids = new Set(nodes.map(n => n.id));
  return { nodes, edges: edges.filter(e => e.v != null && ids.has(e.a) && ids.has(e.b)), stages, kpi, top: Math.abs(kpi[0][1]) || 1 };
}
function flLines(label, max) {
  const words = label.toUpperCase().split(' '), lines = [''];
  words.forEach(w => { const cur = lines[lines.length - 1]; if ((cur + ' ' + w).trim().length > 19 && cur) lines.push(w); else lines[lines.length - 1] = (cur + ' ' + w).trim(); });
  if (lines.length > max) { lines.length = max; lines[max - 1] = lines[max - 1].slice(0, 18) + '…'; }
  return lines;
}
function flTitle(label, x, y, max) { return flLines(label, max).map((l, i) => `<text class="fl-t" x="${x}" y="${y + i * 11}">${esc(l)}</text>`).join(''); }
const widePanel = h => h.replace('class="panel', 'class="panel fl-wide');
function flowView(k, r) {
  const M = flowModel(k, r), cols = Math.max(...M.nodes.map(n => n.col)) + 1;
  const cw = 172, W = Math.max(1180, cols * cw + (cols - 1) * 74), gx = (W - cols * cw) / (cols - 1), gy = 12, padT = 46;
  const hOf = n => n.kind === 'part' || (n.kind === 'neg' && /^p\d/.test(n.id)) ? 58 : 76;
  const byCol = Array.from({ length: cols }, (_, c) => M.nodes.filter(n => n.col === c));
  const colH = byCol.map(ns => sum(ns.map(hOf)) + (ns.length - 1) * gy);
  const H = Math.max(...colH) + padT + 16;
  byCol.forEach((ns, c) => { let y = padT + (H - padT - 16 - colH[c]) / 2; ns.forEach(n => { n.x = c * (cw + gx); n.y = y; n.h = hOf(n); y += n.h + gy; }); });
  const by = Object.fromEntries(M.nodes.map(n => [n.id, n]));
  // порты: исходящие сортируем по y цели, входящие — по y источника
  M.nodes.forEach(n => {
    const outs = M.edges.filter(e => e.a === n.id).sort((p, q) => by[p.b].y - by[q.b].y);
    const ins = M.edges.filter(e => e.b === n.id).sort((p, q) => by[p.a].y - by[q.a].y);
    outs.forEach((e, i) => { e.y1 = n.y + n.h * (i + 1) / (outs.length + 1); });
    ins.forEach((e, i) => { e.y2 = n.y + n.h * (i + 1) / (ins.length + 1); });
  });
  const wOf = v => Math.max(2, Math.min(18, 18 * Math.abs(v) / M.top));
  const col = e => { const b = by[e.b]; return e.v < 0 ? FLOW_C.neg : FLOW_C[b.kind === 'part' ? 'flow' : b.kind] || FLOW_C.flow; };
  const fmtV = v => fm(v);
  const edgesSvg = M.edges.map((e, i) => {
    const a = by[e.a], b = by[e.b], x1 = a.x + cw, x2 = b.x - 9, dx = Math.max(40, (x2 - x1) / 2);
    const p = a.val ? e.v / a.val : null; e.pct = p;
    const d = `M${x1} ${e.y1} C${x1 + dx} ${e.y1}, ${x2 - dx} ${e.y2}, ${x2} ${e.y2}`;
    const mx = (x1 + x2) / 2, my = (e.y1 + e.y2) / 2, c = col(e);
    const nOut = M.edges.filter(x => x.a === e.a).length;
    const lab = nOut <= 3 && b.kind !== 'gov' || (nOut <= 3 && e.a !== 'roy' && e.a !== 'cit' && b.id !== 'state') ? (p != null && isFinite(p) && Math.abs(p) < 0.9995 ? `<g class="fl-lab" transform="translate(${mx} ${my})"><rect x="-25" y="-10" width="50" height="20" rx="10"/><text y="4">${pct(p, Math.abs(p) < 0.1 ? 1 : 0)}</text></g>` : '') : '';
    return `<g class="fl-e" data-e="${i}" data-a="${e.a}" data-b="${e.b}" style="--c:${c};animation-delay:${300 + a.col * 160}ms">
      <path class="fl-hit" d="${d}"/><path class="fl-rib" pathLength="1" d="${d}" style="stroke-width:${wOf(e.v)}px${e.v < 0 ? ';stroke-dasharray:6 5' : ''}"/>
      <path class="fl-arr" d="M${x2} ${e.y2 - 6} L${x2 + 9} ${e.y2} L${x2} ${e.y2 + 6}Z"/>${lab}</g>`;
  }).join('');
  const nodesSvg = M.nodes.map((n, i) => {
    const c = FLOW_C[n.kind] || FLOW_C.flow, src = /^p\d/.test(n.id) ? M.edges.find(e => e.b === n.id) : null, share = src ? n.val / (by[src.a].val || NaN) : n.val / M.top;
    return `<g class="fl-n ${n.kind}" data-n="${n.id}" tabindex="0" role="button" aria-label="${esc(n.label)}: ${fm(n.val)} млн $" style="--c:${c};animation-delay:${n.col * 160}ms">
      <rect class="fl-card" x="${n.x}" y="${n.y}" width="${cw}" height="${n.h}" rx="12"/><rect class="fl-bar" x="${n.x}" y="${n.y}" width="5" height="${n.h}" rx="2.5"/>
      ${flTitle(n.label, n.x + 16, n.y + 18, n.h > 60 ? 2 : 1)}
      <text class="fl-v scu" x="${n.x + 16}" y="${n.y + (n.h > 60 ? (flLines(n.label, 2).length > 1 ? 54 : 50) : 44)}">${fm(n.val)}</text>
      ${n.h > 60 ? `<text class="fl-u" x="${n.x + 16}" y="${n.y + 67}">млн $</text>` : ''}
      ${isFinite(share) && n.id !== M.nodes[0].id ? `<text class="fl-s" x="${n.x + cw - 12}" y="${n.y + (n.h > 60 ? 67 : 44)}">${pct(share, src ? 2 : Math.abs(share) < 0.1 ? 1 : 0)}</text>` : ''}</g>`;
  }).join('');
  const stagesSvg = M.stages.slice(0, cols).map((t, c) => `<text class="fl-st" x="${c * (cw + gx)}" y="16">${c + 1} · ${t.toUpperCase()}</text><line class="fl-stl" x1="${c * (cw + gx)}" x2="${c * (cw + gx) + cw}" y1="26" y2="26"/>`).join('');
  const kpis = M.kpi.map(([l, v, sh, kind]) => `<div class="fk" style="--c:${FLOW_C[v < 0 ? 'neg' : kind]}"><span class="fk-l">${l}</span><span class="fk-v scu">${fm(v)}</span><span class="fk-u">млн $${sh != null ? ` · <b>${pct(sh, 0)}</b> от ${k === 'Y' ? 'дохода' : 'выручки'}` : ''}</span>${sh != null ? `<i class="fk-bar"><i style="width:${Math.max(0, Math.min(100, sh * 100))}%"></i></i>` : '<i class="fk-bar"><i style="width:100%"></i></i>'}</div>`).join('');
  const legend = [['rev', 'Выручка / доход'], ['flow', 'Потоки Подрядчика'], ['cost', 'Затраты и возмещение'], ['gov', 'Доля государства'], ['neg', 'Отрицательные значения'], ['part', 'Доли партнёров']].map(([c, t]) => `<span><i style="background:${FLOW_C[c]}"></i>${t}</span>`).join('');
  FLOW_DATA[k] = { nodes: M.nodes.map(n => ({ id: n.id, label: n.label, val: n.val, note: n.note || '' })), edges: M.edges.map(e => ({ a: e.a, b: e.b, v: e.v, pct: e.pct })) };
  return `<div class="flow" data-k="${k}">
    <div class="fk-row">${kpis}</div>
    <div class="fl-tools"><div class="fl-legend">${legend}</div><div><button type="button" class="fl-btn" data-fl="reset">Сбросить выделение</button><button type="button" class="fl-btn" data-fl="full">Во весь экран</button></div></div>
    <div class="fl-scroll"><svg class="fl-svg" viewBox="-4 0 ${W + 8} ${H}" role="img" aria-label="Поточная схема раздела продукции">${stagesSvg}${edgesSvg}${nodesSvg}</svg></div>
    <div class="tip fl-tip"></div><div class="fl-detail" hidden></div>
    </div>`;
}
function flowEnhance(root) {
  $$('.flow[data-k]', root).forEach(F => {
    const data = FLOW_DATA[F.dataset.k], svg = F.querySelector('.fl-svg'), tip = F.querySelector('.fl-tip'), det = F.querySelector('.fl-detail');
    if (!data || !svg || F.dataset.bound) return; F.dataset.bound = '1';
    const node = id => data.nodes.find(n => n.id === id);
    let locked = null;
    const focus = id => {
      F.classList.toggle('focus', !!id);
      $$('.fl-n', F).forEach(g => g.classList.toggle('on', !!id && (g.dataset.n === id || data.edges.some(e => (e.a === id && e.b === g.dataset.n) || (e.b === id && e.a === g.dataset.n)))));
      $$('.fl-e', F).forEach(g => g.classList.toggle('on', !!id && (g.dataset.a === id || g.dataset.b === id)));
    };
    const showTip = (html, ev) => { tip.innerHTML = html; tip.style.opacity = 1; const r = F.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      tip.style.transform = `translate(${clamp(ev.clientX - r.left + 14, 0, r.width - tw)}px,${clamp(ev.clientY - r.top - th - 10, 0, r.height - th)}px)`; };
    svg.addEventListener('pointermove', ev => {
      const n = ev.target.closest('.fl-n'), e = ev.target.closest('.fl-e');
      if (n) { const d = node(n.dataset.n); if (!locked) focus(d.id); showTip(`<b>${esc(d.label)}</b>${tipRow('Значение', fm(d.val) + ' млн $')}${d.note ? `<div style="margin-top:4px;color:var(--muted)">${esc(d.note)}</div>` : ''}`, ev); return; }
      if (e) { const x = data.edges[+e.dataset.e], a = node(x.a), b = node(x.b); if (!locked) { F.classList.add('focus'); $$('.fl-e', F).forEach(g => g.classList.toggle('on', g === e)); $$('.fl-n', F).forEach(g => g.classList.toggle('on', g.dataset.n === x.a || g.dataset.n === x.b)); }
        showTip(`<b>${esc(a.label)} → ${esc(b.label)}</b>${tipRow('Поток', fm(x.v) + ' млн $')}${x.pct != null && isFinite(x.pct) ? tipRow('Доля от источника', pct(x.pct)) : ''}`, ev); return; }
      tip.style.opacity = 0; if (!locked) focus(null);
    });
    svg.addEventListener('pointerleave', () => { tip.style.opacity = 0; if (!locked) focus(null); });
    const open = id => {
      locked = id; focus(id); const d = node(id);
      const ins = data.edges.filter(e => e.b === id), outs = data.edges.filter(e => e.a === id);
      const li = (arr, side) => arr.map(e => { const o = node(side === 'in' ? e.a : e.b); return `<li><span>${esc(o.label)}</span><b>${fm(e.v)}</b><em>${e.pct != null && isFinite(e.pct) ? pct(side === 'in' ? (d.val ? e.v / d.val : null) : e.pct) : ''}</em></li>`; }).join('');
      det.hidden = false;
      det.innerHTML = `<div class="fd-h"><div><span class="fd-k">Выбрано</span><h4>${esc(d.label)}</h4></div><b class="fd-v">${fm(d.val)} <small>млн $</small></b><button type="button" class="fl-btn" data-fl="reset" aria-label="Закрыть">×</button></div>${d.note ? `<p class="fd-n">${esc(d.note)}</p>` : ''}
        <div class="fd-c">${ins.length ? `<div><span class="fd-k">Откуда</span><ul>${li(ins, 'in')}</ul></div>` : ''}${outs.length ? `<div><span class="fd-k">Куда</span><ul>${li(outs, 'out')}</ul></div>` : ''}</div>`;
    };
    svg.addEventListener('click', ev => { const n = ev.target.closest('.fl-n'); if (n) open(n.dataset.n); });
    svg.addEventListener('keydown', ev => { const n = ev.target.closest('.fl-n'); if (n && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); open(n.dataset.n); } });
    F.addEventListener('click', ev => {
      const b = ev.target.closest('[data-fl]'); if (!b) return;
      if (b.dataset.fl === 'reset') { locked = null; focus(null); det.hidden = true; }
      if (b.dataset.fl === 'full') { const p = F.closest('.panel') || F; if (document.fullscreenElement) document.exitFullscreen(); else if (p.requestFullscreen) p.requestFullscreen(); }
    });
  });
}

/* ---------- CAPEX / OPEX по месяцам ---------- */
function capexOpex(k) {
  const mo = DATA.econ[k].monthly, idx = mo.months.map((m, i) => m.startsWith('2026') ? i : -1).filter(i => i >= 0);
  const M = idx.map(i => mo.months[i]);
  const ch = (key, title, color) => chartBox({ title, cats: M, series: [{ name: 'План', color: 'var(--ink-2)', kind: 'line', dash: true, values: idx.map(i => mo[key].plan[i]), unit: 'млн $' }, { name: 'Факт', color, kind: 'line', area: true, width: 2.6, values: idx.map(i => mo[key].fact[i]), unit: 'млн $' }], xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c) });
  return `<div class="grid2">${panel(`Капитальные затраты ${FS(k)}, 2026`, 'млн $ в месяц', ch('capex', 'Capex', 'var(--c1)'))}${panel(`Эксплуатационные расходы ${FS(k)}, 2026`, 'млн $ в месяц', ch('opex', 'Opex', 'var(--c2)'))}</div>
`;
}
/* CAPEX / OPEX по годам: план 2026 и план / БП 2027–2031 */
function econBP(k) {
  const B = DATA.econ[k].bp; if (!B) return '';
  const ys = Object.keys(B).sort();
  const ch = chartBox({ title: 'CAPEX и OPEX по годам', cats: ys, series: [{ name: 'CAPEX', color: 'var(--c1)', values: ys.map(y => B[y].capex), unit: 'млн $' }, { name: 'OPEX', color: 'var(--c2)', values: ys.map(y => B[y].opex), unit: 'млн $' }],
    tipExtra: i => B[ys[i]].other != null ? tipRow('в т.ч. прочие инвест. проекты', fmtF(B[ys[i]].other, 1) + ' млн $') : '' });
  const tbl = table([{ t: 'Статья' }].concat(ys.map(y => ({ t: y === '2026' ? '2026 план' : y === '2027' ? '2027 план' : `${y} БП`, v: true }))),
    [['Капитальные затраты', 'capex'], ['Прочие инвест. проекты', 'other'], ['Поддержание текущего уровня производства', 'maint'], ['Эксплуатационные расходы', 'opex']].map(([l, key], i) => ({ cls: i === 0 || i === 3 ? 'grp-main' : 'grp-sub', cells: [i === 0 || i === 3 ? `<b>${l}</b>` : `<span class="grp-ind">${l}</span>`].concat(ys.map(y => B[y][key] == null ? null : fmtF(B[y][key], 1))) })));
  return `<h3 class="sub-h" data-nav="CAPEX / OPEX 2027–2031">CAPEX и OPEX: план до 2031 года</h3>${panel('Капитальные и эксплуатационные затраты по годам', 'млн $', ch, '2026 — годовой план ГРПиБ, 2027 — план, 2028–2031 — бизнес-план. OPEX на 2031 год в источнике не указан.')}<div style="margin-top:16px">${tbl}</div><p class="note">млн $</p>`;
}
function grpTable(k) {
  const g = DATA.econ[k].grp, rows = g.rows;
  const fx = rows.some(r => r.fixed), d = r => /^\$/.test(r.unit) ? 2 : 1;
  const isMain = r => /^(Капитальные затраты|Эксплуатационные расходы|Операционные расходы)/.test(r.name);
  const p27 = rows.some(r => r.plan27 != null);
  return `<h3 class="sub-h">Исполнение ГРПиБ, ${esc(g.period)} 2026</h3>` + table(
    [{ t: 'Статья' }, { t: 'Ед.' }, { t: 'План 2026', v: true }, { t: `План ${g.period}`, v: true }, { t: `Факт ${g.period}`, v: true }, { t: 'Откл.', v: true }, { t: 'Исполнение', v: true }].concat(p27 ? [{ t: 'План 2027', v: true }] : []).concat([{ t: 'Комментарий' }]),
    rows.map(r => ({ cls: isMain(r) ? 'grp-main' : 'grp-sub', cells: [isMain(r) ? `<b>${esc(r.name)}</b>` : `<span class="grp-ind">${esc(r.name)}</span>`, esc(r.unit), r.plan == null ? null : fmtF(r.plan, d(r)), r.ytdPlan == null ? null : fmtF(r.ytdPlan, d(r)), r.ytdFact == null ? null : fmtF(r.ytdFact, d(r)),
      r.ytdFact != null && r.ytdPlan != null ? `${r.ytdFact - r.ytdPlan >= 0 ? '+' : ''}${fmtF(r.ytdFact - r.ytdPlan, d(r))}` : null,
      r.ytdPlan ? pill(r.ytdFact / r.ytdPlan, false) : null].concat(p27 ? [r.plan27 == null ? null : `<b>${fmtF(r.plan27, d(r))}</b>`] : []).concat([r.note ? `<span class="txt econ-note">${esc(r.note)}</span>` : '']) })), { fit: p27 })
    + `<p class="note">Для затрат «ниже плана» отмечено синим, «выше плана» — красным.${fx ? ' Часть значений приведена из тыс. $ к млн $.' : ''}</p>`;
}
/* ---------- денежные потоки ---------- */
function cashView(k, r) {
  const C = DATA.econ[k].cash, rows = C.rows.filter(x => x.y >= r.from && x.y <= r.to), yrs = rows.map(x => String(x.y));
  const ii = [0, C.cols.findIndex(c => /Республики/.test(c))].filter((i, j, a) => i >= 0 && a.indexOf(i) === j);
  const kn = C.cols.findIndex(c => /без НУиВ/.test(c)), ser = ii.concat(kn >= 0 ? [kn] : []);
  const colr = i => i === kn ? 'var(--c2)' : i === ii[1] ? 'var(--c3)' : 'var(--c1)';
  const cs = []; ser.forEach(i => { const c = C.cols[i];
    cs.push({ name: c, color: colr(i), values: rows.map(x => x.y <= 2025 ? x.v[i] : null), unit: 'млн $' });
    cs.push({ name: `${c} (план/прогноз)`, color: colr(i), hatch: true, values: rows.map(x => x.y > 2025 ? x.v[i] : null), unit: 'млн $' }); });
  const main = chartBox({ title: 'Денежные потоки', cats: yrs, series: cs.filter(s => s.values.some(v => v != null)), xFmt: y => y, tipTitle: y => y + ' год' });
  const share = chartBox({ title: 'Доля Республики', height: 320, cats: yrs, series: [{ name: 'Доля Республики', color: 'var(--accent)', kind: 'line', width: 2.6, values: rows.map(x => x.share == null ? null : x.share * 100), unit: '%' }], xFmt: y => y, tipTitle: y => y + ' год' });
  const tot = ii.map(i => sum(rows.map(x => x.v[i] || 0)));
  const d1 = donut(ii.map((i, n) => ({ label: C.cols[i].replace('Денежные потоки ', '').replace(/^./, c => c.toUpperCase()), v: Math.max(0, tot[n]), color: n ? 'var(--c3)' : 'var(--c1)', text: `${fm(tot[n])} млн $` })), { v: fm(sum(tot.map(v => Math.max(0, v)))), l: 'млн $' });
  const bud = ['Национальный фонд', 'Республиканский бюджет', 'Местный бюджет'].map(c => ({ c, i: C.cols.indexOf(c) })).filter(x => x.i >= 0);
  const BL = { 'Национальный фонд': 'Нацфонд', 'Республиканский бюджет': 'Респ. бюджет', 'Местный бюджет': 'Местный бюджет' };
  const d2 = bud.length ? donut(bud.map((b, n) => ({ label: BL[b.c] || b.c, v: Math.max(0, sum(rows.map(x => x.v[b.i] || 0))), color: ['var(--c1)', 'var(--c2)', 'var(--c3)'][n], text: `${fm(sum(rows.map(x => x.v[b.i] || 0)))} млн $` })), { v: fm(sum(bud.map(b => sum(rows.map(x => x.v[b.i] || 0))))), l: 'млн $' }) : '';
  const knTot = kn >= 0 ? sum(rows.map(x => x.v[kn] || 0)) : null;
  return `${panel(`Денежные потоки ${k === 'Y' ? 'партнёров (дивиденды)' : 'Подрядчика'} и Республики`, 'млн $', main, 'Сплошная заливка — факт по 2025 год, штриховка — план и прогноз.' + (kn >= 0 ? ` Дивиденды на долю КМГ без НУиВ — сумма, поступившая в КМГ за вычетом налога у источника выплаты; за выбранный период — ${fm(knTot)} млн $.` : ''))}
    <div style="margin-top:16px">${panel('Доля Республики в денежном потоке', '%', share)}</div>
    <div class="grid2" style="margin-top:16px">${panel('Итого за период', 'млн $', d1)}${panel('Поступления Республики по бюджетам', 'млн $', d2 || `<div class="empty-note">По ${esc(FS(k))} нет разбивки поступлений Республики по бюджетам (Нацфонд, республиканский и местный бюджеты).</div>`)}</div>`;
}
/* ---------- показатели ---------- */
function indView(k) {
  const e = DATA.econ[k];
  const kind = n => /^(Чистый )?[Дд]енежный поток (Подрядчика|Республики)/.test(n) ? 'ind-cf' : /^Доля /.test(n) ? 'ind-pct' : '';
  const etab = (t, title) => t ? `<h3 class="sub-h">${title}</h3>` + table([{ t: 'Показатель' }].concat(t.cols.map(c => ({ t: esc(c), v: true }))), t.rows.map(r => ({ cls: kind(r[0]), cells: [esc(r[0])].concat(r.slice(1).map(v => v == null ? null : fmtF(v, Math.abs(v) < 100 ? 2 : 0))) }))) : '';
  let html = etab(e.contr, k === 'Y' ? `Основные показатели деятельности ${FS(k)}` : 'Экономические показатели Подрядчика');
  if (k === 'Y') html += `<p class="note">Суммы в строках указаны в разных единицах (млн $ и тыс. $).</p>`;
  html += etab(e.rep, 'Экономические показатели Республики');
  html += `<h3 class="sub-h">Лифтинг затраты</h3>` + table([{ t: 'Статья' }, { t: 'Факт 2025', v: true }, { t: 'План 2026', v: true }, { t: 'Изменение', v: true }],
    e.lift.map(r => ({ cells: [r[0], fmtF(r[1], 2), fmtF(r[2], 2), r[1] ? `${r[2] - r[1] >= 0 ? '+' : ''}${pct(r[2] / r[1] - 1, 0)}` : null] }))
      .concat([{ cls: 'tot', cells: ['Итого', fmtF(sum(e.lift.map(r => r[1])), 2), fmtF(sum(e.lift.map(r => r[2])), 2), null] }]));
  return html;
}
RENDER.econ = {
  field(k) {
    const e = DATA.econ[k], g = e.grp;
    const cap = grpRow(k, /^Капитальн/), opx = grpRow(k, /^(Эксплуатац|Операц)/), ub = grpRow(k, /баррель/);
    const rr = r => r && r.ytdPlan ? r.ytdFact / r.ytdPlan : null;
    const ks = [];
    if (cap) { ks.push({ l: `Капитальные затраты, план ${g.period}`, v: fmtF(cap.ytdPlan, 1), u: 'млн $', s: `план 2026 — ${fmtF(cap.plan, 1)}` });
      ks.push({ l: `Капитальные затраты, факт ${g.period}`, v: fmtF(cap.ytdFact, 1), u: 'млн $', s: rr(cap) != null ? `${pct(rr(cap), 0)} плана` : '' }); }
    if (opx) { ks.push({ l: `Эксплуатационные расходы, план ${g.period}`, v: fmtF(opx.ytdPlan, 1), u: 'млн $', s: `план 2026 — ${fmtF(opx.plan, 1)}` });
      ks.push({ l: `Эксплуатационные расходы, факт ${g.period}`, v: fmtF(opx.ytdFact, 1), u: 'млн $', s: rr(opx) != null ? `${pct(rr(opx), 0)} плана` : '' }); }
    const view = sub('eView' + k, 'scheme');
    const tabs = seg('eView' + k, [{ v: 'scheme', t: 'Схема раздела продукции' }, { v: 'capex', t: 'CAPEX / OPEX' }, { v: 'cash', t: 'Денежные потоки' }, { v: 'ind', t: 'Показатели' }], view, 'econ-tabs');
    let html = secHead(`Экономика · ${FN(k)}`, 'Раздел продукции, исполнение бюджета, денежные потоки и экономические показатели.') + `<div class="econ-nav">${tabs}</div>` + (view === 'capex' ? kpis(ks) : '');
    if (view === 'scheme') {
      const ys = DATA.econ[k].scheme.rows.map(x => String(x.y));
      const r = yrRange('sch' + k, ys, [ys[0], '2026']);
      const tabsF = `<div class="fl-assets" role="tablist" aria-label="Проект">${FIELDS.map(f => `<button type="button" role="tab" aria-selected="${f === k}" class="${f === k ? 'on' : ''}" data-goto="${f}">${FS(f)}</button>`).join('')}</div>`;
      html += widePanel(panel(k === 'Y' ? `Распределение доходов ${FS(k)}` : `Схема раздела продукции ${FS(k)}`, `сумма за ${r.from}–${r.to} · данные на ${MNF[+LAST_COMMON().slice(5) - 1]} ${LAST_COMMON().slice(0, 4)}, млн $`, tabsF + schemeSVG(k, { from: r.from, to: r.to }), 'Проценты на стрелках — доля от вышестоящего показателя. Наведите на блок — подсветятся его связи, нажмите — откроется расшифровка. 2026 год — план / оценка.', r.html));
    } else if (view === 'capex') {
      html += capexOpex(k) + econBP(k) + grpTable(k);
    } else if (view === 'cash') {
      const ys = DATA.econ[k].cash.rows.map(x => String(x.y));
      const r = yrRange('cf' + k, ys, [ys[0], ys[ys.length - 1]]);
      html += `<div class="econ-range">${r.html}</div>` + cashView(k, r);
    } else html += indView(k);
    return `<section>${html}${srcNote(`${ECON_SRC[k]}, листы «Схема РП», «ГРПиБ», «Денежный поток», экономические показатели, «Лифтинг затраты».`)}</section>`;
  },
  all() {
    const ys = mainYears();
    const r = yrRange('eAll', ys, [ys[0], '2026']);
    const rows = FIELDS.map(k => { const g = DATA.econ[k].grp; return { k, g, c: grpRow(k, /^Капитальн/), o: grpRow(k, /^(Эксплуатац|Операц)/), u: grpRow(k, /баррель/) }; });
    const tbl = table([{ t: 'Месторождение' }, { t: 'Период' }, { t: 'Capex план', v: true }, { t: 'Capex факт', v: true }, { t: 'Исполнение', v: true }, { t: 'Opex план', v: true }, { t: 'Opex факт', v: true }, { t: 'Исполнение', v: true }, { t: 'Удельные OPEX, $/барр.', v: true }],
      rows.map(({ k, g, c, o, u }) => ({ cells: [`<button class="lnk" data-goto="${k}"><span class="dot" style="background:${FC(k)};margin-right:6px"></span>${FS(k)}</button>`, esc(g.period), c ? fmtF(c.ytdPlan, 1) : null, c ? fmtF(c.ytdFact, 1) : null, c && c.ytdPlan ? pill(c.ytdFact / c.ytdPlan, false) : null, o ? fmtF(o.ytdPlan, 1) : null, o ? fmtF(o.ytdFact, 1) : null, o && o.ytdPlan ? pill(o.ytdFact / o.ytdPlan, false) : null, u && u.ytdFact != null ? fmtF(u.ytdFact, 2) : null] })));
    const bars = (key, color, title) => chartBox({ title, cats: FIELDS.map(FS), series: [{ name: 'План с начала года', color: 'var(--c8)', hatch: true, values: rows.map(x => x[key] ? x[key].ytdPlan : null), unit: 'млн $' }, { name: 'Факт с начала года', color, values: rows.map(x => x[key] ? x[key].ytdFact : null), unit: 'млн $' }] });
    return `<section>${secHead('Финансово-экономические показатели', 'Выплаты Республике и доля КМГ за выбранный период; лифтинг затраты и исполнение бюджета 2026 года.', r.html)}
      <div class="econ-donuts">${mainDonut(r, 2, 'млн $', 'Выплаты Республике', '')}${mainDonut(r, 3, 'млн $', 'ЧДП / дивиденды, доля КМГ', 'ТШО — дивиденды на долю КМГ без НУиВ (за вычетом налога у источника выплаты). Отрицательная сумма (инвестиционная фаза) показана на диаграмме как 0.')}</div>
      ${(() => { const f = fcfBlock(); return `<div class="grid2">${f.chart}${liftBars()}</div>${f.table}`; })()}
      <div class="grid2">${panel('Капитальные затраты с начала года', 'млн $', bars('c', 'var(--c1)', 'Capex'))}${panel('Эксплуатационные расходы с начала года', 'млн $', bars('o', 'var(--c2)', 'Opex'))}</div>
      ${panel('Исполнение ГРПиБ 2026', '', tbl, 'Периоды указаны в таблице.')}
      ${srcNote('листы «Схема РП», «Денежный поток», «ГРПиБ», «Лифтинг затраты» каждой книги; добыча — разделы «Добыча».')}</section>`;
  }
};

const pjText = t => esc(t).replace(/\s*·\s*/g, '<br>· ').replace(/^<br>/, '');
/* ============================================================
   Проекты v2: ключевые цифры, бюджет, сроки — визуально, текст свёрнут
   ============================================================ */
const pjNorm = t => String(t || '').toLowerCase().replace(/[\s\-–—.()«»"]/g, '');
function pjBudget(k, name) {
  const e = DATA.econ && DATA.econ[k]; if (!e) return null;
  const n = pjNorm(name);
  const r = e.grp.rows.find(x => !/^(Капитальн|Эксплуатац|Операц|Удельн|Прочие)/.test(x.name) && (n.includes(pjNorm(x.name)) || pjNorm(x.name).includes(n)));
  return r ? { row: r, period: e.grp.period } : null;
}
function pjFacts(p) {
  const t = [p.desc, p.status, p.notes].filter(Boolean).join(' ').replace(/\s+/g, ' ');
  const f = [], g = (re) => { const m = re.exec(t); return m ? m[1] : null; };
  const gain = g(/[Пп]рирост[^~\d]{0,20}~?\s?([\d.,]+)\s*тыс\.?\s*т\.?\s*в сутки/), bbl = g(/~?([\d.,]+)\s*тыс\.?\s*барр\.?\/сутки/);
  if (gain) f.push({ i: '▲', l: 'Прирост добычи', v: `${gain} тыс. т/сут`, s: bbl ? `≈ ${bbl} тыс. барр./сут` : '' });
  const est = g(/(?:[Оо]ценка|[Пп]редварительная оценка|[Пп]ервоначальная оценка)[^$]{0,40}\$\s?([\d.,]+)\s*млрд/);
  if (est) f.push({ i: '$', l: 'Оценка затрат', v: `$${est} млрд`, s: '' });
  const npv = g(/NPV@?\s?10(?:[,.]\d+)?\s*\$?\s?([\d.,]+)\s*млрд/i); if (npv) f.push({ i: '◆', l: 'NPV@10%', v: `$${npv} млрд`, s: '' });
  const irr = g(/IRR\s*([\d.,]+)\s*%/i); if (irr) f.push({ i: '%', l: 'IRR', v: `${irr}%`, s: '' });
  const gas = g(/([\d.,]+)\s*млрд\.?\s*м3\s*(?:\/\s*)?(?:в\s)?год/i); if (gas) f.push({ i: '◎', l: 'Мощность по газу', v: `${gas} млрд м³/год`, s: '' });
  const start = g(/[Вв]вод в эксплуатацию\s*(?:—|-|:)?\s*(20\d\d)/) || g(/[Вв]вод[^.]{0,30}?(20\d\d)/);
  if (start) f.push({ i: '⏱', l: 'Ввод', v: start, s: /оценка/.test(t.slice(t.indexOf(start) - 5, t.indexOf(start) + 20)) ? 'оценка' : '' });
  const prog = g(/[Пп]рогресс[^%]{0,70}?(\d{1,3}(?:[.,]\d+)?)\s*%/);
  const years = [...new Set((t.match(/\b20[2-4]\d\b/g) || []).map(Number))].filter(y => y >= 2024 && y <= 2045).sort();
  const first = (p.status || p.desc || p.notes || '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0];
  return { f, prog: prog ? parseFloat(prog.replace(',', '.')) / 100 : null, years, start: start ? +start : null, summary: first.length > 200 ? first.slice(0, 198) + '…' : first };
}
function pjBudgetViz(b) {
  if (!b) return '';
  const r = b.row, mx = Math.max(r.plan || 0, r.ytdPlan || 0, Math.abs(r.ytdFact || 0)) || 1, q = r.ytdPlan ? r.ytdFact / r.ytdPlan : null;
  const bar = (l, v, c, d) => `<div class="pjb-row"><span>${l}</span><i><b style="width:${Math.max(0, (v || 0) / mx * 100)}%;background:${c};animation-delay:${d}ms"></b></i><em>${v == null ? '—' : fmtF(v, 1)}</em></div>`;
  return `<div class="pj-viz"><div class="pjb"><span class="pj-k">Бюджет 2026, млн $</span>${bar('План 2026', r.plan, 'var(--c8)', 100)}${bar(`План ${b.period}`, r.ytdPlan, 'var(--c3)', 220)}${bar(`Факт ${b.period}`, r.ytdFact, 'var(--c1)', 340)}</div>${q != null && q >= 0 ? `<div class="pj-ring">${rings([{ label: 'исполнение', r: Math.max(0, q), text: pct(q, 0), color: 'var(--c1)' }])}</div>` : ''}</div>`;
}
function pjTimeline(years, start) {
  if (!years.length) return '';
  const y0 = Math.min(2024, ...years), y1 = Math.max(...years, 2027), W = 100 / (y1 - y0);
  return `<div class="pj-tl"><span class="pj-k">Ключевые сроки</span><div class="pj-tl-bar"><i class="now" style="left:${(2026.75 - y0) * W}%" title="сейчас"></i>${years.map((y, i) => `<span class="pj-tl-y${y === start ? ' st' : ''}" style="left:${(y - y0) * W}%;animation-delay:${300 + i * 90}ms">${y}</span>`).join('')}</div></div>`;
}
function RENDER_PROJ_BOOK(k) {
  const P = DATA.prod[k].projects || [];
  return `<div class="pj-list">${P.map((p, i) => { const b = pjBudget(k, p.name), F = pjFacts(p);
      return `<article class="pj2" style="--c:${FC(k)};--i:${i}">
      <header><span class="pj-n">${i + 1}</span><div><h3>${esc(p.name)}</h3><span class="pj-f">${esc(FS(k))}</span></div>${F.prog != null ? `<div class="pj-prog" title="прогресс работ">${rings([{ label: 'прогресс', r: Math.min(1, F.prog), text: pct(F.prog, 0), color: 'var(--accent)' }])}</div>` : ''}</header>
      ${F.f.length ? `<div class="pj-chips">${F.f.map((c, j) => `<div class="pj-chip" style="animation-delay:${200 + j * 80}ms"><span class="ic">${c.i}</span><span class="cl">${c.l}</span><b>${esc(c.v)}</b>${c.s ? `<small>${esc(c.s)}</small>` : ''}</div>`).join('')}</div>` : ''}
      ${pjBudgetViz(b)}
      ${pjTimeline(F.years, F.start)}
      ${F.summary ? `<p class="pj-sum">${esc(F.summary)}</p>` : ''}
      <div class="pj-more-wrap">
        ${p.desc ? `<details><summary>Описание</summary><p>${pjText(p.desc)}</p></details>` : ''}
        ${p.status ? `<details><summary>Оценка и статус</summary><p>${pjText(p.status)}</p></details>` : ''}
        ${p.notes ? `<details><summary>Основные моменты и риски</summary><p>${pjText(p.notes)}</p></details>` : ''}
        ${p.done ? `<details><summary>Завершённые проекты</summary><p>${pjText(p.done)}</p></details>` : ''}
      </div></article>`; }).join('')}</div>`;
}


/* --- паспорта проектов («Паспорта КНП и КТК») --- */
function passportCard(key, color) {
  const P = ((DATA.passports || {}).items || {})[key]; if (!P) return '';
  const pal = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)', 'var(--c8)', '#20A675', '#F39B45'];
  const sh = donut(P.share.map(([n, v], i) => ({ label: n, v, color: /КМГ/.test(n) ? '#00aeef' : pal[i % pal.length], text: '' })), { v: `${P.share.length}`, l: 'акционеров' });
  return `<article class="pass" style="--c:${color}">
    <header><div><h3>${esc(P.title)}</h3><span class="pass-k">${esc(P.contract)}</span></div><span class="pass-src">паспорт на ${esc(P.asof || '01.11.2026')}</span></header>
    <div class="pass-grid"><div class="pass-sh"><span class="pj-k">Акционеры</span>${sh}</div>
    <div class="pass-b">${P.blocks.map(([t, rows], i) => `<div class="pass-blk" style="animation-delay:${i * 80}ms"><span class="pj-k">${esc(t)}</span>${rows.map(([a, b]) => `<div class="pass-row"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('')}</div>`).join('')}</div></div>
    ${P.totals ? `<div class="pass-tot"><span class="pj-k">${esc(P.totals.period)}</span><div>${P.totals.items.map(([a, b, c]) => `<div class="pass-ti"><span>${esc(a)}</span><b>${esc(b)}</b>${c ? `<small>${esc(c)}</small>` : ''}</div>`).join('')}</div></div>` : ''}
  </article>`;
}

/* ============================================================
   Проекты v3: данные из презентации «Инвпроекты ДКНП» + книги проектов
   ============================================================ */
const KMGK = () => (DATA.projDeck || {}).kmgDefault || 'КМГ';
const PJ_STAGES = ['Изучение', 'Выбор концепции', 'Разработка', 'Реализация', 'Завершение', 'Завершён'];
const PJ_SC = { 'Изучение': '#8291A5', 'Выбор концепции': '#F39B45', 'Разработка': '#2476B9', 'Реализация': '#20A675', 'Завершение': '#0FA3A3', 'Завершён': '#12304A' };
const pjMoney = v => v == null ? '—' : `$${fmtF(v, v % 1 ? 1 : 0)} млн`;
function pjDeck(k) { return ((DATA.projDeck || {}).fields || {})[k] || null; }
function pjGrp(k, key) {
  const e = DATA.econ && DATA.econ[k]; if (!e || !key) return null;
  const n = pjNorm(key), r = e.grp.rows.find(x => pjNorm(x.name).includes(n));
  return r ? { row: r, period: e.grp.period } : null;
}
function pjBook(k, name) { return name ? (DATA.prod[k].projects || []).find(p => p.name === name) : null; }
function pjAll() {
  const out = [];
  FIELDS.forEach(k => {
    const d = pjDeck(k);
    if (d) d.forEach(p => out.push({ k, p, deck: true }));
    else (DATA.prod[k].projects || []).forEach(b => out.push({ k, p: { id: b.name, name: b.name.replace(/\s*\(.*$/, ''), stage: /Акт ввода|проектную мощность/.test((b.desc || '') + (b.status || '')) ? 'Завершён' : 'Реализация', essence: '', status: [], book: b.name, finishY: null, _book: b }, deck: false }));
  });
  ((DATA.projDeck || {}).extra || []).forEach(p => out.push({ k: null, p, deck: true, extra: true }));
  return out;
}
const pjStage = st => `<span class="pj-stage" style="--s:${PJ_SC[st] || '#8291A5'}">${esc(st)}</span>`;
function pjFin(f) {
  if (!f) return '';
  const kl = f.kmgLabel || (DATA.projDeck || {}).kmgDefault || '', cell = (l, v, s, i) => `<div class="pf3" style="animation-delay:${150 + i * 80}ms"><span class="pf3-l">${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
  const c = [];
  if (f.capex != null) c.push(cell(f.capexFact ? 'CAPEX, факт' : 'CAPEX', pjMoney(f.capex), f.capexKmg != null ? `${pjMoney(f.capexKmg)} на долю ${kl}` : '', c.length));
  if (f.npv != null) c.push(cell('NPV @10,68%', pjMoney(f.npv), f.npvKmg != null ? `${pjMoney(f.npvKmg)} на долю ${kl}` : '', c.length));
  if (f.irr != null) c.push(cell('IRR', `${fmtF(f.irr, f.irr % 1 ? 1 : 0)}%`, '', c.length));
  if (f.pp != null) c.push(cell('Окупаемость', `${f.pp} г.`, '', c.length));
  return `<div class="pf3-grid">${c.join('')}</div>`;
}
function pjPhases(k) {
  const P = ((DATA.projDeck || {}).phases || {})[k]; if (!P) return '';
  const mx = Math.max(...P.map(p => p.tpd));
  return panel('Основные фазы разработки месторождения', 'скважины и суточная добыча', `<div class="ph3">${P.map((p, i) => `${i ? '<span class="ph3-arr" aria-hidden="true">➜</span>' : ''}<div class="ph3-c" style="--i:${i}"><div class="ph3-h"><b>${esc(p.name)}</b><span>${esc(p.period)}</span></div>
    <div class="ph3-w"><b class="cu">+${p.wells}</b> скважин<small>${esc(p.what)}</small></div>
    <div class="ph3-bar"><i style="width:${p.tpd / mx * 100}%;animation-delay:${300 + i * 200}ms"></i></div>
    <div class="ph3-t">до <b>${fmt(p.tpd)}</b> т нефти в сутки <small>${esc(p.bpd)}</small></div></div>`).join('')}</div>`);
}
function pjCard(k, p, i) {
  const c = k ? FC(k) : '#8291A5', b = k ? pjGrp(k, p.grp) : null;
  const res = p.reserves ? `<div class="pj-res">${p.reserves.map(([l, v, sub], j) => `<div style="--j:${j}"><span>${esc(l)}</span><b class="${/^\d/.test(v) ? 'cu' : ''}">${esc(v)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`).join('')}</div>${p.resNote ? `<p class="pj-resn">${esc(p.resNote)}</p>` : ''}` : '';
  const prog = p.progress != null ? `<div class="pj-prog" title="прогресс">${rings([{ label: p.progressLabel || 'прогресс', r: p.progress, text: pct(p.progress, 0), color: PJ_SC[p.stage] }])}</div>` : '';
  return `<article class="pj3" id="pj-${esc(p.id)}" style="--c:${c};--s:${PJ_SC[p.stage] || '#8291A5'};--i:${i}">
    <header><div class="pj3-t"><h3>${esc(p.name)}${p.alias ? ` <small>${esc(p.alias)}</small>` : ''}</h3><div class="pj3-meta">${pjStage(p.stage)}${p.owner ? `<span class="pj-own">${esc(p.owner)}</span>` : ''}${p.finish ? `<span class="pj-fin">⏱ ${esc(p.finish)}</span>` : ''}</div></div>${prog}</header>
    ${p.essence ? `<div class="pj-ess"><b>${esc(p.essence)}</b>${p.essenceSub ? `<span>${esc(p.essenceSub)}</span>` : ''}</div>` : ''}
    ${p.effect ? `<div class="pj-eff"><span class="pj-k">Ожидаемый эффект</span><b>${esc(p.effect)}</b>${p.effectKmg ? `<small>${esc(p.effectKmg)}</small>` : ''}</div>` : ''}
    ${pjFin(p.fin)}${res}${pjBudgetViz(b)}
    ${p.status && p.status.length ? `<div class="pj-stl"><span class="pj-k">Текущий статус</span><ul>${p.status.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
    <div class="pj-more-wrap">
      ${p.scope ? `<details><summary>Объём работ</summary><ul class="pj-scope">${p.scope.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}
    </div></article>`;
}
RENDER.proj = {
  field(k) {
    const D_ = pjDeck(k);
    let html = secHead(`Проекты · ${FN(k)}`, D_ ? 'Стадия, суть, финансовые показатели, статус и бюджет 2026 года.' : 'Описание, статус и основные риски проекта.');
    html += pjPhases(k);
    if (D_) html += `<div class="pj-list">${D_.map((p, i) => pjCard(k, p, i)).join('')}</div>`;
    else html += RENDER_PROJ_BOOK(k);
    return `<section>${html}${srcNote(D_ ? `презентация «Инвпроекты ДКНП»; книга ${FS(k)} — листы «Проекты», «ГРПиБ таблица».` : `книга ${FS(k)}, лист «Проекты».`)}</section>`;
  },
  all() {
    const A = pjAll(), F = A.filter(x => x.p.fin);
    const sum_ = key => sum(F.map(x => x.p.fin[key] || 0));
    let html = secHead('Проекты · портфель', 'Инвестиционные проекты по стадиям, финансовым показателям и срокам. Нажмите на проект, чтобы открыть подробности.');
    html += kpis([{ l: 'Проектов в портфеле', v: String(A.length), s: `${A.filter(x => x.p.stage === 'Реализация' || x.p.stage === 'Завершение').length} в реализации / завершении` },
      { l: 'CAPEX проектов', v: fmt(sum_('capex')), u: 'млн $', s: `${F.length} проектов с оценкой` },
      { l: 'NPV @10,68%', v: fmt(sum_('npv')), u: 'млн $', s: 'сумма по проектам с оценкой' },
      { l: 'Медианный IRR', v: (() => { const v = F.map(x => x.p.fin.irr).filter(x => x != null).sort((a, b) => a - b); return v.length ? fmtF(v[Math.floor(v.length / 2)], 1) + '%' : '—'; })(), s: 'по проектам с оценкой' }]);
    // воронка стадий
    const pipe = `<div class="pj-pipe">${PJ_STAGES.map(st => { const L = A.filter(x => x.p.stage === st); return `<div class="pp-col" style="--s:${PJ_SC[st]}"><div class="pp-h">${esc(st)}<b>${L.length}</b></div>${L.map((x, i) => `<button type="button" class="pp-item" ${x.k ? `data-goto="${x.k}"` : ''} style="--c:${x.k ? FC(x.k) : '#8291A5'};animation-delay:${i * 90}ms"><span class="dot" style="background:${x.k ? FC(x.k) : '#8291A5'}"></span>${esc(x.p.name)}<small>${x.k ? esc(FS(x.k)) : esc(x.p.owner || '')}</small></button>`).join('')}</div>`; }).join('')}</div>`;
    html += panel('Портфель по стадиям', '', pipe, 'От изучения к завершению. Цвет точки — месторождение.');
    const names = F.map(x => x.p.name);
    const cn = chartBox({ title: 'CAPEX и NPV', cats: names, series: [{ name: 'CAPEX', color: 'var(--c3)', values: F.map(x => x.p.fin.capex), unit: 'млн $' }, { name: 'NPV @10,68%', color: '#20A675', values: F.map(x => x.p.fin.npv ?? null), unit: 'млн $' }] });
    const irr = F.filter(x => x.p.fin.irr != null).sort((a, b) => b.p.fin.irr - a.p.fin.irr);
    const ib = hbars(irr.map(x => ({ label: `<span class="dot" style="background:${FC(x.k)};margin-right:6px"></span>${esc(x.p.name)}`, bars: [{ v: x.p.fin.irr, color: FC(x.k), text: `${fmtF(x.p.fin.irr, 1)}% · окуп. ${x.p.fin.pp}` }] })));
    html += `<div class="grid2">${panel('CAPEX и NPV проектов', 'млн $', cn, 'CAPEX у завершённых проектов — фактический.')}${panel('IRR и окупаемость', '%', ib)}</div>`;
    // сроки
    const T = A.filter(x => x.p.finishY || (x.p.fin && x.p.fin.pp));
    const y0 = 2022, y1 = 2042, Wd = 100 / (y1 - y0);
    const gantt = `<div class="pj-gantt"><div class="pg-axis">${Array.from({ length: (y1 - y0) / 2 + 1 }, (_, i) => y0 + i * 2).map(y => `<span style="left:${(y - y0) * Wd}%">${y}</span>`).join('')}</div>${T.map((x, i) => { const f = x.p.finishY, pp = x.p.fin && x.p.fin.pp; const a = Math.min(...[f, pp].filter(Boolean)), b2 = Math.max(...[f, pp].filter(Boolean));
      return `<button type="button" class="pg-row" ${x.k ? `data-goto="${x.k}"` : ''} style="--c:${x.k ? FC(x.k) : '#8291A5'};--i:${i}"><span class="pg-name"><span class="dot" style="background:${x.k ? FC(x.k) : '#8291A5'}"></span>${esc(x.p.name)}</span><span class="pg-track">${a !== b2 ? `<i class="pg-span" style="left:${(a - y0) * Wd}%;width:${(b2 - a) * Wd}%"></i>` : ''}${f ? `<i class="pg-dot st" style="left:${(f - y0) * Wd}%" title="${esc(x.p.finish || '')}"></i>` : ''}${pp ? `<i class="pg-pp" style="left:${(pp - y0) * Wd}%" title="окупаемость ${pp}"></i>` : ''}<i class="pg-now" style="left:${(2026.75 - y0) * Wd}%"></i></span></button>`; }).join('')}</div>`;
    html += panel('Сроки: завершение и окупаемость', '', gantt, '● — завершение / ввод (или базовое проектирование для Актоты и Кайран), ◆ — год окупаемости, вертикальная линия — сегодня.');
    FIELDS.forEach(k => {
      const L = A.filter(x => x.k === k); if (!L.length) return;
      html += `<h3 class="sub-h"><span class="dot" style="background:${FC(k)};margin-right:8px"></span>${esc(FN(k))}</h3><div class="pj-grid">${L.map((x, i) => `<button type="button" class="pj-mini" data-goto="${k}" style="--c:${FC(k)};--i:${i}"><h4>${esc(x.p.name)}</h4>${pjStage(x.p.stage)}
        ${x.p.essence ? `<p class="pj-mess">${esc(x.p.essence)}</p>` : ''}
        ${x.p.fin ? `<span class="pj-mchips">${x.p.fin.capex != null ? `<span><em>$</em>${pjMoney(x.p.fin.capex)}</span>` : ''}${x.p.fin.irr != null ? `<span><em>%</em>IRR ${fmtF(x.p.fin.irr, 1)}%</span>` : ''}${x.p.fin.pp ? `<span><em>↺</em>${x.p.fin.pp}</span>` : ''}</span>` : ''}
        ${x.p.finish ? `<span class="pj-mb">⏱ ${esc(x.p.finish)}</span>` : ''}<span class="pj-more">Подробнее →</span></button>`).join('')}</div>`;
    });
    const X = ((DATA.projDeck || {}).extra || []);
    if (X.length) html += `<h3 class="sub-h">Другие проекты портфеля</h3><div class="pj-list">${X.map((p, i) => pjCard(null, p, i)).join('')}</div>`;
    return `<section>${html}${srcNote('презентация «Инвпроекты ДКНП»; книги проектов — листы «Проекты», «ГРПиБ таблица».')}</section>`;
  }
};


/* --- справочная информация по месторождению --- */
function refRows(rows) { return `<dl class="ref-dl">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`; }
function refPanel(sec, k) {
  const r = DATA.refs && DATA.refs[k] && DATA.refs[k][sec];
  if (!r) return '';
  if (sec === 'geo' && r.tables) return `<div style="margin-top:16px">${panel(r.title, 'справочно', r.tables.map(t => (t.title ? `<h4 class="ref-h">${esc(t.title)}</h4>` : '') + table(t.head.map((h, i) => ({ t: esc(h), v: i > 0 })), t.rows.map(row => row[4] === 'grp' ? { cls: 'tot', cells: [esc(row[0])].concat(t.head.slice(1).map(() => '')) } : { cells: row.slice(0, t.head.length).map((c, i) => c == null ? null : typeof c === 'number' ? fmt(c, Math.abs(c) < 10 ? 3 : 1) : esc(String(c))) }))).join(''))}</div>`;
  if (sec === 'geo') return `<div style="margin-top:16px">${panel(r.title, 'справочно', refRows(r.rows))}</div>`;
  if (sec === 'mk') return `<div style="margin-top:16px">${panel(r.title, 'справочно', `<div class="ref-grid">${donut([{ label: 'Экспорт', v: r.export, color: 'var(--c1)', text: 'КТО → КТК' }, { label: 'Внутренний рынок', v: r.domestic, color: 'var(--c3)', text: 'ПКОП' }], { v: '100%', l: 'годовой добычи' })}${refRows(r.rows)}</div>`)}</div>`;
  if (sec === 'eco') {
    const q = r.fact / r.quota;
    return `<div style="margin-top:16px">${panel(r.title, 'т CO₂', `<div class="ref-grid">${rings([{ label: 'Факт к квоте', r: q, text: pct(q, 0), color: FC(k), sub: `${fmt(r.fact, 0)} из ${fmt(r.quota, 0)} т` }])}${refRows([['Квота', `${fmt(r.quota, 0)} т`], ['Факт', `${fmt(r.fact, 0)} т`], ['Запас до квоты', `${fmt(r.quota - r.fact, 0)} т (${pct(1 - q, 0)})`]])}</div>`)}</div>`;
  }
  return '';
}

/* ============================================================
   Выгрузка справки: PDF (печать) и PowerPoint (редактируемые таблицы и диаграммы)
   ============================================================ */

// ---------- Технологические схемы ----------
const TF_NAMES = { oil: 'Нефть / мультифазный поток', gas: 'Газ', s: 'Сера', w: 'Вода', off: 'Отходящие газы', cond: 'Конденсат', drain: 'Закрытый дренаж' };
function tfSvg(sc) {
  const used = new Set(), NN = sc.nodes, EE = sc.edges;
  const L = (x, y, t, an = 'middle', cls = '') => t.split('\n').map((ln, i) => `<text x="${x}" y="${y + i * 13.5}" text-anchor="${an}" class="tf-t ${cls}">${esc(ln)}</text>`).join('');
  const hit = (q, n) => q[0] >= n.x - 4 && q[0] <= n.x + n.w + 4 && q[1] >= n.y - 4 && q[1] <= n.y + n.h + 4;
  // Граф потоков: линии режутся на отрезки в точках примыкания других линий.
  // Отрезок направлен, если у линии есть стрелка или ровно один её конец упирается в блок; иначе это сборная шина (без направления).
  const K = q => Math.round(q[0]) + ',' + Math.round(q[1]);
  const onSeg = (q, a, b) => Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) < 1 && q[0] >= Math.min(a[0], b[0]) - 1 && q[0] <= Math.max(a[0], b[0]) + 1 && q[1] >= Math.min(a[1], b[1]) - 1 && q[1] <= Math.max(a[1], b[1]) + 1;
  const nodeAt = q => NN.findIndex(n => hit(q, n));
  const ends = EE.flatMap(e => [e.p[0], e.p[e.p.length - 1]]);
  const PC = [];   // отрезки: {a, b, ei, dir, last}
  EE.forEach((e, ei) => {
    const sn = nodeAt(e.p[0]), en = nodeAt(e.p[e.p.length - 1]);
    const dir = e.a ? 1 : (sn >= 0) !== (en >= 0) ? 1 : 0;
    const pts = [];
    e.p.forEach((a, i) => { pts.push(a); const b = e.p[i + 1]; if (!b) return; const J = ends.filter(q => onSeg(q, a, b) && K(q) !== K(a) && K(q) !== K(b)).sort((u, v) => Math.hypot(u[0] - a[0], u[1] - a[1]) - Math.hypot(v[0] - a[0], v[1] - a[1])); J.forEach(q => { if (K(pts[pts.length - 1]) !== K(q)) pts.push(q); }); });
    let cur = [pts[0]];
    for (let i = 1; i < pts.length; i++) { cur.push(pts[i]); const isJ = ends.some(q => K(q) === K(pts[i])) && i < pts.length - 1; if (isJ) { PC.push({ p: cur, ei, dir, last: false }); cur = [pts[i]]; } }
    PC.push({ p: cur, ei, dir, last: true });
  });
  const AT = {}; PC.forEach((c, i) => { [K(c.p[0]), K(c.p[c.p.length - 1])].forEach(k => (AT[k] = AT[k] || []).push(i)); });
  function flow(k, up) {
    const seen = new Set(), segs = new Set(), nodes = new Set([k]);
    const go = (i, exit) => {
      const q = exit, nk = nodeAt(q);
      if (nk >= 0 && nk !== k) { nodes.add(nk); segs.add(i); return true; }
      if (nk === k) return false;
      let ok = false, any = false;
      (AT[K(q)] || []).forEach(j => {
        if (j === i || seen.has(j)) return; const c = PC[j], a = c.p[0], b = c.p[c.p.length - 1];
        let ex = null;
        if (c.dir) { if (!up && K(a) === K(q)) ex = b; if (up && K(b) === K(q)) ex = a; } else ex = K(a) === K(q) ? b : a;
        if (!ex) return; any = true; seen.add(j); if (go(j, ex)) ok = true;
      });
      if (!any && PC[i].dir) ok = true;   // вход/выход за пределы схемы
      if (ok) segs.add(i); return ok;
    };
    PC.forEach((c, i) => {
      const a = c.p[0], b = c.p[c.p.length - 1], ia = nodeAt(a) === k, ib = nodeAt(b) === k; if (!ia && !ib) return;
      let ex = null;
      if (c.dir) { if (!up && ia) ex = b; if (up && ib) ex = a; } else ex = ia ? b : a;
      if (ex && !seen.has(i)) { seen.add(i); go(i, ex); }
    });
    return [segs, nodes];
  }
  const adj = NN.map((_, k) => { const [d, dn] = flow(k, false), [u, un] = flow(k, true); return { e: [...d, ...u], n: [...dn, ...un] }; });
  const eg = PC.map((c, i) => { const e = EE[c.ei]; used.add(e.c); const go = e.go ? ` data-tgo="${e.go}"` : '';
    return `<polyline class="tf-ln tf-${e.c}${e.go ? ' tf-go' : ''}"${go} data-e="${i}" pathLength="1" style="animation-delay:${150 + c.ei * 25}ms" points="${c.p.map(q => q.join(',')).join(' ')}"${e.a && c.last ? ` marker-end="url(#tfa-${e.c})"` : ''}/>`; });
  const ng = NN.map((n, i) => {
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2, go = n.go ? ` data-tgo="${n.go}" role="button"` : '';
    const lines = n.t ? n.t.split('\n') : [];
    const shp = n.s === 'comp' ? `<path class="tf-ic" d="M${n.x},${n.y} L${n.x + n.w},${n.y + n.h * .25} L${n.x + n.w},${n.y + n.h * .75} L${n.x},${n.y + n.h} Z"/>`
      : n.s === 'hx' ? `<rect class="tf-ic" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="2"/><path class="tf-icx" d="M${n.x + 4},${n.y + 3} L${n.x + n.w - 4},${n.y + n.h - 3} M${n.x + n.w - 4},${n.y + 3} L${n.x + 4},${n.y + n.h - 3}"/>`
      : `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="8"/>`;
    return `<g class="tf-n ${n.c ? 'tf-' + n.c : 'tf-u'}${n.s ? ' tf-shp' : ''}" data-i="${i}" data-e="${adj[i].e.join(' ')}" data-nb="${adj[i].n.join(' ')}" tabindex="0"${go} style="animation-delay:${i * 45}ms">${shp}${lines.length ? L(cx, cy - (lines.length - 1) * 6.75 + 4.5, n.t) : ''}</g>`;
  });
  const tg = (sc.texts || []).map(t => { const go = (t[4] || '').startsWith('go:') ? t[4].slice(3) : ''; return go ? `<g class="tf-go" data-tgo="${go}" tabindex="0" role="button">${L(t[0], t[1], t[2], t[3], 'tf-lab tf-link')}</g>` : L(t[0], t[1], t[2], t[3], 'tf-lab ' + (t[4] || '')); });
  const defs = [...used].map(c => `<marker id="tfa-${c}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="tf-ah tf-${c}" d="M0,0 L10,5 L0,10 Z"/></marker>`).join('');
  const leg = `<div class="tf-leg">${Object.keys(TF_NAMES).filter(c => used.has(c)).map(c => `<span><i class="tf-${c}"></i>${TF_NAMES[c]}</span>`).join('')}</div>`;
  return `<div class="tf-wrap"><div class="fl-tools"><span class="tf-hint">Наведите на блок, чтобы выделить связанные потоки</span><div><button type="button" class="fl-btn" data-tf="full">Во весь экран</button></div></div><div class="tf-scroll"><svg class="tf" viewBox="0 0 ${sc.w} ${sc.h}" style="--tfw:${sc.w}" role="img" aria-label="${esc(sc.title)}"><defs>${defs}</defs>${eg.join('')}${ng.join('')}${tg.join('')}</svg></div>${leg}</div>`;
}
function tfBind(root) {
  root.querySelectorAll('.tf-wrap').forEach(W => {
    const svg = W.querySelector('svg.tf'); if (!svg) return;
    const on = i => { const g = svg.querySelector(`.tf-n[data-i="${i}"]`); W.classList.add('focus'); g.dataset.e.split(' ').forEach(j => { const l = j && svg.querySelector(`.tf-ln[data-e="${j}"]`); if (l) l.classList.add('on'); }); g.dataset.nb.split(' ').forEach(j => { const n = j && svg.querySelector(`.tf-n[data-i="${j}"]`); if (n) n.classList.add('on'); }); };
    const off = () => { W.classList.remove('focus'); svg.querySelectorAll('.on').forEach(x => x.classList.remove('on')); };
    svg.querySelectorAll('.tf-n').forEach(g => { g.addEventListener('mouseenter', () => on(g.dataset.i)); g.addEventListener('focus', () => on(g.dataset.i)); g.addEventListener('mouseleave', off); g.addEventListener('blur', off); });
    const fb = W.querySelector('[data-tf="full"]'); if (fb) fb.addEventListener('click', () => { const p = W.closest('.panel') || W; if (document.fullscreenElement) document.exitFullscreen(); else if (p.requestFullscreen) p.requestFullscreen(); });
  });
}
RENDER.tech = {
  field(k) {
    const T = DATA.tech && DATA.tech[k];
    if (!T) return `<section>${secHead(`Технологические схемы · ${FN(k)}`, 'Технологические блок-схемы объектов месторождения.')}<div class="panel"><div class="empty-note">Технологические схемы по ${esc(FS(k))} пока не добавлены. Сейчас в разделе есть схемы ТШО.</div><p style="margin-top:12px"><button type="button" class="btn-link" data-goto="Y">Открыть схемы ТШО</button></p></div></section>`;
    const L = T.schemes, cur = L.some(x => x.id === sub('tech')) ? sub('tech') : L[0].id, sc = L.find(x => x.id === cur);
    return `<section>${secHead(`Технологические схемы · ${FN(k)}`, 'Упрощённые технологические блок-схемы: от промысловых объектов до заводов и отгрузки продукции. Нажмите на завод на схеме, чтобы открыть его схему.')}
      <div class="obj-sel"><span class="obj-sel-l">Выберите объект</span>${seg('tech', L.map(x => ({ v: x.id, t: x.b })), cur, '')}</div>
      <div class="panel"><div class="chart-head"><h3>${esc(sc.title)}</h3></div>${tfSvg(sc)}${sc.note ? `<p class="note">${esc(sc.note)}</p>` : ''}</div></section>`;
  },
  all() { return this.field('Y'); }
};
document.addEventListener('click', e => { const t = e.target.closest('[data-tgo]'); if (!t) return; S.sub.tech = t.dataset.tgo; const y = window.scrollY; render('soft'); window.scrollTo(0, y); });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-tgo]')) { e.preventDefault(); e.target.closest('[data-tgo]').click(); } });


// ---------- Умный поиск по модели (без ИИ, работает в браузере) ----------
const KS = { idx: null };
const KS_FIELD = { X: ['нкок', 'скп', 'кашаган', 'ncoc', 'северо-каспий', 'северокаспий', 'каспий'], Y: ['тшо', 'тенгиз', 'tco', 'королевск'], Z: ['кпо', 'карачаганак', 'kpo'], D: ['дунга', 'dunga'] };
const KS_MON = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const KS_MN = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const KS_STOP = new Set(['какой', 'какая', 'какое', 'какие', 'каков', 'сколько', 'по', 'в', 'во', 'на', 'за', 'у', 'и', 'или', 'а', 'с', 'со', 'к', 'о', 'об', 'от', 'до', 'из', 'для', 'мне', 'покажи', 'показать', 'найди', 'найти', 'что', 'где', 'как', 'есть', 'ли', 'это', 'был', 'была', 'было', 'были', 'всего', 'текущий', 'текущая', 'месторождение', 'месторождения', 'месторождении', 'проект', 'данные', 'год', 'году', 'года', 'г', 'млн', 'т', 'тонн', 'млрд', 'м3', 'м³']);
const ksNorm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"“”(),;:!?\/\\]+/g, ' ').replace(/\s+/g, ' ').trim();
const ksStem = t => t.length > 5 ? t.slice(0, Math.max(5, t.length - 2)) : t;
function ksBuild() {
  const SAVE = { ...S.sub }, keep = CHARTS.slice(), out = [];
  const views = [];
  TABS.forEach(t => {
    if (t.id === 'ov') { views.push({ tab: 'ov', field: 'all', sub: {} }); return; }
    FIELDS.forEach(k => {
      if (t.id === 'geo') { views.push({ tab: t.id, field: k, sub: { geoView: 'res' } }); if (DATA.geo[k] && DATA.geo[k].info) views.push({ tab: t.id, field: k, sub: { geoView: 'dev' } }); }
      else if (t.id === 'tech') { const T = DATA.tech && DATA.tech[k]; if (T) T.schemes.forEach(sc => views.push({ tab: 'tech', field: k, sub: { tech: sc.id } })); }
      else views.push({ tab: t.id, field: k, sub: {} });
    });
  });
  const P = new DOMParser();
  views.forEach(v => {
    Object.keys(S.sub).forEach(x => delete S.sub[x]); Object.assign(S.sub, SAVE, v.sub);
    CHARTS.length = 0; let html;
    try { html = v.field === 'all' ? RENDER[v.tab].all() : RENDER[v.tab].field(v.field); } catch (e) { return; }
    const doc = P.parseFromString(`<div>${html}</div>`, 'text/html');
    const tabT = (TABS.find(t => t.id === v.tab) || {}).t;
    const base = { tab: v.tab, field: v.field, sub: v.sub, tabT };
    let sec = '', pan = '';
    const tx = el => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
    const kv = el => { if (!el) return ''; const sm = el.querySelector('small'), u = sm ? tx(sm) : '', a = tx(el); return (u && a.endsWith(u) ? a.slice(0, a.length - u.length).trim() + ' ' + u : a); };
    doc.querySelectorAll('.sub-h, .chart-head h3, .kpi, .params > div, .gi-facts > div, .gi-obj li, table, .hb-row, .tf-n').forEach(el => {
      if (el.matches('.sub-h')) { sec = tx(el); pan = ''; out.push({ ...base, type: 'sec', label: sec, sec: '' }); return; }
      if (el.matches('.chart-head h3')) { pan = tx(el); out.push({ ...base, type: 'sec', label: pan, sec }); return; }
      const ctx = { sec, pan };
      if (el.matches('.kpi')) out.push({ ...base, ...ctx, type: 'val', label: tx(el.querySelector('.l')), value: kv(el.querySelector('.v')), note: tx(el.querySelector('.s')) });
      else if (el.matches('.params > div')) out.push({ ...base, ...ctx, type: 'val', label: tx(el.querySelector('.l')), value: kv(el.querySelector('.v')) });
      else if (el.matches('.gi-facts > div')) out.push({ ...base, ...ctx, type: 'val', label: tx(el.querySelector('dt')), value: tx(el.querySelector('dd')) });
      else if (el.matches('.gi-obj li')) out.push({ ...base, ...ctx, type: 'val', label: tx(el.querySelector('b')), value: '', note: tx(el.querySelector('span')) });
      else if (el.matches('.tf-n')) { const t = tx(el); if (t) out.push({ ...base, ...ctx, type: 'sec', label: t, sec: pan || sec }); }
      else if (el.matches('.hb-row')) { const l = el.querySelector('.hb-l'); const x = l && l.querySelector('.hb-x'); const lab = l ? tx(l).replace(tx(x), '').trim() : ''; out.push({ ...base, ...ctx, type: 'val', label: lab, value: [...el.querySelectorAll('.hb-v')].map(tx).filter(Boolean).join(' / '), note: tx(x) }); }
      else if (el.matches('table')) {
        const hd = [...el.querySelectorAll('thead th')].map(tx);
        el.querySelectorAll('tbody tr:not(.grp)').forEach(tr => { const c = [...tr.children].map(tx); if (!c[0]) return; out.push({ ...base, ...ctx, type: 'row', label: c[0] + (c[1] && !/\d/.test(c[1]) && hd[1] && !/,|%/.test(hd[1]) ? ' · ' + c[1] : ''), cols: hd.slice(1).map((h, i) => [h, c[i + 1]]).filter(x => x[1] && x[1] !== '—').slice(0, 8) }); });
      }
    });
    CHARTS.forEach(c => {
      const el = doc.getElementById(c.id), sp = c.spec; if (!sp || !sp.cats || !sp.series) return;
      const p = el && el.closest('.panel'), ttl = p ? tx(p.querySelector('.chart-head h3')) : (sp.title || '');
      sp.series.forEach(s => (s.values || []).forEach((val, i) => {
        if (val == null || !isFinite(val)) return;
        const cat = String(sp.cats[i]); let cl = cat; try { cl = sp.tipTitle ? tx(P.parseFromString(sp.tipTitle(sp.cats[i], i), 'text/html').body) : sp.xFmt ? sp.xFmt(sp.cats[i]) : cat; } catch (e) { /* подпись по умолчанию */ }
        out.push({ ...base, type: 'pt', label: s.name, cat, catL: cl, value: fmt(val, Math.abs(val) < 10 ? 2 : 1) + (s.unit ? ' ' + s.unit : ''), pan: ttl, sec: '' });
      }));
    });
  });
  Object.keys(S.sub).forEach(x => delete S.sub[x]); Object.assign(S.sub, SAVE);
  CHARTS.length = 0; keep.forEach(c => CHARTS.push(c));
  if (MAP_HTML) { const mt = document.querySelector('#mapSec .sec-head'); out.push({ tab: 'mk', field: 'all', sub: {}, tabT: 'Маркетинг', type: 'sec', map: true, label: 'Карта: месторождения и маршруты экспорта', note: 'карта месторождений нефтепроводы трубопроводы маршруты экспорта НПЗ точки сдачи КТК КТО Атырау–Самара КазТрансОйл география расположение ' + (mt ? mt.textContent : ''), sec: '' }); }
  out.forEach(e => { e.lab = ksNorm(e.label + ' ' + (e.catL || '')); e.txt = ksNorm([e.tabT, e.sec, e.pan, e.label, e.catL, e.note, (e.cols || []).map(c => c[0]).join(' ')].join(' ')); });
  return out;
}
const KS_SYN = [['надеж', 'отказ', 'эффектив', 'простой', 'простои'], ['выброс', 'пг', 'парник', 'co2', 'со2'], ['кс', 'казахстанск', 'местн', 'мс'], ['чдд', 'npv', 'доход', 'выручк', 'прибыл'], ['электроэнерг', 'электрич', 'энерг'], ['скваж', 'фонд'], ['карт', 'маршрут', 'нефтепровод', 'трубопровод'], ['кин', 'коэффициент извлечен'], ['газ', 'газов'], ['нефт', 'жу', 'жидк']];
function ksVar(t) { const g = KS_SYN.find(g => g.some(v => t.startsWith(v) || v.startsWith(t) && t.length >= 3)); return g ? [t].concat(g) : [t]; }
function ksParse(q) {
  let n = ksNorm(q); const r = { fields: [], mon: null, year: null, toks: [] };
  Object.entries(KS_FIELD).forEach(([k, al]) => al.forEach(a => { if (n.includes(a)) { if (!r.fields.includes(k)) r.fields.push(k); n = n.replace(new RegExp(a + '\\S*', 'g'), ' '); } }));
  const y = n.match(/\b(20\d\d)\b/); if (y) { r.year = +y[1]; n = n.replace(y[0], ' '); }
  n.split(' ').forEach(t => {
    if (!t) return;
    const mi = KS_MON.findIndex(m => m === 'ма' ? /^ма[йяе]$/.test(t) : t.startsWith(m)); if (mi >= 0) { r.mon = mi + 1; return; }
    if (KS_STOP.has(t) || t.length < 2) return;
    r.toks.push(ksStem(t));
  });
  return r;
}
function ksCatMatch(e, r) {
  const m = String(e.cat).match(/^(\d{4})(?:-(\d{2}))?/);
  if (!m) return !r.mon && !r.year ? true : false;
  if (r.year && +m[1] !== r.year) return false;
  if (r.mon) return m[2] && +m[2] === r.mon;
  return r.year ? !m[2] : false;
}
function ksSearch(q) {
  if (!KS.idx) KS.idx = ksBuild();
  const r = ksParse(q); if (!r.toks.length && !r.fields.length) return { r, ans: [], secs: [] };
  const timed = r.mon || r.year;
  let sc = KS.idx.map(e => {
    if (r.fields.length && !r.fields.includes(e.field) && e.field !== 'all') return null;
    if (e.type === 'pt' && (!timed || !ksCatMatch(e, r))) return null;
    let s = 0, all = true;
    r.toks.forEach(t => { const V = ksVar(t); if (V.some(v => e.lab.includes(v))) s += 2; else if (V.some(v => e.txt.includes(v))) s += 1; else all = false; });
    if (!r.toks.length) s = e.type === 'sec' ? 1 : 0.5;
    if (!s) return null;
    if (all) s += 2;
    if (e.type === 'val') s += .6; if (e.type === 'pt') s += timed ? 2.5 : 0; if (e.type === 'row') s += .3;
    if (e.field === 'all' && r.fields.length && !e.map) s -= 3;
    if (/факт/.test(e.lab)) s += .1;
    if (e.map) s += 3;
    return { e, s };
  }).filter(Boolean);
  if (timed && !r.year && r.mon) { // месяц без года: самый поздний год, где есть данные
    const ys = sc.filter(x => x.e.type === 'pt').map(x => +String(x.e.cat).slice(0, 4)); const ly = Math.max(...ys);
    if (isFinite(ly)) sc = sc.filter(x => x.e.type !== 'pt' || +String(x.e.cat).slice(0, 4) === ly);
  }
  sc.sort((a, b) => b.s - a.s);
  const best = sc.length ? sc[0].s : 0, seen = new Set();
  const uniq = list => list.filter(x => { const k = [x.e.type, x.e.field, x.e.tab, x.e.label, x.e.value, x.e.catL, x.e.pan].join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
  const ans = uniq(sc.filter(x => x.e.type !== 'sec' && x.s >= best * .6)).slice(0, 10);
  const secs = uniq(sc.filter(x => x.e.type === 'sec')).slice(0, 6);
  return { r, ans, secs };
}
function ksGo(e) {
  document.querySelector('.ks-modal') && document.querySelector('.ks-modal').remove();
  if (e.map) { S.tab = 'mk'; if (S.field === undefined) S.field = 'all'; render(); setTimeout(() => { const m = $('#mapSec'); if (m) { m.scrollIntoView({ behavior: 'smooth', block: 'start' }); m.classList.add('ks-flash'); setTimeout(() => m.classList.remove('ks-flash'), 2600); } }, 150); return; }
  S.tab = e.tab; S.field = e.field; Object.assign(S.sub, e.sub || {}); render();
  const want = ksNorm(e.type === 'sec' ? e.label : (e.pan || e.sec || e.label));
  setTimeout(() => {
    const els = [...document.querySelectorAll('#main .sub-h, #main .chart-head h3, #main .kpi .l, #main td:first-child, #main .tf-n')];
    const t = els.find(x => ksNorm(x.textContent) === want) || els.find(x => ksNorm(x.textContent).includes(want)) || (e.type !== 'sec' && els.find(x => ksNorm(x.textContent) === ksNorm(e.label)));
    const box = t && (t.closest('.panel, .kpi, tr, .tf-n') || t);
    if (box) { box.scrollIntoView({ behavior: 'smooth', block: 'center' }); box.classList.add('ks-flash'); setTimeout(() => box.classList.remove('ks-flash'), 2600); }
  }, 120);
}
const KS_EX = ['карта маршрутов экспорта', 'добыча нефти ТШО октябрь', 'фонд скважин КПО', 'КИН Дунга', 'выбросы ПГ НКОК 2025', 'местное содержание ТШО', 'вязкость нефти Кашаган', 'выработка электроэнергии ТШО август'];
function ksOpen(q0 = '') {
  if (document.querySelector('.ks-modal')) return;
  const m = document.createElement('div'); m.className = 'ks-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', 'Поиск по модели');
  m.innerHTML = `<div class="ks-box"><div class="ks-top"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input type="search" class="ks-in" placeholder="Спросите о модели: например, «добыча нефти ТШО октябрь»" autocomplete="off" spellcheck="false"><button type="button" class="ks-x" aria-label="Закрыть">Esc</button></div><div class="ks-res" aria-live="polite"></div></div>`;
  document.body.appendChild(m);
  const inp = m.querySelector('.ks-in'), res = m.querySelector('.ks-res');
  const close = () => { m.remove(); document.removeEventListener('keydown', kd); };
  const kd = ev => { if (ev.key === 'Escape') close(); };
  document.addEventListener('keydown', kd);
  m.addEventListener('click', ev => { if (ev.target === m || ev.target.closest('.ks-x')) close(); });
  let cur = [];
  const chip = e => `<span class="ks-chip">${e.map ? 'Карта' : e.field === 'all' ? 'Все' : esc(FS(e.field))}</span><span class="ks-tab">${esc(e.tabT)}</span>`;
  const draw = () => {
    const q = inp.value.trim();
    if (!q) { res.innerHTML = `<p class="ks-hint">Пишите обычными словами: показатель, месторождение и при необходимости месяц или год. Поиск работает в браузере — данные никуда не отправляются.</p><div class="ks-ex">${KS_EX.map(x => `<button type="button" data-ksq="${esc(x)}">${esc(x)}</button>`).join('')}</div>`; return; }
    if (!KS.idx) res.innerHTML = '<p class="ks-hint">Готовлю индекс по модели…</p>';
    setTimeout(() => {
      const { r, ans, secs } = ksSearch(q); cur = ans.map(x => x.e).concat(secs.map(x => x.e));
      if (!cur.length) { res.innerHTML = `<p class="ks-hint">Ничего не нашлось. Попробуйте другое слово (например, «добыча», «запасы», «скважины», «выбросы», «КИН») и укажите месторождение.</p>`; return; }
      const flt = [r.fields.length ? r.fields.map(FS).join(', ') : '', r.mon ? KS_MN[r.mon - 1] + (r.year ? ' ' + r.year : '') : r.year || ''].filter(Boolean).join(' · ');
      res.innerHTML = (flt ? `<p class="ks-flt">Фильтр: ${esc(flt)}</p>` : '') +
        (ans.length ? `<h4>Ответы</h4>` + ans.map((x, i) => { const e = x.e; const val = e.type === 'row' ? e.cols.map(c => `<span><em>${esc(c[0])}</em> ${esc(c[1])}</span>`).join('') : `<b>${esc(e.value || '')}</b>`; return `<button type="button" class="ks-a" data-ki="${i}"><span class="ks-l">${esc(e.label)}${e.catL ? ` · ${esc(e.catL)}` : ''}${e.note ? `<small>${esc(e.note)}</small>` : ''}</span><span class="ks-v${e.type === 'row' ? ' row' : ''}">${val}</span><span class="ks-m">${chip(e)}${e.pan || e.sec ? `<span class="ks-p">${esc(e.pan || e.sec)}</span>` : ''}</span></button>`; }).join('') : '') +
        (secs.length ? `<h4>Разделы</h4>` + secs.map((x, i) => `<button type="button" class="ks-s" data-ki="${ans.length + i}"><span class="ks-l">${esc(x.e.label)}</span><span class="ks-m">${chip(x.e)}</span></button>`).join('') : '');
    }, KS.idx ? 0 : 30);
  };
  let tmr; inp.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(draw, 160); });
  inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { const b = res.querySelector('[data-ki]'); if (b) b.click(); } });
  res.addEventListener('click', ev => { const ex = ev.target.closest('[data-ksq]'); if (ex) { inp.value = ex.dataset.ksq; draw(); inp.focus(); return; } const b = ev.target.closest('[data-ki]'); if (b) { const e = cur[+b.dataset.ki]; close(); ksGo(e); } });
  inp.value = q0; draw(); setTimeout(() => inp.focus(), 30);
}
function ksMount() {
  const w = document.querySelector('.utilbar .wrap'); if (!w || w.querySelector('.ks-btn')) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'theme-btn ks-btn'; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>Поиск по модели <kbd>Ctrl K</kbd>';
  b.addEventListener('click', () => ksOpen()); w.insertBefore(b, w.querySelector('#themeBtn'));
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'л' || e.key === 'K') && DATA) { e.preventDefault(); ksOpen(); } });

const EXP_SECTIONS = [['ov', 'Общие данные'], ['geo', 'Геология'], ['prod', 'Добыча'], ['mk', 'Маркетинг'], ['en', 'Электроэнергетика'], ['eco', 'Экология'], ['rel', 'Надёжность'], ['lc', 'Местное содержание'], ['econ', 'Экономика'], ['proj', 'Проекты']];
const FIELD_HEX = { Y: '0D3B66', X: '2C7BB6', Z: '6FB1DC', D: '8A9BB0' };
const asofText = () => { const l = LAST_COMMON(); return `${MNF[+l.slice(5) - 1]} ${l.slice(0, 4)}`; };

function openExport() {
  if ($('#expModal')) return;
  const m = document.createElement('div');
  m.id = 'expModal'; m.className = 'exp-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'expTitle');
  m.innerHTML = `<div class="exp-card">
    <div class="exp-head"><h2 id="expTitle">Выгрузка справки</h2><button type="button" class="exp-x" aria-label="Закрыть">×</button></div>
    <p class="exp-sub">Выберите разделы — в документ попадут сводки по всем месторождениям. Данные на ${asofText()}.</p>
    <div class="exp-all"><button type="button" data-all="1">Выбрать все</button><button type="button" data-all="0">Снять все</button></div>
    <div class="exp-list">${EXP_SECTIONS.map(([v, t]) => `<label><input type="checkbox" value="${v}" checked> ${t}</label>`).join('')}</div>
    <label class="exp-opt"><input type="checkbox" id="expFields"> Добавить страницы по каждому месторождению <span>(только PDF, документ станет длиннее)</span></label>
    <div class="exp-btns"><button type="button" class="exp-btn" data-fmt="pptx">Скачать PowerPoint</button><button type="button" class="exp-btn alt" data-fmt="pdf">Скачать PDF</button></div>
    <p class="exp-note">PowerPoint собирается с редактируемыми таблицами и диаграммами. PDF: откроется окно печати — выберите «Сохранить как PDF».</p>
    <p class="exp-status" id="expStatus" role="status"></p></div>`;
  document.body.appendChild(m);
  const close = () => m.remove();
  m.addEventListener('click', e => {
    if (e.target === m || e.target.closest('.exp-x')) return close();
    const all = e.target.closest('[data-all]');
    if (all) { $$('.exp-list input', m).forEach(i => { i.checked = all.dataset.all === '1'; }); return; }
    const b = e.target.closest('[data-fmt]');
    if (!b) return;
    const secs = $$('.exp-list input:checked', m).map(i => i.value);
    const st = $('#expStatus');
    if (!secs.length) { st.textContent = 'Выберите хотя бы один раздел.'; return; }
    if (b.dataset.fmt === 'pdf') { const wf = $('#expFields').checked; close(); exportPDF(secs, wf); return; }
    st.textContent = 'Собираем презентацию…'; $$('.exp-btn', m).forEach(x => { x.disabled = true; });
    exportPPTX(secs).then(() => close()).catch(err => { st.textContent = 'Не удалось собрать презентацию: ' + (err && err.message || err); $$('.exp-btn', m).forEach(x => { x.disabled = false; }); });
  });
  document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
  $('.exp-list input', m).focus();
}

/* ---------- PDF: страница для печати из выбранных разделов ---------- */
function exportPDF(secs, withFields) {
  const prevTheme = document.documentElement.dataset.theme;
  document.documentElement.dataset.theme = 'light';
  CHARTS.length = 0;
  const logo = ($('.brand-logo') || {}).src || '';
  let html = `<div class="pr-cover"><img src="${logo}" alt="КазМұнайГаз"><h1>Крупные нефтегазовые проекты</h1><p class="pr-sub">Аналитическая справка · данные на ${asofText()}</p>
    <p class="pr-list">${secs.map(v => EXP_SECTIONS.find(x => x[0] === v)[1]).join(' · ')}</p><p class="pr-org">Департамент крупных нефтегазовых проектов АО НК «КазМунайГаз»</p><p class="pr-date">Сформировано ${new Date().toLocaleDateString('ru-RU')} · для служебного пользования</p></div>`;
  secs.forEach(t => {
    html += `<div class="pr-sec">${RENDER[t].all()}</div>`;
    if (withFields) FIELDS.forEach(k => { html += `<div class="pr-sec">${RENDER[t].field(k)}</div>`; });
    else if (DATA.refs) FIELDS.forEach(k => { const r = refPanel(t, k); if (r) html += `<div class="pr-ref"><h3 class="sub-h">${esc(FN(k))}</h3>${r}</div>`; });
  });
  const root = document.createElement('div');
  root.id = 'printRoot'; root.innerHTML = html;
  document.body.appendChild(root);
  document.body.classList.add('printing');
  drawAll(); enhance(root);
  const done = () => {
    window.removeEventListener('afterprint', done);
    root.remove(); document.body.classList.remove('printing');
    if (prevTheme) document.documentElement.dataset.theme = prevTheme; else delete document.documentElement.dataset.theme;
    render('soft');
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 500);
}

/* ---------- PowerPoint ---------- */
function loadScript(urls) {
  return urls.reduce((p, u) => p.catch(() => new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = u; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); })), Promise.reject());
}
function logoPNG() {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0); res(c.toDataURL('image/png')); };
    img.onerror = () => res(null);
    img.src = ($('.brand-logo') || {}).src || '';
  });
}
async function exportPPTX(secs) {
  if (!window.PptxGenJS) await loadScript(['https://cdnjs.cloudflare.com/ajax/libs/pptxgenjs/3.12.0/pptxgen.bundle.js', 'https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js']);
  const logo = await logoPNG();
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; pptx.title = 'Крупные нефтегазовые проекты'; pptx.company = 'АО НК «КазМунайГаз» — Департамент крупных нефтегазовых проектов'; pptx.author = 'Департамент крупных нефтегазовых проектов АО НК «КазМунайГаз»';
  const NAVY = '0B2A4A', BLUE = '0083C9', CYAN = '00AEEF', INK = '1F2D3D', MUTED = '6B7A8F', F = 'Arial';
  const foot = `© Департамент крупных нефтегазовых проектов АО НК «КазМунайГаз» · данные на ${asofText()}`;
  pptx.defineSlideMaster({ title: 'KMG', background: { color: 'FFFFFF' },
    objects: [{ rect: { x: 0, y: 0, w: 13.33, h: 0.1, fill: { color: BLUE } } }, { rect: { x: 0, y: 0.1, w: 13.33, h: 0.03, fill: { color: CYAN } } },
      ...(logo ? [{ image: { x: 11.35, y: 0.3, w: 1.6, h: 0.41, data: logo } }] : []),
      { text: { text: foot, options: { x: 0.5, y: 7.05, w: 9, h: 0.3, fontFace: F, fontSize: 9, color: MUTED } } }],
    slideNumber: { x: 12.5, y: 7.05, fontFace: F, fontSize: 9, color: MUTED } });
  const tSlide = (title, sub) => { const sl = pptx.addSlide({ masterName: 'KMG' }); sl.addText(title, { x: 0.5, y: 0.3, w: 10.6, h: 0.6, fontFace: F, fontSize: 24, bold: true, color: NAVY }); if (sub) sl.addText(sub, { x: 0.5, y: 0.88, w: 10.6, h: 0.35, fontFace: F, fontSize: 12, color: MUTED }); return sl; };
  const tbl = (sl, head, rows, opt = {}) => {
    const H = head.map((h, i) => ({ text: h, options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, align: i && !opt.left ? 'right' : 'left' } }));
    const B = rows.map((r, ri) => r.map((c, i) => ({ text: c == null ? '—' : String(c), options: { color: INK, fill: { color: ri % 2 ? 'F2F6FA' : 'FFFFFF' }, align: i && !opt.left ? 'right' : 'left', bold: !!opt.boldLast && ri === rows.length - 1 } })));
    sl.addTable([H, ...B], { x: opt.x || 0.5, y: opt.y || 1.45, w: opt.w || 12.33, fontFace: F, fontSize: opt.fs || 12, border: { type: 'solid', pt: 0.5, color: 'D5DEE8' }, rowH: 0.42, autoPage: false, colW: opt.colW });
  };
  const note = (sl, t, y = 6.35) => sl.addText(t, { x: 0.5, y, w: 12.3, h: 0.55, fontFace: F, fontSize: 10, color: MUTED });
  const names = FIELDS.map(FN), short = FIELDS.map(FS), colors = FIELDS.map(k => FIELD_HEX[k] || BLUE);
  const P = v => v == null || isNaN(v) ? '—' : pct(v, 1);

  // титул
  const t0 = pptx.addSlide(); t0.background = { color: NAVY };
  if (logo) { t0.addShape(pptx.ShapeType.rect, { x: 0.6, y: 0.6, w: 3.1, h: 0.95, fill: { color: 'FFFFFF' } }); t0.addImage({ data: logo, x: 0.75, y: 0.7, w: 2.8, h: 0.72 }); }
  t0.addShape(pptx.ShapeType.rect, { x: 0.6, y: 2.55, w: 1.2, h: 0.06, fill: { color: CYAN } });
  t0.addText('Крупные нефтегазовые проекты', { x: 0.6, y: 2.75, w: 12, h: 0.9, fontFace: F, fontSize: 36, bold: true, color: 'FFFFFF' });
  t0.addText(`Аналитическая справка · ${short.join(', ')}`, { x: 0.6, y: 3.65, w: 12, h: 0.5, fontFace: F, fontSize: 18, color: 'BFD9EE' });
  t0.addText(`Данные на ${asofText()} · разделы: ${secs.map(v => EXP_SECTIONS.find(x => x[0] === v)[1]).join(', ')}`, { x: 0.6, y: 4.3, w: 12, h: 0.5, fontFace: F, fontSize: 13, color: 'BFD9EE' });
  t0.addText('Департамент крупных нефтегазовых проектов АО НК «КазМунайГаз»', { x: 0.6, y: 5.55, w: 12, h: 0.8, fontFace: F, fontSize: 13, color: 'FFFFFF', valign: 'top' });
  t0.addText(`Сформировано ${new Date().toLocaleDateString('ru-RU')} · для служебного пользования`, { x: 0.6, y: 6.7, w: 8, h: 0.35, fontFace: F, fontSize: 11, color: '8FB3D1' });

  const ref = (k, sec) => DATA.refs && DATA.refs[k] && DATA.refs[k][sec];
  const refTitle = t => { const x = t.replace('Справочно: ', ''); return x[0].toUpperCase() + x.slice(1); };
  for (const t of secs) {
    if (t === 'ov' && DATA.overview) {
      const K = FIELDS.filter(k => ovF(k)), nm = K.map(FS);
      const L = (f, i) => f[i] ? `${f[i].l}: ${ovNum(f[i].v).replace(/<[^>]+>/g, '')} ${f[i].u}` : '—';
      const sl = tSlide('Общие данные по месторождениям', `данные на ${OV().asof}`);
      const rowsA = [
        ['Контракт', ...K.map(k => { const c = ovF(k).contract; return `${c.type}, ${c.from}–${c.to} гг.`; })],
        ['Накопленная добыча', ...K.map(k => ovF(k).cum.map((_, i) => L(ovF(k).cum, i)).join('\n'))],
        ['Запасы', ...K.map(k => { const r = ovF(k).res; return `(${r.head || 'геологические / ост. извлекаемые'})\n` + r.rows.map(x => `${x.l}: ${ovNum(x.geo)} / ${x.rec == null ? '—' : ovNum(x.rec)} ${x.u}`).join('\n') + (r.extra ? `\n${r.extra.l}: ${ovNum(r.extra.v)} ${r.extra.u}` : ''); })],
        ['Текущая добыча', ...K.map(k => ovF(k).cur.map((_, i) => L(ovF(k).cur, i)).join('\n'))]];
      tbl(sl, ['Показатель', ...nm], rowsA, { colW: [2.33, 2.5, 2.5, 2.5, 2.5], fs: 10, left: true });
      const s2 = tSlide('Общие данные: объекты, экспорт, финансы', `данные на ${OV().asof}`);
      const rowsB = [
        ['Производственные объекты', ...K.map(k => { const f = ovF(k).fac; return (f.n ? f.n + '\n' : '') + f.rows.map(r => `${r.l} — ${r.v}`).join('\n'); })],
        ['Экспортные маршруты', ...K.map(k => ovF(k).exp.map(r => r.v ? `${r.l} — ${r.v}` : r.l).join('\n'))],
        ['Финансовые итоги', ...K.map(k => { const f = ovF(k).fin; return f.period + ':\n' + f.rows.map(r => `${r.l} — ${ovNum(r.v)} ${r.u}`).join('\n'); })]];
      tbl(s2, ['Показатель', ...nm], rowsB, { colW: [2.33, 2.5, 2.5, 2.5, 2.5], fs: 10, left: true });
    }
    if (t === 'prod') {
      const st = FIELDS.map(k => prodStats(k, 'oil', LAST_COMMON())), n = st[0].months;
      const rows = FIELDS.map((k, i) => [names[i], fmt(st[i].fYTD, 0), fmt(st[i].pYTD, 0), P(st[i].ratio), fmt(st[i].plan26, 0), fmt(st[i].fact25, 0)]);
      const F_ = sum(st.map(x => x.fYTD)), P_ = sum(st.map(x => x.pYTD));
      rows.push(['Итого', fmt(F_, 0), fmt(P_, 0), P(F_ / P_), fmt(sum(st.map(x => x.plan26)), 0), fmt(sum(st.map(x => x.fact25)), 0)]);
      const sl = tSlide(`Добыча нефти, ${ytdLabel(n)}`, 'тыс. т');
      tbl(sl, ['Месторождение', 'Факт', 'План за период', 'Выполнение', 'План 2026', 'Факт 2025'], rows, { boldLast: true, colW: [4.33, 1.6, 1.8, 1.6, 1.5, 1.5] });
      const s2 = tSlide('Добыча нефти по месяцам, 2026', 'факт, тыс. т');
      s2.addChart(pptx.ChartType.bar, FIELDS.map((k, i) => ({ name: short[i], labels: MN.slice(0, n), values: DATA.prod[k].mon.oil.fact.slice(12, 12 + n).map(v => v || 0) })),
        { x: 0.5, y: 1.4, w: 12.3, h: 5.4, barGrouping: 'clustered', chartColors: colors, showLegend: true, legendPos: 'b', legendFontFace: F, catAxisLabelFontFace: F, valAxisLabelFontFace: F, valAxisLabelFormatCode: '# ##0', dataLabelFontFace: F });
      if (PLN()) {
        const cats = plCats(), hd = ['Месторождение', '2025 факт', '2026 план'].concat(PLN().years.map(y => `${y} БП`));
        [false, true].forEach(kmg => {
          const s3 = tSlide(`План добычи нефти до 2031 года · ${kmg ? 'доля КМГ' : '100% проектов'}`, 'тыс. т; 2027 — план по письму, 2028–2031 — бизнес-план');
          const rows = FIELDS.map((k, i) => [names[i] + (kmg ? ` (${plRateL(k)})` : '')].concat(cats.map(y => fmt(plOil(k, y, kmg), 0))));
          rows.push(['Итого'].concat(cats.map(y => fmt(sum(FIELDS.map(k => plOil(k, y, kmg) || 0)), 0))));
          tbl(s3, hd, rows, { boldLast: true, colW: [3.73].concat(cats.map(() => 8.6 / cats.length)), fs: 11 });
          s3.addChart(pptx.ChartType.bar, FIELDS.map((k, i) => ({ name: short[i], labels: cats.map(y => y === '2025' ? '2025 ф' : y === '2026' ? '2026 п' : y), values: cats.map(y => Math.round((plOil(k, y, kmg) || 0))) })),
            { x: 0.5, y: 4.1, w: 12.3, h: 2.8, barGrouping: 'stacked', chartColors: colors, showLegend: true, legendPos: 'r', legendFontFace: F, catAxisLabelFontFace: F, valAxisLabelFontFace: F, valAxisLabelFormatCode: '# ##0' });
        });
      }
    }
    if (t === 'geo') {
      const T = FIELDS.map(k => k === 'Y' ? DATA.geo.Y.objects[0] : DATA.geo[k].totals[0]);
      const sl = tSlide('Запасы нефти по основной категории', 'млн т');
      tbl(sl, ['Месторождение', 'Категория', 'Геологические', 'Извлекаемые', 'Доля извлекаемых', 'КИН утв.', 'КИН тек.'],
        FIELDS.map((k, i) => [names[i], T[i].cat, fmt(T[i].geoOil, 1), fmt(T[i].recOil, 1), P(T[i].recOil / T[i].geoOil), T[i].kin0 != null ? fmtF(T[i].kin0, 3) : '—', T[i].kin != null ? fmtF(T[i].kin, 3) : '—']),
        { colW: [4.03, 1.3, 1.6, 1.5, 1.6, 1.15, 1.15] });
      FIELDS.forEach(k => { const r = ref(k, 'geo'); if (!r) return; const s3 = tSlide(refTitle(r.title), FN(k)); tbl(s3, ['Показатель', 'Значение'], r.rows, { colW: [4.3, 8.03], fs: 13, left: true }); });
    }
    if (t === 'mk') {
      const rows = FIELDS.map((k, i) => { const pr = DATA.mk[k].products[0], st = mkStats(pr); return [names[i], ytdLabel(st.li + 1), fmt(st.f, 0), fmt(st.p, 0), P(st.r), st.price != null ? fmtF(st.price, 1) : '—']; });
      const sl = tSlide('Реализация нефти, 2026', 'тыс. т; средневзвешенная цена, $/барр.');
      tbl(sl, ['Месторождение', 'Период', 'Факт', 'План', 'Выполнение', 'Ср. цена'], rows, { colW: [4.33, 2.0, 1.5, 1.5, 1.5, 1.5] });
      const lis = FIELDS.map(k => mkStats(DATA.mk[k].products[0]).li), mx = Math.max(...lis);
      const lag = FIELDS.filter((k, i) => lis[i] < mx).map(k => `${FS(k)} — по ${MNF[lis[FIELDS.indexOf(k)]]}`);
      if (lag.length) note(sl, `Периоды различаются: ещё нет данных за последний месяц для ${lag.join(', ')}.`);
      FIELDS.forEach(k => {
        const r = ref(k, 'mk'); if (!r) return;
        const s3 = tSlide(refTitle(r.title), FN(k));
        s3.addChart(pptx.ChartType.doughnut, [{ name: 'Доля', labels: ['Экспорт', 'Внутренний рынок'], values: [r.export, r.domestic] }],
          { x: 0.5, y: 1.4, w: 4.6, h: 4.6, chartColors: [NAVY, CYAN], showLegend: true, legendPos: 'b', legendFontFace: F, showPercent: true, dataLabelColor: 'FFFFFF', dataLabelFontFace: F, holeSize: 55 });
        tbl(s3, ['Направление', 'Маршрут и стоимость транспортировки'], r.rows, { x: 5.4, y: 1.6, w: 7.4, colW: [2.6, 4.8], fs: 13, left: true });
      });
    }
    if (t === 'en') {
      const sl = tSlide('Электроэнергетика: собственная генерация', 'установленная мощность — МВт; выработка — МВт·ч');
      tbl(sl, ['Месторождение', 'Установленная, МВт', 'Выработка, МВт·ч', 'Загрузка', 'Период / режим'],
        FIELDS.map((k, i) => { const e = enSummary(k); return [names[i], fmt(e.cap, 1), fmt(e.out, 1), P(e.out / e.cap), e.label]; }), { colW: [4.33, 1.8, 1.8, 1.6, 2.8] });
      note(sl, 'Периоды данных разные: они указаны в последнем столбце.');
    }
    if (t === 'eco') {
      const sl = tSlide('Выбросы парниковых газов', 'тыс. т CO₂-экв.');
      tbl(sl, ['Месторождение', '2024', '2025', 'Квота 2025', '2025 к квоте'],
        FIELDS.map((k, i) => { const Y = ecoYears(k), a = Y['2024'] || {}, b = Y['2025'] || {}; return [names[i], a.t != null ? fmt(a.t, 1) : '—', b.t != null ? fmt(b.t, 1) : '—', b.q ? fmt(b.q, 1) : 'нет квоты', b.q ? P(b.t / b.q) : '—']; }), { colW: [4.33, 1.9, 1.9, 2.0, 2.2] });
      FIELDS.forEach(k => {
        const r = ref(k, 'eco'); if (!r) return;
        const s3 = tSlide(refTitle(r.title), `${FN(k)} · т CO₂`);
        s3.addChart(pptx.ChartType.bar, [{ name: 'т CO₂', labels: ['Квота', 'Факт'], values: [r.quota, r.fact] }],
          { x: 0.5, y: 1.4, w: 6.2, h: 5, chartColors: [NAVY, CYAN], showValue: true, dataLabelFormatCode: '# ##0', dataLabelFontFace: F, catAxisLabelFontFace: F, valAxisLabelFontFace: F, valAxisLabelFormatCode: '# ##0' });
        tbl(s3, ['Показатель', 'Значение'], [['Квота', `${fmt(r.quota, 0)} т`], ['Факт', `${fmt(r.fact, 0)} т`], ['Факт к квоте', P(r.fact / r.quota)], ['Запас до квоты', `${fmt(r.quota - r.fact, 0)} т`]], { x: 7.1, y: 1.6, w: 5.7, colW: [2.6, 3.1], fs: 13, left: true });
      });
    }
    if (t === 'rel') {
      const yrs = ['2022', '2023', '2024', '2025', '2026'];
      const sl = tSlide('Надёжность: среднегодовая фактическая эффективность', '%');
      tbl(sl, ['Месторождение'].concat(yrs.map(y => y === '2026' ? '2026 (с нач. года)' : y)),
        FIELDS.map((k, i) => { const Y = relYear(k); return [names[i]].concat(yrs.map(y => Y[y] && Y[y].f != null ? P(Y[y].f) : '—')); }), { colW: [4.33, 1.5, 1.5, 1.5, 1.5, 2.0] });
    }
    if (t === 'econ') {
      const sl = tSlide('Экономика: исполнение ГРПиБ с начала года', 'млн $');
      tbl(sl, ['Месторождение', 'Период', 'Capex план', 'Capex факт', 'Исполн.', 'Opex план', 'Opex факт', 'Исполн.', 'Удельные OPEX, $/барр.'],
        FIELDS.map((k, i) => { const g = DATA.econ[k].grp, c = grpRow(k, /^Капитальн/), o = grpRow(k, /^(Эксплуатац|Операц)/), u = grpRow(k, /баррель/); return [names[i], g.period, c ? fmt(c.ytdPlan, 1) : '—', c ? fmt(c.ytdFact, 1) : '—', c && c.ytdPlan ? P(c.ytdFact / c.ytdPlan) : '—', o ? fmt(o.ytdPlan, 1) : '—', o ? fmt(o.ytdFact, 1) : '—', o && o.ytdPlan ? P(o.ytdFact / o.ytdPlan) : '—', u && u.ytdFact != null ? fmtF(u.ytdFact, 2) : '—']; }), { colW: [3.13, 1.0, 1.2, 1.2, 1.0, 1.2, 1.2, 1.0, 1.4], fs: 11 });
      const s2 = tSlide('Денежные потоки Республики по годам', 'млн $, факт по 2025 год');
      const yrs = [...new Set(FIELDS.flatMap(k => DATA.econ[k].cash.rows.map(r => r.y)))].filter(y => y >= 2010 && y <= 2025).sort();
      s2.addChart(pptx.ChartType.bar, FIELDS.map((k, i) => { const C = DATA.econ[k].cash, j = C.cols.findIndex(c => /Республики/.test(c)); return { name: short[i], labels: yrs.map(String), values: yrs.map(y => { const r = C.rows.find(x => x.y === y); return r && j >= 0 ? (r.v[j] || 0) : 0; }) }; }),
        { x: 0.5, y: 1.4, w: 12.3, h: 5.4, barGrouping: 'stacked', chartColors: colors, showLegend: true, legendPos: 'b', legendFontFace: F, catAxisLabelFontFace: F, valAxisLabelFontFace: F, valAxisLabelFormatCode: '# ##0' });
    }
    if (t === 'proj') {
      const A = pjAll();
      const rows = A.map(x => [x.k ? FS(x.k) : (x.p.owner || ''), x.p.name, x.p.stage, x.p.fin && x.p.fin.capex != null ? fmt(x.p.fin.capex) : '—', x.p.fin && x.p.fin.npv != null ? fmt(x.p.fin.npv) : '—', x.p.fin && x.p.fin.irr != null ? fmtF(x.p.fin.irr, 1) + '%' : '—', x.p.fin && x.p.fin.pp ? String(x.p.fin.pp) : '—', x.p.finish || '—']);
      const sl = tSlide('Портфель инвестиционных проектов', 'CAPEX и NPV — млн $');
      tbl(sl, ['Проект', 'Название', 'Стадия', 'CAPEX', 'NPV', 'IRR', 'Окуп.', 'Завершение'], rows, { colW: [1.3, 2.3, 1.6, 1.0, 1.0, 0.9, 0.8, 3.43], fs: 9, left: true });
    }
    if (t === 'lc') {
      const sl = tSlide('Местное содержание: доля МС в закупках', 'последний доступный период');
      tbl(sl, ['Месторождение', 'Период', 'Доля МС'], FIELDS.map((k, i) => { const d = DATA.lc.dyn[k].filter(x => x.share != null).pop(); return [names[i], d ? d.y : '—', d ? P(d.share) : '—']; }), { colW: [6.33, 3.0, 3.0] });
    }
  }
  await pptx.writeFile({ fileName: `КНП_справка_${LAST_COMMON()}.pptx` });
}

/* --- спарклайн: факт сплошной линией, план пунктиром --- */
function spark(fact, plan, color) {
  const W = 220, H = 44, n = fact.length;
  const vals = fact.concat(plan).filter(v => v != null);
  if (!vals.length) return '';
  const mx = Math.max(...vals) * 1.08 || 1;
  const X = i => 3 + i * (W - 6) / (n - 1), Y = v => H - 3 - v / mx * (H - 8);
  const path = arr => { let d = '', pen = false; arr.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); pen = true; }); return d; };
  const pts = fact.map((v, i) => v == null ? null : [X(i), Y(v)]).filter(Boolean);
  const area = pts.length > 1 ? `M${pts[0][0].toFixed(1)} ${H}` + pts.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + `L${pts[pts.length - 1][0].toFixed(1)} ${H}Z` : '';
  const lp = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
    (n > 12 ? `<line x1="${X(11.5)}" x2="${X(11.5)}" y1="0" y2="${H}" style="stroke:var(--rule);stroke-width:1"/>` : '') +
    `<path class="fx-fade" d="${area}" style="fill:${color};opacity:.13"/>` +
    `<path d="${path(plan)}" style="fill:none;stroke:var(--muted);stroke-width:1.2" stroke-dasharray="3 3"/>` +
    `<path class="fx-line" pathLength="1" d="${path(fact)}" style="fill:none;stroke:${color};stroke-width:2" stroke-linejoin="round" stroke-linecap="round"/>` +
    (lp ? `<circle cx="${lp[0]}" cy="${lp[1]}" r="2.6" style="fill:${color}"/>` : '') + `</svg>`;
}
function sparkProd(k) {
  const p = DATA.prod[k], s = p.mon.oil;
  return `<span class="spark-l">Нефть 2025–2026, пунктир — план</span>${spark(s.fact, s.plan, FC(k))}`;
}

/* --- интерактив новых визуализаций (после каждой отрисовки) --- */
function enhance(root) {
  if (!REDUCED) $$('.scheme .scu, .flow .scu', root).forEach(el => countUp(el, 1100));
  flowEnhance(root);
  $$('.hb', root).forEach(h => { const pnl = h.closest('.panel'); if (pnl) pnl.classList.add('hbp'); });
  const live = $$('.donut, .rings, .hbp', root);
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('vis', e.isIntersecting))); live.forEach(el => io.observe(el)); }
  else live.forEach(el => el.classList.add('vis'));
  $$('.donut', root).forEach(d => {
    const cv = d.querySelector('.dn-v'), cl = d.querySelector('.dn-l'), dv = cv.textContent, dl = cl.textContent;
    const set = i => {
      $$('[data-dn-i]', d).forEach(x => x.classList.toggle('on', i != null && x.dataset.dnI === i));
      d.classList.toggle('hov', i != null);
      if (i == null) { cv.textContent = dv; cl.textContent = dl; return; }
      const s = d.querySelector(`.dn-seg[data-dn-i="${i}"]`); cv.textContent = s.dataset.p; cl.textContent = s.dataset.l;
    };
    d.addEventListener('pointerover', e => { const t = e.target.closest('[data-dn-i]'); set(t ? t.dataset.dnI : null); });
    d.addEventListener('pointerleave', () => set(null));
  });
  $$('.plt', root).forEach(h => {
    const tip = h.querySelector('.tip'), sv = h.querySelector('svg');
    const move = e => { const c = e.target.closest('.plt-s'); $$('.plt-s.on', h).forEach(x => x.classList.remove('on'));
      if (!c) { tip.style.opacity = 0; return; } c.classList.add('on');
      tip.innerHTML = c.dataset.tip; tip.style.opacity = 1;
      const hr = h.getBoundingClientRect(), cr = c.querySelector('.plt-hit').getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      let left = cr.right - hr.left + 8; if (left + tw > hr.width) left = cr.left - hr.left - tw - 8;
      tip.style.transform = `translate(${clamp(left, 0, Math.max(0, hr.width - tw))}px,${clamp(e.clientY - hr.top - th / 2, 0, Math.max(0, hr.height - th))}px)`; };
    sv.addEventListener('pointermove', move); sv.addEventListener('pointerdown', move);
    sv.addEventListener('pointerleave', () => { tip.style.opacity = 0; $$('.plt-s.on', h).forEach(x => x.classList.remove('on')); });
  });
  $$('.hm', root).forEach(h => {
    const tip = h.querySelector('.tip');
    const move = e => {
      const c = e.target.closest('.hm-c[data-tip]');
      if (!c) { tip.style.opacity = 0; return; }
      tip.innerHTML = c.dataset.tip; tip.style.opacity = 1;
      const hr = h.getBoundingClientRect(), cr = c.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      const left = clamp(cr.left - hr.left + cr.width / 2 - tw / 2, 0, Math.max(0, hr.width - tw));
      let top = cr.top - hr.top - th - 6; if (top < 0) top = cr.bottom - hr.top + 6;
      tip.style.transform = `translate(${left}px,${top}px)`;
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerdown', move);
    h.addEventListener('pointerleave', () => { tip.style.opacity = 0; });
  });
}

/* --- дополнительные блоки визуализации по вкладкам --- */
const tipRow = (a, b) => `<div class="r"><span>${a}</span><span>${b}</span></div>`;
const EXTRA = {
  prodAll() {
    const st = FIELDS.map(k => ({ k, ...prodStats(k, 'oil', LAST_COMMON()) }));
    const F = sum(st.map(s => s.fYTD)), mo = st[0].months;
    const dn = donut(st.map(s => ({ label: FS(s.k), v: s.fYTD, color: FC(s.k), text: `${fmt(s.fYTD)} тыс. т` })), { v: fmt(F / 1000, 2), l: 'млн т нефти' });
    const rg = rings(st.map(s => ({ label: `${dotHTML(s.k)}${FS(s.k)}`, r: s.plan26 ? s.fYTD / s.plan26 : null, text: s.plan26 ? pct(s.fYTD / s.plan26, 0) : '—', color: FC(s.k), mark: mo / 12, sub: `${fmt(s.fYTD)} из ${fmt(s.plan26)} тыс. т` })));
    return `<h3 class="sub-h">Карта выполнения плана</h3>${prodPFBlock()}` +
      `<div class="grid2" style="margin-top:16px">${panel(`Вклад в добычу нефти, ${ytdLabel(mo)}`, 'тыс. т', dn, 'Наведите на сегмент или строку легенды.')}` +
      `${panel('Годовой план 2026: сколько уже добыто', 'факт / план года', rg, `Риска на кольце — доля прошедшего года (${mo} из 12 мес.). Дуга короче риски — добыча отстаёт от равномерного графика.`)}</div>`;
  },
  prodField(k, key, st) {
    const p = DATA.prod[k], s = p.mon[key], u = s.unit;
    const P = s.plan.slice(12, 24), Fa = s.fact.slice(12, 24);
    let a = 0, b = 0;
    const cumP = P.map(v => (a += v || 0)), cumF = Fa.map((v, i) => i <= st.li - st.i26 ? (b += v || 0) : null);
    const ch = chartBox({
      title: 'Нарастающим итогом', cats: MONTHS26,
      series: [{ name: 'План, нарастающим', color: 'var(--ink-2)', kind: 'line', dash: true, values: cumP, unit: u, dots: false },
      { name: 'Факт, нарастающим', color: FC(k), kind: 'line', area: true, width: 2.6, values: cumF, unit: u }],
      xFmt: c => MN[+c.slice(5) - 1], tipTitle: c => mLong(c),
      tipExtra: i => cumF[i] != null ? tipRow('Отклонение', `${cumF[i] - cumP[i] >= 0 ? '+' : ''}${fmt(cumF[i] - cumP[i])} ${u}`) : ''
    });
    const f25 = sum(s.fact.slice(0, st.months));
    const rg = rings([
      { label: 'План с начала года', r: st.ratio, text: pct(st.ratio, 0), color: FC(k), sub: `${fmt(st.fYTD)} из ${fmt(st.pYTD)} ${u}` },
      { label: 'Годовой план 2026', r: st.plan26 ? st.fYTD / st.plan26 : null, text: st.plan26 ? pct(st.fYTD / st.plan26, 0) : '—', color: FC(k), mark: st.months / 12, sub: `риска — прошло ${st.months} из 12 мес.` },
      { label: `К ${ytdLabel(st.months).replace(' 2026', '')} 2025`, r: f25 ? st.fYTD / f25 : null, text: f25 ? pct(st.fYTD / f25, 0) : '—', color: 'var(--c7)', sub: `в 2025 за тот же период — ${fmt(f25)} ${u}` }
    ]);
    return `<div class="grid2" style="margin-top:16px">${panel(`${s.name}: 2026 нарастающим итогом`, u, ch, 'Разрыв между линиями — накопленное отклонение от плана.')}${panel('Темп выполнения', '', rg)}</div>`;
  },
  geoAll() {
    const T = FIELDS.map(k => ({ k, t: k === 'Y' ? DATA.geo.Y.objects[0] : DATA.geo[k].totals[0] }));
    const R = sum(T.map(x => x.t.recOil));
    return `<h3 class="sub-h">Структура запасов</h3><div class="grid2">${panel('Доля в извлекаемых запасах нефти', 'млн т', donut(T.map(x => ({ label: FS(x.k), v: x.t.recOil, color: FC(x.k), text: `${fmt(x.t.recOil, 0)} млн т` })), { v: fmt(R / 1000, 2), l: 'млрд т' }))}` +
      `${panel('Достигнутый КИН от утверждённого', 'КИН текущий / начальный', rings(T.filter(x => x.t.kin0).map(x => ({ label: `${dotHTML(x.k)}${FS(x.k)} · ${esc(x.t.cat)}`, r: x.t.kin != null ? x.t.kin / x.t.kin0 : null, text: x.t.kin != null ? pct(x.t.kin / x.t.kin0, 0) : '—', color: FC(x.k), sub: `КИН ${fmtF(x.t.kin, 3)} из ${fmtF(x.t.kin0, 3)}` }))), 'Какая часть проектного коэффициента извлечения уже достигнута.')}</div>`;
  },
  mkAll() {
    const S2 = FIELDS.map(k => ({ k, st: mkStats(DATA.mk[k].products[0]) }));
    return `<h3 class="sub-h">Карта реализации нефти</h3>${panel('Реализация нефти 2026: план и факт по месяцам', 'тыс. т', `<p class="pf-how">Как читать: сверху — выполнение плана, снизу — <b>факт / план</b>. План — сумма по всем направлениям.</p>${mkPF()}`, 'Пунктирные ячейки — месяцы без факта: показан только план.')}<div style="margin-top:16px">${panel('Выполнение плана реализации нефти, 2026', 'факт / план за период', rings(S2.map(({ k, st }) => ({ label: `${dotHTML(k)}${FS(k)}`, r: st.r, text: pct(st.r, 0), color: FC(k), sub: `${fmt(st.f)} из ${fmt(st.p)} тыс. т, ${ytdLabel(st.li + 1)}` }))))}</div>`;
  },
  enAll() {
    const E = FIELDS.map(k => ({ k, ...enSummary(k) }));
    return `<div style="margin-top:16px">${panel('Доля в установленной мощности генерации', 'МВт', donut(E.map(x => ({ label: FS(x.k), v: x.cap, color: FC(x.k), text: `${fmt(x.cap, 1)} МВт` })), { v: fmt(sum(E.map(x => x.cap)), 0), l: 'МВт всего' }))}</div>`;
  },
  ecoAll() {
    const Y = FIELDS.map(k => ({ k, o: ecoYears(k)['2025'] })).filter(x => x.o && x.o.t);
    if (!Y.length) return '';
    return `<div style="margin-top:16px">${panel('Структура выбросов, 2025', 'тыс. т CO₂-экв.', donut(Y.map(x => ({ label: FS(x.k), v: x.o.t, color: FC(x.k), text: `${fmt(x.o.t, 1)} тыс. т` })), { v: fmt(sum(Y.map(x => x.o.t)), 0), l: 'тыс. т CO₂-экв.' }), 'Выбросы за 2025 год по данным листов «Экология».')}</div>`;
  },
  relAll() {
    return `<div style="margin-top:16px">${pfBlock('pfRel', 'Эффективность: план и факт по месяцам', '%', relPF, 'Цвет — разница факта с планом в процентных пунктах. * — план выше 100% (вероятная ошибка в данных), месяц исключён из среднего.', 'Как читать: сверху — <b>фактическая эффективность</b>, снизу — план. Наведите на ячейку для подробностей.')}</div>`;
  },
  lcAll() {
    const L = FIELDS.map(k => ({ k, d: DATA.lc.dyn[k].filter(x => x.share != null).pop() })).filter(x => x.d);
    return `<div style="margin-top:16px">${panel('Доля МС в общих затратах, последний период', '%', rings(L.map(x => ({ label: `${dotHTML(x.k)}${FS(x.k)}`, r: x.d.share, text: pct(x.d.share, 0), color: FC(x.k), sub: esc(x.d.y) }))))}</div>`;
  }
};

/* --- герой: живой поток добычи нефти по месторождениям --- */
const HERO = {};
function hexA(c, a) {
  c = c.trim();
  if (c[0] === '#') { if (c.length === 4) c = '#' + [...c.slice(1)].map(x => x + x).join(''); const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
  return c;
}
function lighten(c, a) {
  if (c[0] !== '#') return c;
  if (c.length === 4) c = '#' + [...c.slice(1)].map(x => x + x).join('');
  const n = parseInt(c.slice(1), 16), f = v => Math.round(v + (255 - v) * a).toString(16).padStart(2, '0');
  return '#' + f(n >> 16 & 255) + f(n >> 8 & 255) + f(n & 255);
}
function heroInit() {
  const st = FIELDS.map(k => ({ k, ...prodStats(k, 'oil', DATA.prod[k].last) }));
  const sameP = st.every(s => s.months === st[0].months), perL = sameP ? ytdLabel(st[0].months) : '2026 г. по последним данным';
  const F = sum(st.map(s => s.fYTD)), P = sum(st.map(s => s.pYTD));
  const T = FIELDS.map(k => k === 'Y' ? DATA.geo.Y.objects[0] : DATA.geo[k].totals[0]);
  $('#heroStats').innerHTML = [
    { v: fmt(F / 1000, 2), u: 'млн т', l: `нефть, факт ${perL}` },
    { v: pct(F / P), l: 'выполнение плана за период' },
    { v: fmt(sum(T.map(t => t.recOil)) / 1000, 2), u: 'млрд т', l: 'извлекаемые запасы нефти' }
  ].map(s => `<div class="hs"><span class="v">${s.v}${s.u ? `<small>${s.u}</small>` : ''}</span><span class="l">${s.l}</span></div>`).join('');
  $$('#heroStats .v').forEach(el => countUp(el, 1400));
  $('#flowCap').textContent = `Потоки нефти, ${sameP ? perL : '2026 г. (у каждого месторождения — свой последний месяц факта)'}: ширина ленты пропорциональна фактической добыче, рамка у источника — план. Нажмите на месторождение, чтобы открыть его.`;

  const cv = $('#flow'), fig = cv.parentElement, lab = $('#flowLabels'), ctx = cv.getContext('2d');
  lab.innerHTML = st.map(s => `<button type="button" class="fl" data-goto="${s.k}" aria-label="${esc(FN(s.k))}: ${fmt(s.fYTD)} тыс. т, ${pct(s.fYTD / s.pYTD, 0)} плана"><span class="dot" style="background:${({ Y: '#eaf3fb', X: '#8cc8f0', Z: '#3fa6e6', D: '#a7b6c8' })[s.k] || FC(s.k)}"></span><b>${FS(s.k)}</b><span class="fv">${fmt(s.fYTD)} тыс. т${sameP ? '' : `<small class="fp"> · янв–${MN[s.months - 1]}</small>`}</span><span class="fr ${s.fYTD >= s.pYTD ? 'up' : 'dn'}">${pct(s.fYTD / s.pYTD, 0)} плана</span></button>`).join('') ;
  const btns = $$('.fl', lab);
  let W = 0, H = 0, G = null, parts = [], col = {}, start = performance.now(), raf = 0, visible = true, lastT = 0;

  const readColors = () => { const cs = getComputedStyle(document.documentElement); const HC = { Y: '#eaf3fb', X: '#8cc8f0', Z: '#3fa6e6', D: '#a7b6c8' }; FIELDS.forEach(k => { col[k] = HC[k] || lighten(cs.getPropertyValue('--' + DATA.fields[k].color).trim() || '#ffffff', 0.3); }); };
  function layout() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = fig.clientWidth; H = fig.clientHeight;
    if (!W || !H) return;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    btns.forEach(b => { b.style.width = 'auto'; });
    const labW = Math.max(...btns.map(b => b.offsetWidth));
    const x0 = labW + 14, x1 = x0 + (W - x0) * 0.55, x2 = W - 4;
    const pad = 18, avail = H - pad * 2;
    let scale = avail * 0.46 / F;
    const slot = st.map(s => Math.max(s.fYTD, s.pYTD) * scale);
    const gap = Math.max(10, (avail - sum(slot)) / (st.length - 1));
    let y = pad;
    const items = st.map((s, i) => { const c = y + slot[i] / 2; y += slot[i] + gap; return { k: s.k, ys: c, t: Math.max(2, s.fYTD * scale), tp: s.pYTD * scale, f: s.fYTD }; });
    const TT = sum(items.map(i => i.t));
    let yt = H / 2 - TT / 2;
    items.forEach(it => { it.yt = yt + it.t / 2; yt += it.t; });
    G = { x0, x1, x2, items, TT, top: H / 2 - TT / 2 };
    btns.forEach((b, i) => { b.style.top = items[i].ys + 'px'; b.style.width = labW + 'px'; });
    const NP = Math.round(clamp(W * 0.38, 90, 220));
    parts = [];
    items.forEach((it, i) => { const n = Math.max(4, Math.round(NP * it.f / F)); for (let j = 0; j < n; j++) parts.push({ i, t: Math.random(), o: (Math.random() - 0.5) * 0.8, sp: 0.8 + Math.random() * 0.4, r: 0.9 + Math.random() * 1.3 }); });
  }
  const bez = (a, b, c, d, u) => { const v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d; };
  function pos(it, t, o) {
    const { x0, x1, x2 } = G, a = (x1 - x0) / (x2 - x0);
    if (t < a) { const u = t / a, xm = (x0 + x1) / 2; return [bez(x0, xm, xm, x1, u), bez(it.ys, it.ys, it.yt, it.yt, u) + o * it.t]; }
    return [x1 + (t - a) / (1 - a) * (x2 - x1), it.yt + o * it.t];
  }
  function ribbon(it) {
    const { x0, x1, x2 } = G, xm = (x0 + x1) / 2, h = it.t / 2;
    ctx.beginPath();
    ctx.moveTo(x0, it.ys - h); ctx.bezierCurveTo(xm, it.ys - h, xm, it.yt - h, x1, it.yt - h); ctx.lineTo(x2, it.yt - h);
    ctx.lineTo(x2, it.yt + h); ctx.lineTo(x1, it.yt + h); ctx.bezierCurveTo(xm, it.yt + h, xm, it.ys + h, x0, it.ys + h); ctx.closePath();
    const g = ctx.createLinearGradient(x0, 0, x2, 0);
    g.addColorStop(0, hexA(col[it.k], 0.55)); g.addColorStop(0.55, hexA(col[it.k], 0.32)); g.addColorStop(1, hexA(col[it.k], 0.08));
    ctx.fillStyle = g; ctx.fill();
  }
  function frame(now) {
    if (!G) return;
    const dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0; lastT = now;
    const rev = REDUCED ? 1 : clamp((now - start - 150) / 1300, 0, 1), e = 1 - Math.pow(1 - rev, 3);
    ctx.clearRect(0, 0, W, H);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, G.x0 + (W - G.x0) * e, H); ctx.clip();
    G.items.forEach(ribbon);
    ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(G.x1, G.top - 0.5); ctx.lineTo(G.x2, G.top - 0.5); ctx.moveTo(G.x1, G.top + G.TT + 0.5); ctx.lineTo(G.x2, G.top + G.TT + 0.5); ctx.stroke();
    ctx.restore();
    // «ворота» у источника: рамка — план, заливка — факт
    G.items.forEach(it => {
      ctx.fillStyle = col[it.k]; ctx.fillRect(G.x0 - 6, it.ys - it.t / 2, 4, it.t);
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.setLineDash([2, 2]); ctx.lineWidth = 1;
      ctx.strokeRect(G.x0 - 7.5, it.ys - it.tp / 2, 7, it.tp); ctx.setLineDash([]);
    });
    // частицы
    ctx.globalCompositeOperation = 'lighter';
    const lim = G.x0 + (W - G.x0) * e;
    parts.forEach(p => {
      if (!REDUCED) { p.t += dt * p.sp / 4.5; if (p.t > 1) { p.t -= 1; p.o = (Math.random() - 0.5) * 0.8; } }
      const it = G.items[p.i], [x, y] = pos(it, p.t, p.o);
      if (x > lim) return;
      const fade = Math.min(1, p.t / 0.06, (1 - p.t) / 0.12);
      ctx.fillStyle = hexA(col[it.k], 0.22 * fade); ctx.beginPath(); ctx.arc(x, y, p.r * 2.6, 0, 6.283); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.85 * fade})`; ctx.beginPath(); ctx.arc(x, y, p.r * 0.75, 0, 6.283); ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';
    if (!REDUCED && visible && !document.hidden) raf = requestAnimationFrame(frame); else raf = 0;
  }
  const kick = () => { if (!raf) { lastT = 0; raf = requestAnimationFrame(frame); } };
  readColors(); layout(); kick();
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { layout(); kick(); }, 120); });
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) kick(); }).observe(fig);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  HERO.recolor = () => { readColors(); kick(); };
}

/* ============================================================
   Boot
   ============================================================ */
/* ============================================================
   Вход: персональные учётные записи (e-mail + пароль).
   Данные зашифрованы ключом AES-256-GCM; ключ «завёрнут» отдельно для каждого
   пользователя ключом из его e-mail и пароля (PBKDF2-SHA256).
   ============================================================ */
let PAYLOAD_BYTES = null;
const SS_KEY = 'knp-sess';
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64e = u => btoa(String.fromCharCode(...u));
const normEmail = e => String(e || '').trim().toLowerCase();
async function loadPayload() {
  if (PAYLOAD_BYTES) return PAYLOAD_BYTES;
  const r = await fetch(PAYLOAD.file, { cache: 'no-store' });
  if (!r.ok) throw new Error('nofile');
  return (PAYLOAD_BYTES = new Uint8Array(await r.arrayBuffer()));
}
async function emailId(email) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${PAYLOAD.site}|${normEmail(email)}`));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function openWithKey(raw) {
  const buf = await loadPayload();
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
  const obj = JSON.parse(new TextDecoder().decode(pt));
  DATA = obj.d; MAP_HTML = obj.m;
}
async function unwrapKey(email, pw) {
  const id = await emailId(email);
  const u = (PAYLOAD.users || []).find(x => x.id === id);
  // для неизвестного адреса всё равно считаем ключ — чтобы ответ не выдавал, есть ли такой пользователь
  const salt = u ? b64d(u.s) : crypto.getRandomValues(new Uint8Array(16));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(`${normEmail(email)}\n${pw}`), 'PBKDF2', false, ['deriveKey']);
  const kek = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: PAYLOAD.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  if (!u) throw new Error('auth');
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(u.i) }, kek, b64d(u.k))); }
  catch (e) { throw new Error('auth'); }
}
/* ---------- роли и обратная связь ---------- */
const ROLE_T = { read: 'Чтение', comment: 'Комментирование', admin: 'Администратор' };
let USER = { email: '', role: 'read' };
async function setUser(email) {
  const id = await emailId(email), u = (PAYLOAD.users || []).find(x => x.id === id);
  USER = { email: normEmail(email), role: (u && u.r) || PAYLOAD.defRole || 'comment' };
  const rb = $('#reportBtn');
  if (rb) { rb.hidden = USER.role === 'read'; if (!rb.dataset.bound) { rb.dataset.bound = '1'; rb.addEventListener('click', openReport); } }
}
function reportContext() {
  const tab = (TABS.find(t => t.id === S.tab) || {}).t || S.tab;
  const fld = S.field === 'all' ? 'Все месторождения' : FS(S.field);
  const SL = { wellsF: 'Фонд скважин', geoView: 'Вид', enMonth: 'Месяц', prodYear: 'Год', pfProdYear: 'Год', prodKey: 'Показатель', mk: 'Продукт', liftY: 'Год', yPlant: 'Объект', xPart: 'Часть', tech: 'Схема', xSeason: 'Сезон', relRange: 'Период', ecoRange: 'Период', prodAnnAll: 'Период', eView: 'Вид' };
  const SV = { res: 'Запасы', dev: 'Разработка', all: 'Все' };
  const fv = v => /^\d{4}-\d{2}$/.test(v) ? `${MN[+v.slice(5) - 1]} ${v.slice(0, 4)}` : (SV[v] || v);
  const subs = Object.entries(S.sub || {}).map(([k, v]) => [/^wellsF/.test(k) ? 'wellsF' : k, v]).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${SL[k] || k}: ${fv(String(v))}`).join('; ');
  return { tab, fld, subs, url: location.href.startsWith('http') ? location.href : '' };
}
function openReport() {
  if ($('#repModal')) return;
  const to = PAYLOAD.report || [], c = reportContext();
  const m = document.createElement('div');
  m.id = 'repModal'; m.className = 'exp-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'repTitle');
  m.innerHTML = `<div class="exp-card rep-card">
    <div class="exp-head"><h2 id="repTitle">Сообщить о проблеме</h2><button type="button" class="exp-x" aria-label="Закрыть">×</button></div>
    <p class="exp-sub">Комментарий получат только ответственные за модель${to.length ? ` (${esc(to.join(', '))})` : ''}. Другие пользователи его не увидят.</p>
    <div class="rep-ctx"><span>Раздел</span><b>${esc(c.tab)}</b><span>Месторождение</span><b>${esc(c.fld)}</b>${c.subs ? `<span>Настройки вида</span><b>${esc(c.subs)}</b>` : ''}<span>Данные на</span><b>${esc(asofText())}</b></div>
    <label class="rep-l" for="repType">Тип</label>
    <select id="repType" class="rep-in"><option>Данные отображаются некорректно</option><option>Ошибка или расхождение в цифрах</option><option>Не работает функция / вёрстка</option><option>Предложение по улучшению</option><option>Другое</option></select>
    <label class="rep-l" for="repText">Описание</label>
    <textarea id="repText" class="rep-in" rows="5" placeholder="Что не так и где именно: карточка, график, таблица, строка. Если знаете верное значение — укажите его и источник."></textarea>
    <div class="exp-btns"><button type="button" class="exp-btn" data-act="mail">Открыть письмо в Outlook</button><button type="button" class="exp-btn alt" data-act="copy">Скопировать текст</button></div>
    <p class="exp-note">Письмо откроется в вашей почтовой программе с заполненными получателями и текстом — проверьте и нажмите «Отправить». Если почта не открылась, скопируйте текст и отправьте его вручную${to.length ? ` на ${esc(to.join(', '))}` : ''}.</p>
    <p class="exp-status" id="repStatus" role="status"></p></div>`;
  document.body.appendChild(m);
  const close = () => m.remove(), st = $('#repStatus');
  const build = () => {
    const txt = $('#repText').value.trim();
    if (!txt) { st.textContent = 'Опишите проблему.'; $('#repText').focus(); return null; }
    const subj = `[КНП] ${$('#repType').value}: ${c.tab} · ${c.fld}`;
    const body = [`Тип: ${$('#repType').value}`, `Раздел: ${c.tab}`, `Месторождение: ${c.fld}`, c.subs ? `Настройки вида: ${c.subs}` : '', `Данные на: ${asofText()}`, c.url ? `Ссылка: ${c.url}` : '', '', 'Описание:', txt, '', `Отправитель: ${USER.email}`, `Дата: ${new Date().toLocaleString('ru-RU')}`].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
    return { subj, body };
  };
  m.addEventListener('click', async e => {
    if (e.target === m || e.target.closest('.exp-x')) return close();
    const b = e.target.closest('[data-act]'); if (!b) return;
    const r = build(); if (!r) return;
    if (b.dataset.act === 'mail') {
      if (!to.length) { st.textContent = 'Получатели не настроены — скопируйте текст и отправьте администратору.'; return; }
      location.href = `mailto:${to.map(encodeURIComponent).join(',')}?subject=${encodeURIComponent(r.subj)}&body=${encodeURIComponent(r.body)}`;
      st.textContent = 'Открываем почту…';
    } else {
      const t = `${r.subj}\n\n${r.body}`;
      try { await navigator.clipboard.writeText(t); st.textContent = 'Текст скопирован.'; }
      catch (er) { const ta = $('#repText'); ta.value = t; ta.select(); st.textContent = 'Выделите текст в поле и скопируйте (Ctrl+C).'; }
    }
  });
  document.addEventListener('keydown', function esc2(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc2); } });
  $('#repText').focus();
}
/* накопленная добыча в «Общих данных» — из раздела «Добыча» (годовые итоги + помесячный факт текущего года) */
function syncOvCum() {
  const OVF = (DATA.overview || {}).fields || {};
  FIELDS.forEach(k => {
    const f = OVF[k], p = DATA.prod[k], em = ((DATA.econMain || {}).rows || {})[k];
    if (!f || !p || !em || !f.cum || !f.cum.length) return;
    const yr = p.last.slice(0, 4), M = p.months;
    const yrs = Object.keys(em).filter(y => y < yr && em[y] && em[y][0]).sort();
    const mon = key => sum(M.map((m, i) => m.startsWith(yr) && m <= p.last ? (p.mon[key] && p.mon[key].fact[i]) || 0 : 0));
    const oil = (sum(yrs.map(y => em[y][0])) + mon('oil')) / 1000;
    const gas = (sum(Object.keys(em).filter(y => y < yr).map(y => em[y][1] || 0)) + mon('agas')) / 1000;
    const nx = +p.last.slice(5) + 1, asof = nx > 12 ? `01.01.${+yr + 1}` : `01.${String(nx).padStart(2, '0')}.${yr}`;
    const PI = ((DATA.passports || {}).items || {})[k], gen = PI && PI.blocks.find(b => b[0] === 'Общие сведения'), st = gen && gen[1].find(r => r[0] === 'Начало добычи');
    const from = yrs[0], note = st && from && +st[1] < +from ? `с ${from} г.` : '';
    f.cum[0].v = +oil.toFixed(oil < 20 ? 3 : 1); if (note) f.cum[0].n = note;
    if (f.cum[1]) { f.cum[1].v = +gas.toFixed(1); if (note) f.cum[1].n = note; }
    f.cumAsof = asof; if (f.m) f.m.cumOil = f.cum[0].v;
    if (PI) { const b = PI.blocks.find(x => /^Накопленная добыча/.test(x[0])); if (b) { b[0] = `Накопленная добыча на ${asof}${note ? ` (${note})` : ''}`; b[1].forEach((r, i) => { const c = f.cum[i]; if (c) r[1] = `${fmt(c.v, c.v < 20 ? 2 : 1)} ${c.u}`; }); } }
  });
}
function startApp() {
  syncOvCum();
  const eb = $('#exportBtn'); if (eb && !eb.dataset.bound) { eb.dataset.bound = '1'; eb.addEventListener('click', openExport); }
  ksMount();
  const last = LAST_COMMON();
  $('#asof').textContent = `Факт добычи: январь–${MNF[+last.slice(5) - 1]} ${last.slice(0, 4)}`;
  $('#eyebrow').textContent = `Обзор по дисциплинам · данные на ${MN[+last.slice(5) - 1]}. ${last.slice(0, 4)}`;
  const nm = FIELDS.map(FS); $('#heroTitle').textContent = `${nm.slice(0, -1).join(', ')} и ${nm[nm.length - 1]}`;
  readHash();
  render();
  heroInit();
}
(async function gate() {
  const g = $('#gate');
  if (!PAYLOAD) {
    if (location.protocol !== 'file:') {
      g.querySelector('.gate-card').innerHTML = `<div class="gate-logo">${g.querySelector('.gate-logo').innerHTML}</div><h1 id="gateTitle" style="color:#c62f2f">Сайт временно недоступен</h1><p class="gate-sub">Файл конфигурации не найден. Обратитесь к администратору дашборда.</p>`;
      return;
    }
    g && g.remove(); document.body.classList.remove('locked'); const lo = $('#logoutBtn'); lo && lo.remove();
    const warn = document.createElement('div'); warn.className = 'src-warn'; warn.textContent = 'Исходник с открытыми данными — только для локальной работы. Не публиковать и не пересылать.';
    document.body.prepend(warn);
    startApp(); return;
  }
  const who = $('#whoami');
  const open = async email => {
    try { await setUser(email); } catch (e) { }
    if (who && email) { who.textContent = email; who.title = `Роль: ${ROLE_T[USER.role] || USER.role}`; }
    g.classList.add('open'); document.body.classList.remove('locked');
    startApp();
    setTimeout(() => g.remove(), 600);
  };
  $('#logoutBtn').addEventListener('click', () => { try { sessionStorage.removeItem(SS_KEY); } catch (e) { } location.replace(location.pathname); });
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem(SS_KEY) || 'null'); } catch (e) { }
  if (saved && saved.k) { try { await openWithKey(b64d(saved.k)); open(saved.e); return; } catch (e) { try { sessionStorage.removeItem(SS_KEY); } catch (er) { } } }
  const form = $('#gateForm'), em = $('#gateEmail'), pw = $('#gatePw'), btn = $('#gateBtn'), err = $('#gateErr'), card = g.querySelector('.gate-card');
  $('#gateEye').addEventListener('click', e => { const show = pw.type === 'password'; pw.type = show ? 'text' : 'password'; e.currentTarget.textContent = show ? 'Скрыть' : 'Показать'; e.currentTarget.setAttribute('aria-pressed', show); pw.focus(); });
  pw.addEventListener('keyup', e => { if (e.getModifierState) err.textContent = e.getModifierState('CapsLock') ? 'Включён Caps Lock' : (err.dataset.bad ? err.textContent : ''); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const email = normEmail(em.value);
    if (!email) { err.textContent = 'Введите e-mail'; em.focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'Проверьте e-mail: похоже, в адресе опечатка'; em.focus(); return; }
    if (!pw.value) { err.textContent = 'Введите пароль'; pw.focus(); return; }
    btn.disabled = true; btn.textContent = 'Проверяем…'; err.textContent = ''; delete err.dataset.bad;
    try {
      await loadPayload();
      const raw = await unwrapKey(email, pw.value);
      await openWithKey(raw);
      if ($('#gateRem').checked) { try { sessionStorage.setItem(SS_KEY, JSON.stringify({ e: email, k: b64e(raw) })); } catch (er) { } }
      pw.value = '';
      btn.textContent = 'Открываем…'; open(email);
    } catch (ex) {
      btn.disabled = false; btn.textContent = 'Войти';
      err.textContent = ex && ex.message === 'nofile' || ex instanceof TypeError ? 'Не удалось загрузить данные. Проверьте подключение и обновите страницу.' : 'Неверный e-mail или пароль. Проверьте раскладку клавиатуры и Caps Lock.'; err.dataset.bad = '1';
      card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
      pw.select();
    }
  });
  setTimeout(() => (em.value ? pw : em).focus(), 300);
})();
