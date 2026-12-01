const SALARY = 33000, STAGE1 = 25000, FULL = 60000, SPLIT = [0.60, 0.25, 0.15];
const $ = (id) => document.getElementById(id);
const kr = (v) => Math.round(v).toLocaleString('en-US') + ' kr';
const num = (v, d = 0) => v.toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
const compact = (v) => (v === 0 ? '0' : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(Number.isInteger(v / 1e6) ? 0 : 1) + 'M' : Math.round(v / 1000) + 'k');
const V = (name) => `var(--${name})`;
const pct = (rate) => { const p = Math.round(rate * 1000) / 10; return num(p, p % 1 ? 1 : 0) + '%'; };
const state = () => ({monthly: +$('in-monthly').value, saved: +$('in-saved').value, rate: +$('in-rate').value / 100});

// ---- the staged plan: all to the buffer until 25,000, then half and half until 60,000, then all to funds
function plan(monthly, saved, months) {
  let buffer = saved; const out = [];
  for (let m = 1; m <= months; m++) {
    const stage = buffer < STAGE1 ? 1 : buffer < FULL ? 2 : 3;
    const toBuffer = stage === 1 ? Math.min(monthly, FULL - buffer) : stage === 2 ? Math.min(monthly / 2, FULL - buffer) : 0;
    buffer += toBuffer;
    out.push({m, stage, toBuffer, toFunds: monthly - toBuffer, buffer});
  }
  return out;
}
const fvMonthly = (monthly, rate, n) => { const i = Math.pow(1 + rate, 1 / 12) - 1; return monthly * (Math.pow(1 + i, n) - 1) / i * (1 + i); };

// ---- shared chart pieces
function frame(el, height, aria) {
  el.replaceChildren();
  const w = Math.max(el.clientWidth - 2 * parseFloat(getComputedStyle(el).paddingLeft || 0), 220);
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${w} ${height}`).attr('width', '100%').attr('role', 'img').attr('aria-label', aria).attr('tabindex', 0);
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; el.append(tip);
  return {svg, w, tip, pad: parseFloat(getComputedStyle(el).paddingLeft || 0)};
}
function textWidth(svg, strings) {
  const g = svg.append('g'); let w = 0;
  for (const s of strings) w = Math.max(w, g.append('text').text(s).node().getComputedTextLength());
  g.remove(); return w;
}
function tipRows(tip, head, rows) {
  tip.replaceChildren();
  const h = document.createElement('div'); h.className = 'head'; h.textContent = head; tip.append(h);
  for (const [color, value, name, shape] of rows) {
    const r = document.createElement('div'); r.className = 'row';
    if (color) { const k = document.createElement('span'); k.className = 'key ' + (shape || 'line'); k.style.background = color; k.style.marginRight = '0'; r.append(k); }
    const v = document.createElement('strong'); v.textContent = value; r.append(v);
    const n = document.createElement('span'); n.className = 'name'; n.textContent = name; r.append(n);
    tip.append(r);
  }
}
function placeTip(f, xPx, top) {
  f.tip.hidden = false;
  const tw = f.tip.offsetWidth;
  let left = f.pad + xPx + 12;
  if (left + tw > f.pad + f.w) left = f.pad + xPx - tw - 12;
  f.tip.style.left = Math.max(4, left) + 'px'; f.tip.style.top = (f.pad + top) + 'px';
}
function keyNav(svg, n, getAt, show, hide) {
  svg.on('keydown', (ev) => {
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { ev.preventDefault(); const at = getAt(); show(at < 0 ? n - 1 : Math.max(0, Math.min(n - 1, at + (ev.key === 'ArrowRight' ? 1 : -1)))); }
    else if (ev.key === 'Escape') hide();
  }).on('focus', () => show(n - 1)).on('blur', hide);
}
function gridAndY(g, y, ticks, x0, x1, fmt) {
  g.selectAll('line.grid').data(ticks).join('line').attr('x1', x0).attr('x2', x1).attr('y1', (v) => y(v)).attr('y2', (v) => y(v)).style('stroke', (v) => (v === 0 ? V('line') : V('grid'))).style('stroke-width', 1);
  g.selectAll('text.yt').data(ticks).join('text').attr('x', x0 - 8).attr('y', (v) => y(v)).attr('dy', '0.32em').attr('text-anchor', 'end').text(fmt);
}

// A line chart with one y axis in kronor, a wash under each line, and a crosshair that reads every series.
function lineChart(el, cfg) {
  const f = frame(el, cfg.height, cfg.aria), {svg, w} = f, rows = cfg.rows, last = rows[rows.length - 1];
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => d3.max(cfg.series, (s) => r[s.key]))]).nice(5);
  const ticks = y.ticks(5), tickFmt = y.domain()[1] >= 10000 ? compact : (v) => num(v);
  const showEnds = w >= 430 && cfg.ends !== false;
  const endText = cfg.series.map((s) => s.short + ' ' + compact(last[s.key]));
  const m = {top: 12, bottom: 26, left: Math.ceil(textWidth(svg, ticks.map(tickFmt))) + 10, right: showEnds ? Math.ceil(textWidth(svg, endText)) + 16 : 12};
  const x = d3.scaleLinear().domain(d3.extent(rows, (r) => r.x)).range([m.left, w - m.right]);
  y.range([cfg.height - m.bottom, m.top]);
  const g = svg.append('g');
  gridAndY(g, y, ticks, m.left, w - m.right, tickFmt);
  g.selectAll('text.xt').data(cfg.xTicks(w - m.left - m.right)).join('text').attr('x', (d) => x(d)).attr('y', cfg.height - 6).attr('text-anchor', 'middle').text(cfg.xFmt);
  cfg.series.forEach((s, k) => {
    const below = cfg.series[k + 1];
    g.append('path').attr('d', d3.area().x((r) => x(r.x)).y0((r) => y(below ? Math.min(r[below.key], r[s.key]) : 0)).y1((r) => y(r[s.key]))(rows)).style('fill', s.color).style('opacity', 0.13);
  });
  cfg.series.forEach((s) => {
    g.append('path').attr('d', d3.line().x((r) => x(r.x)).y((r) => y(r[s.key]))(rows)).style('fill', 'none').style('stroke', s.color).style('stroke-width', 2).style('stroke-linejoin', 'round').style('stroke-linecap', 'round');
    g.append('circle').attr('cx', x(last.x)).attr('cy', y(last[s.key])).attr('r', 4).style('fill', s.color).style('stroke', V('panel')).style('stroke-width', 2);
  });
  if (showEnds) {
    const ends = cfg.series.map((s, i) => ({text: endText[i], y: y(last[s.key])})).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 16) { const mid = (ends[i].y + ends[i - 1].y) / 2; ends[i - 1].y = mid - 8; ends[i].y = mid + 8; }
    g.selectAll('text.end').data(ends).join('text').attr('x', x(last.x) + 9).attr('y', (d) => d.y).attr('dy', '0.32em').style('fill', V('ink')).text((d) => d.text);
  }
  const cross = g.append('line').attr('y1', m.top).attr('y2', cfg.height - m.bottom).style('stroke', V('muted')).style('stroke-width', 1).attr('visibility', 'hidden');
  const dots = cfg.series.map((s) => g.append('circle').attr('r', 4).style('fill', s.color).style('stroke', V('panel')).style('stroke-width', 2).attr('visibility', 'hidden'));
  const nearest = d3.bisector((r) => r.x).center; let at = -1;
  const show = (i) => {
    at = i; const r = rows[i];
    cross.attr('x1', x(r.x)).attr('x2', x(r.x)).attr('visibility', 'visible');
    dots.forEach((d, k) => d.attr('cx', x(r.x)).attr('cy', y(r[cfg.series[k].key])).attr('visibility', 'visible'));
    tipRows(f.tip, cfg.head(r), cfg.series.map((s) => [s.color, kr(r[s.key]), s.label]).concat(cfg.extra ? [cfg.extra(r)] : []));
    placeTip(f, x(r.x), m.top);
  };
  const hide = () => { at = -1; cross.attr('visibility', 'hidden'); dots.forEach((d) => d.attr('visibility', 'hidden')); f.tip.hidden = true; };
  const point = (ev) => show(nearest(rows, x.invert(d3.pointer(ev, svg.node())[0])));
  svg.append('rect').attr('x', m.left - 6).attr('y', 0).attr('width', Math.max(0, w - m.left - m.right) + 12).attr('height', cfg.height).style('fill', 'transparent').on('pointermove', point).on('pointerdown', point).on('pointerleave', hide);
  keyNav(svg, rows.length, () => at, show, hide);
}

// Bars on a band scale, optionally stacked in two parts, with a hover tooltip per bar.
function barChart(el, cfg) {
  const f = frame(el, cfg.height, cfg.aria), {svg, w} = f, rows = cfg.rows;
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => d3.sum(cfg.parts, (p) => r[p.key]))]).nice(4);
  const ticks = y.ticks(4), tickFmt = y.domain()[1] >= 10000 ? compact : (v) => num(v);
  const m = {top: cfg.topRoom || 14, bottom: 26, left: Math.ceil(textWidth(svg, ticks.map(tickFmt))) + 10, right: 6};
  const x = d3.scaleBand().domain(rows.map((r) => r.id)).range([m.left, w - m.right]).paddingInner(0.3).paddingOuter(0.15);
  y.range([cfg.height - m.bottom, m.top]);
  const g = svg.append('g');
  gridAndY(g, y, ticks, m.left, w - m.right, tickFmt);
  const every = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor((w - m.left - m.right) / 46))));
  g.selectAll('text.xt').data(rows.filter((r, i) => i % every === 0)).join('text').attr('x', (r) => x(r.id) + x.bandwidth() / 2).attr('y', cfg.height - 6).attr('text-anchor', 'middle').text(cfg.xFmt);
  const bw = Math.min(24, x.bandwidth()), cx = (r) => x(r.id) + x.bandwidth() / 2;
  const groups = [];
  rows.forEach((r) => {
    let base = 0; const live = cfg.parts.filter((p) => r[p.key] > 0), marks = [];
    live.forEach((p, k) => {
      const y0 = y(base) - (k > 0 ? 2 : 0), y1 = y(base + r[p.key]), top = k === live.length - 1, rad = top ? Math.min(4, bw / 2, Math.max(0, y0 - y1)) : 0, x0 = cx(r) - bw / 2;
      if (y0 - y1 > 0.5) marks.push(g.append('path').attr('d', `M${x0},${y0}V${y1 + rad}Q${x0},${y1} ${x0 + rad},${y1}H${x0 + bw - rad}Q${x0 + bw},${y1} ${x0 + bw},${y1 + rad}V${y0}Z`).style('fill', p.color));
      base += r[p.key];
    });
    groups.push(marks);
  });
  (cfg.labels || []).forEach((l) => g.append('text').attr('x', cx(l.row)).attr('y', y(d3.sum(cfg.parts, (p) => l.row[p.key])) - 6).attr('text-anchor', 'middle').style('fill', V('ink')).text(l.text));
  (cfg.spans || []).forEach((s) => {
    const xa = x(s.from.id), xb = x(s.to.id) + x.bandwidth();
    g.append('line').attr('x1', xa).attr('x2', xb).attr('y1', 14).attr('y2', 14).style('stroke', V('muted')).style('stroke-width', 1);
    if (textWidth(svg, [s.text]) <= xb - xa + 6) g.append('text').attr('x', (xa + xb) / 2).attr('y', 9).attr('text-anchor', 'middle').text(s.text);
  });
  let at = -1;
  const show = (i) => { at = i; groups.forEach((ms, k) => ms.forEach((mk) => mk.style('opacity', k === i ? 1 : 0.45))); tipRows(f.tip, cfg.head(rows[i]), cfg.tip(rows[i])); placeTip(f, cx(rows[i]), m.top); };
  const hide = () => { at = -1; groups.forEach((ms) => ms.forEach((mk) => mk.style('opacity', 1))); f.tip.hidden = true; };
  g.selectAll('rect.hit').data(rows).join('rect').attr('x', (r) => x(r.id) - (x.step() - x.bandwidth()) / 2).attr('y', 0).attr('width', x.step()).attr('height', cfg.height - m.bottom).style('fill', 'transparent')
    .on('pointermove', (ev, r) => show(rows.indexOf(r))).on('pointerdown', (ev, r) => show(rows.indexOf(r))).on('pointerleave', hide);
  keyNav(svg, rows.length, () => at, show, hide);
}

// ---- drawing everything from the three sliders
const EXAMPLE_PRICES = [100, 90, 80, 85, 95, 105];
function render() {
  const s = state(), p = plan(s.monthly, s.saved, 24), first = p[0];
  $('out-monthly').textContent = kr(s.monthly); $('out-saved').textContent = kr(s.saved); $('out-rate').textContent = pct(s.rate);
  document.querySelectorAll('[data-out="monthly"]').forEach((e) => { e.textContent = kr(s.monthly); });

  // step 1: the flow
  $('fl-living').textContent = kr(SALARY - s.monthly); $('fl-buffer').textContent = kr(first.toBuffer); $('fl-isk').textContent = kr(first.toFunds);
  ['fl-us', 'fl-se', 'fl-in'].forEach((id, k) => { $(id).textContent = kr(first.toFunds * SPLIT[k]); });
  $('cap-flow').textContent = first.stage === 1 ? `The first month of the plan. With ${kr(s.saved)} saved so far, everything goes to the buffer until it holds ${kr(STAGE1)}. The funds start after that.`
    : first.stage === 2 ? `The first month of the plan. With ${kr(s.saved)} saved so far, the amount is shared between the buffer and the funds until the buffer holds ${kr(FULL)}.`
    : `The first month of the plan. The buffer is already full, so the whole amount goes to the funds.`;

  // step 2: the staged plan
  const long = plan(s.monthly, s.saved, 600), m1 = long.findIndex((r) => r.buffer >= STAGE1) + 1, m2 = long.findIndex((r) => r.buffer >= FULL) + 1;
  const spans = [1, 2, 3].map((st) => { const rs = p.filter((r) => r.stage === st); return rs.length ? {from: rs[0], to: rs[rs.length - 1], text: 'Stage ' + st} : null; }).filter(Boolean).map((sp) => ({from: {id: sp.from.m}, to: {id: sp.to.m}, text: sp.text}));
  barChart($('chart-plan'), {height: 250, topRoom: 30, aria: 'Bar chart of where each month\'s saving goes over the first 24 months, split between the buffer and the funds',
    rows: p.map((r) => ({...r, id: r.m})), parts: [{key: 'toBuffer', color: V('buffer')}, {key: 'toFunds', color: V('growth')}], xFmt: (r) => r.m, spans,
    head: (r) => `Month ${r.m}, stage ${r.stage}`, tip: (r) => [[V('buffer'), kr(r.toBuffer), 'to the buffer', 'box'], [V('growth'), kr(r.toFunds), 'to the funds', 'box'], [null, kr(r.buffer), 'in the buffer after this month']]});
  $('cap-plan').textContent = s.saved >= FULL ? 'Your buffer is already full, so every month goes to the funds from the start.'
    : `Months on the bottom axis. With ${kr(s.monthly)} a month and ${kr(s.saved)} saved today, the buffer ${s.saved >= STAGE1 ? 'already holds ' + kr(STAGE1) : 'reaches ' + kr(STAGE1) + ' in month ' + m1} and is full at ${kr(FULL)} in month ${m2}. From then on the whole amount goes to the funds.`;

  // step 4: compounding
  const comp = d3.range(0, 361).map((n) => ({x: n / 12, worth: n ? fvMonthly(s.monthly, s.rate, n) : 0, paid: s.monthly * n}));
  lineChart($('chart-compound'), {height: 300, rows: comp, aria: 'Line chart over 30 years of what the account is worth against what was paid in',
    series: [{key: 'worth', label: 'worth', short: 'Worth', color: V('growth')}, {key: 'paid', label: 'paid in', short: 'Paid in', color: V('paid')}],
    xTicks: (pw) => (pw < 380 ? [0, 10, 20, 30] : [0, 5, 10, 15, 20, 25, 30]), xFmt: (d) => (d === 0 ? 'now' : d + 'y'),
    head: (r) => (r.x < 1 ? Math.round(r.x * 12) + ' months' : num(r.x, r.x % 1 ? 1 : 0) + ' years'), extra: (r) => [null, kr(r.worth - r.paid), 'is growth']});
  const end = comp[360];
  $('cap-compound').textContent = `${kr(s.monthly)} a month for 30 years at ${pct(s.rate)} a year. You pay in ${kr(end.paid)} and the account ends at about ${kr(end.worth)}. This assumes the full amount goes to the funds every month and a steady return, which real markets never give.`;
  const tb = $('tbl-compound').querySelector('tbody'); tb.replaceChildren();
  [5, 10, 20, 30].forEach((yrs) => { const r = comp[yrs * 12], tr = document.createElement('tr');
    [`${yrs} years`, kr(r.paid), kr(r.worth), Math.round(100 * (r.worth - r.paid) / r.worth) + '%'].forEach((t) => { const td = document.createElement('td'); td.textContent = t; tr.append(td); }); tb.append(tr); });

  // step 5: falling prices
  const ex = EXAMPLE_PRICES.map((price, i) => ({id: i + 1, x: i + 1, price, units: s.monthly / price}));
  const lo = ex.reduce((a, b) => (b.price < a.price ? b : a)), hi = ex.reduce((a, b) => (b.price > a.price ? b : a));
  lineChart($('chart-price'), {height: 170, rows: ex, ends: false, aria: 'Line chart of the unit price over six months, falling from 100 to 80 kronor and recovering to 105',
    series: [{key: 'price', label: 'per unit', short: 'Price', color: V('buffer')}], xTicks: () => [1, 2, 3, 4, 5, 6], xFmt: (d) => 'M' + d, head: (r) => 'Month ' + r.x});
  barChart($('chart-units'), {height: 170, topRoom: 22, aria: 'Bar chart of units bought each month with the same payment; the most units are bought in the month with the lowest price',
    rows: ex, parts: [{key: 'units', color: V('growth')}], xFmt: (r) => 'M' + r.id, labels: [{row: lo, text: num(lo.units, 1)}, {row: hi, text: num(hi.units, 1)}],
    head: (r) => 'Month ' + r.id, tip: (r) => [[V('growth'), num(r.units, 1) + ' units', 'bought', 'box'], [null, r.price + ' kr', 'price per unit']]});
  const units = d3.sum(ex, (r) => r.units), paid = s.monthly * ex.length;
  $('cap-dip').textContent = `M1 to M6 are the six months. The price averaged ${num(d3.mean(ex, (r) => r.price), 2)} kr, but you paid ${num(paid / units, 2)} kr per unit on average, because the cheap months bought more. After six payments of ${kr(s.monthly)} you hold ${num(units, 1)} units worth ${kr(units * 105)}, against ${kr(paid)} paid in.`;

  // step 6: real history, scaled from the 5,000 kr a month backtest
  const k = s.monthly / 5000, hist = HISTORY.map(([ym, value, invested], i) => ({x: i, ym, worth: value * k, paid: invested * k}));
  const label = (ym) => new Date(ym + '-15').toLocaleDateString('en-GB', {month: 'short', year: 'numeric'});
  const yearTicks = (rows, step) => rows.filter((r) => r.ym.endsWith('-01') && (+r.ym.slice(0, 4)) % step === 0).map((r) => r.x);
  const series = [{key: 'worth', label: 'worth', short: 'Worth', color: V('growth')}, {key: 'paid', label: 'paid in', short: 'Paid in', color: V('paid')}];
  const early = hist.slice(0, 48);
  lineChart($('chart-early'), {height: 240, rows: early, ends: false, series, aria: 'Line chart of the first four years from 2007: the account was worth less than had been paid in through late 2008 and early 2009',
    xTicks: () => yearTicks(early, 1), xFmt: (d) => hist[d].ym.slice(0, 4), head: (r) => label(r.ym), extra: (r) => [null, (r.worth >= r.paid ? '+' : '-') + kr(Math.abs(r.worth - r.paid)), 'against paid in']});
  lineChart($('chart-history'), {height: 240, rows: hist, ends: false, series, aria: 'Line chart of all twenty years from 2007: the account value pulls far above the amount paid in',
    xTicks: (pw) => yearTicks(hist, pw < 300 ? 8 : 4), xFmt: (d) => hist[d].ym.slice(0, 4), head: (r) => label(r.ym), extra: (r) => [null, (r.worth >= r.paid ? '+' : '-') + kr(Math.abs(r.worth - r.paid)), 'against paid in']});
  const worst = hist.reduce((a, b) => (b.worth - b.paid < a.worth - a.paid ? b : a)), lastH = hist[hist.length - 1];
  $('cap-real').textContent = `At the low point in ${label(worst.ym)} the account was worth ${kr(worst.worth)} against ${kr(worst.paid)} paid in. Whoever kept paying ${kr(s.monthly)} a month ended ${label(lastH.ym)} with ${kr(lastH.worth)} from ${kr(lastH.paid)} paid in.`;
}
['in-monthly', 'in-saved', 'in-rate'].forEach((id) => $(id).addEventListener('input', render));
let resizeTimer; window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 120); });
(document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(render);
render();
