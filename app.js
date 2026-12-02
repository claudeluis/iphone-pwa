'use strict';

/* ---------- Speicher ---------- */
const KEY = 'gymtrack:v1';
const DEFAULTS = { settings: { proteinGoal: 150, weightGoal: null }, sets: [], protein: [], weights: [] };

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return { ...structuredClone(DEFAULTS), ...s, settings: { ...DEFAULTS.settings, ...(s.settings || {}) } };
    }
  } catch (e) { console.error(e); }
  return structuredClone(DEFAULTS);
}
let state = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(state));

const ui = {
  tab: 'heute',
  trainDate: null,
  protDate: null,
  range: { protein: '1M', weight: '3M', progress: '3M' },
  exercise: null,
  metric: 'e1rm',
  draftEx: '', draftW: '', draftR: ''
};

/* ---------- Helfer ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => toISO(new Date());
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d); };
const num = v => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const fmt = (n, d = 1) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: d });
const fmtDay = s => parseISO(s).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const fmtLong = s => parseISO(s).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const e1rm = (w, r) => r <= 1 ? w : w * (1 + r / 30); // Epley-Formel
const diffText = d => Math.abs(d) < 0.05 ? '±0 kg' : `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))} kg`;
const RANGES = { '1M': 30, '3M': 91, '6M': 182, '1J': 365, 'Alle': null };
const rangeStart = r => RANGES[r] ? addDays(today(), -RANGES[r] + 1) : null;

function groupBy(arr, keyFn) {
  const m = new Map();
  for (const x of arr) { const k = keyFn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return m;
}

/* ---------- Daten-Abfragen ---------- */
const proteinOn = d => state.protein.filter(p => p.date === d);
const proteinTotal = d => proteinOn(d).reduce((a, p) => a + p.g, 0);
function proteinByDay() {
  const m = {};
  for (const p of state.protein) m[p.date] = (m[p.date] || 0) + p.g;
  return m;
}
function proteinStreak() {
  const m = proteinByDay(), g = state.settings.proteinGoal;
  let d = today(), n = 0;
  if ((m[d] || 0) < g) d = addDays(d, -1); // heute zählt erst, wenn erreicht
  while ((m[d] || 0) >= g) { n++; d = addDays(d, -1); }
  return n;
}
const weightOn = d => state.weights.find(w => w.date === d);
const sortedWeights = () => [...state.weights].sort((a, b) => a.date.localeCompare(b.date));
const setsOn = d => state.sets.filter(s => s.date === d).sort((a, b) => a.ts - b.ts);

function exercises() {
  const last = {};
  for (const s of state.sets) if (!last[s.exercise] || s.date > last[s.exercise]) last[s.exercise] = s.date;
  return Object.keys(last).sort((a, b) => last[b].localeCompare(last[a]) || a.localeCompare(b));
}
function sessionsFor(ex) {
  const g = groupBy(state.sets.filter(s => s.exercise === ex), s => s.date);
  return [...g.entries()].map(([date, sets]) => {
    sets.sort((a, b) => a.ts - b.ts);
    return {
      date, sets,
      maxW: Math.max(...sets.map(s => s.weight)),
      e1rm: Math.max(...sets.map(s => e1rm(s.weight, s.reps))),
      volume: sets.reduce((a, s) => a + s.weight * s.reps, 0)
    };
  }).sort((a, b) => a.date.localeCompare(b.date));
}
function lastSessionBefore(ex, date) {
  const ss = sessionsFor(ex).filter(s => s.date < date);
  return ss[ss.length - 1] || null;
}
function maxWeightBefore(ex, date) {
  let m = -Infinity;
  for (const s of state.sets) if (s.exercise === ex && s.date < date) m = Math.max(m, s.weight);
  return m;
}
function lastHint(ex, d) {
  if (!ex) return '';
  const l = lastSessionBefore(ex, d);
  if (!l) return exercises().includes(ex) ? '' : 'Neue Übung';
  return `Letztes Mal (${fmtDay(l.date)}): ${l.sets.map(s => `${fmt(s.weight, 2)}×${s.reps}`).join(', ')}`;
}

/* ---------- Mutationen ---------- */
function addProtein(date, g, note = '') {
  if (!(g > 0)) return;
  state.protein.push({ id: uid(), date, g, note, ts: Date.now() });
  save(); render();
}
function upsertWeight(date, kg) {
  if (!(kg > 0)) return alert('Bitte ein gültiges Gewicht eingeben.');
  state.weights = state.weights.filter(w => w.date !== date);
  state.weights.push({ date, kg });
  save(); render();
}

/* ---------- UI-Bausteine ---------- */
function ring(tot, goal) {
  const r = 34, c = 2 * Math.PI * r, p = Math.min(1, tot / goal);
  return `<svg class="ring" viewBox="0 0 80 80">
    <circle cx="40" cy="40" r="${r}" class="ring-bg"/>
    <circle cx="40" cy="40" r="${r}" class="ring-fg ${tot >= goal ? 'done' : ''}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 40 40)"/>
    <text x="40" y="46" text-anchor="middle">${Math.round(tot / goal * 100)}%</text></svg>`;
}
function dateNav(key, d) {
  return `<div class="date-nav">
    <button data-action="shiftDate" data-key="${key}" data-n="-1" aria-label="Vorheriger Tag">‹</button>
    <input type="date" value="${d}" max="${today()}" data-change="${key}">
    <button data-action="shiftDate" data-key="${key}" data-n="1" aria-label="Nächster Tag" ${d >= today() ? 'disabled' : ''}>›</button>
  </div>`;
}
function rangePicker(key) {
  return `<div class="seg small">${Object.keys(RANGES).map(r =>
    `<button data-action="range" data-key="${key}" data-r="${r}" class="${ui.range[key] === r ? 'active' : ''}">${r}</button>`).join('')}</div>`;
}

/* ---------- Ansichten ---------- */
function viewHeute() {
  const d = today(), g = state.settings.proteinGoal, tot = proteinTotal(d);
  const w = weightOn(d), sets = setsOn(d), exs = [...groupBy(sets, s => s.exercise).keys()];
  const streak = proteinStreak();
  const lastW = sortedWeights().filter(x => x.date < d).pop();
  return `
  <p class="muted date-line">${fmtLong(d)}</p>
  <section class="card">
    <div class="card-head"><h2>Protein</h2>${streak ? `<span class="badge">🔥 ${streak} ${streak === 1 ? 'Tag' : 'Tage'}</span>` : ''}</div>
    <div class="protein-row">${ring(tot, g)}
      <div><div class="big">${fmt(tot, 0)}<small> / ${fmt(g, 0)} g</small></div>
      <div class="${tot >= g ? 'ok' : 'muted'}">${tot >= g ? '✓ Ziel erreicht' : `Noch ${fmt(g - tot, 0)} g`}</div></div>
    </div>
    <div class="quick">${[10, 20, 30, 40].map(n => `<button class="chip" data-action="quickProtein" data-g="${n}">+${n} g</button>`).join('')}
      <button class="chip" data-action="go" data-tab="protein">Mehr…</button></div>
  </section>
  <section class="card">
    <div class="card-head"><h2>Körpergewicht</h2>${w ? `<button class="link" data-action="editWeightToday">Ändern</button>` : ''}</div>
    ${w ? `<div class="big">${fmt(w.kg)}<small> kg</small></div>${lastW ? `<div class="muted">${diffText(w.kg - lastW.kg)} seit ${fmtDay(lastW.date)}</div>` : ''}`
        : `<form data-form="weightToday" class="row"><input name="kg" inputmode="decimal" placeholder="${lastW ? fmt(lastW.kg) : 'z. B. 80,5'}" required><span class="unit">kg</span><button class="btn">Speichern</button></form>`}
  </section>
  <section class="card">
    <div class="card-head"><h2>Training heute</h2></div>
    ${sets.length ? `<div class="big">${sets.length}<small> ${sets.length === 1 ? 'Satz' : 'Sätze'} · ${exs.length} ${exs.length === 1 ? 'Übung' : 'Übungen'}</small></div><div class="muted">${exs.map(esc).join(', ')}</div>`
                  : `<p class="muted">Noch kein Training eingetragen.</p>`}
    <button class="btn wide" data-action="goTrainToday">${sets.length ? 'Weiter trainieren' : 'Training starten'}</button>
  </section>`;
}

function viewTraining() {
  const d = ui.trainDate ||= today();
  const sets = setsOn(d);
  const groups = groupBy(sets, s => s.exercise);
  const exList = exercises();
  const recentDates = [...new Set(state.sets.map(s => s.date))].sort().reverse().slice(0, 8);
  return `
  ${dateNav('trainDate', d)}
  <section class="card">
    <form data-form="addSet" class="stack">
      <label>Übung<input name="exercise" list="exList" value="${esc(ui.draftEx)}" placeholder="z. B. Bankdrücken" autocomplete="off" autocapitalize="words" required data-input="draftEx"></label>
      <datalist id="exList">${exList.map(e => `<option value="${esc(e)}">`).join('')}</datalist>
      <div class="hint" id="lastHint">${esc(lastHint(ui.draftEx, d))}</div>
      <div class="row2">
        <label>Gewicht (kg)<input name="weight" inputmode="decimal" value="${esc(ui.draftW)}" placeholder="0" required></label>
        <label>Wiederholungen<input name="reps" inputmode="numeric" value="${esc(ui.draftR)}" placeholder="0" required></label>
      </div>
      <button class="btn wide">+ Satz hinzufügen</button>
    </form>
    ${exList.length ? `<div class="quick">${exList.slice(0, 8).map(e => `<button class="chip" data-action="pickEx" data-ex="${esc(e)}">${esc(e)}</button>`).join('')}</div>` : ''}
  </section>
  ${groups.size ? [...groups].map(([ex, ss]) => exerciseCard(ex, ss, d)).join('') : `<p class="muted center">Für diesen Tag noch keine Sätze.</p>`}
  ${recentDates.length ? `<section class="card"><h2>Letzte Trainings</h2><ul class="list">${recentDates.map(rd =>
    `<li data-action="setTrainDate" data-date="${rd}"><span>${fmtDay(rd)}</span><span class="muted">${[...new Set(setsOn(rd).map(s => s.exercise))].map(esc).join(', ')}</span></li>`).join('')}</ul></section>` : ''}`;
}

function exerciseCard(ex, ss, d) {
  const before = maxWeightBefore(ex, d);
  const dayMax = Math.max(...ss.map(s => s.weight));
  const prId = Number.isFinite(before) && dayMax > before ? ss.find(s => s.weight === dayMax).id : null;
  const vol = ss.reduce((a, s) => a + s.weight * s.reps, 0);
  return `<section class="card">
    <div class="card-head"><h2>${esc(ex)}</h2><button class="link" data-action="pickEx" data-ex="${esc(ex)}">+ Satz</button></div>
    <ol class="sets">${ss.map((s, i) => `<li><span class="muted">${i + 1}.</span> <b>${fmt(s.weight, 2)} kg</b> × ${s.reps}
      ${s.id === prId ? '<span class="badge pr">PR</span>' : ''}
      <button class="del" data-action="delSet" data-id="${s.id}" aria-label="Satz löschen">×</button></li>`).join('')}</ol>
    <div class="muted small">Volumen: ${fmt(vol, 0)} kg</div>
  </section>`;
}

function proteinRangeDays() {
  const m = proteinByDay();
  let start = rangeStart(ui.range.protein);
  if (!start) start = Object.keys(m).sort()[0] || today();
  const days = [];
  for (let x = start; x <= today(); x = addDays(x, 1)) days.push(x);
  return { m, days };
}

function viewProtein() {
  const d = ui.protDate ||= today();
  const g = state.settings.proteinGoal, tot = proteinTotal(d);
  const items = proteinOn(d).sort((a, b) => a.ts - b.ts);
  const { m, days } = proteinRangeDays();
  const logged = days.filter(x => m[x] > 0);
  const hit = logged.filter(x => m[x] >= g).length;
  const avg = logged.length ? logged.reduce((a, x) => a + m[x], 0) / logged.length : 0;
  return `
  ${dateNav('protDate', d)}
  <section class="card">
    <div class="big">${fmt(tot, 0)}<small> / ${fmt(g, 0)} g</small></div>
    <div class="bar"><div style="width:${Math.min(100, tot / g * 100)}%" class="${tot >= g ? 'done' : ''}"></div></div>
    <div class="${tot >= g ? 'ok' : 'muted'}">${tot >= g ? '✓ Ziel erreicht' : `Noch ${fmt(g - tot, 0)} g bis zum Ziel`}</div>
    <div class="quick">${[5, 10, 20, 25, 30, 40, 50].map(n => `<button class="chip" data-action="addProtein" data-g="${n}">+${n}</button>`).join('')}</div>
    <form data-form="addProtein" class="row">
      <input name="g" inputmode="decimal" placeholder="Menge" required><span class="unit">g</span>
      <input name="note" placeholder="Notiz (optional)" class="grow">
      <button class="btn" aria-label="Hinzufügen">+</button>
    </form>
    ${items.length ? `<ul class="list">${items.map(p => `<li><span><b>${fmt(p.g)} g</b> ${p.note ? `<span class="muted">${esc(p.note)}</span>` : ''}</span>
      <button class="del" data-action="delProtein" data-id="${p.id}" aria-label="Eintrag löschen">×</button></li>`).join('')}</ul>` : ''}
  </section>
  <section class="card">
    <div class="card-head"><h2>Verlauf</h2>${rangePicker('protein')}</div>
    <div class="chart" data-chart="protein"></div>
    <div class="stats">
      <div><b>${fmt(avg, 0)} g</b><span>Ø pro Tag</span></div>
      <div><b>${hit}/${logged.length}</b><span>Ziel erreicht</span></div>
      <div><b>${proteinStreak()}</b><span>Tage in Folge</span></div>
    </div>
  </section>`;
}

function weightSeries() {
  const ws = sortedWeights();
  const st = rangeStart(ui.range.weight);
  const inR = st ? ws.filter(w => w.date >= st) : ws;
  const ma = inR.map(w => {
    const from = addDays(w.date, -6);
    const win = ws.filter(x => x.date >= from && x.date <= w.date);
    return { x: w.date, y: win.reduce((a, x) => a + x.kg, 0) / win.length };
  });
  return { ws, inR, ma };
}

function viewGewicht() {
  const { ws, inR } = weightSeries();
  const cur = ws[ws.length - 1];
  const goal = state.settings.weightGoal;
  const change = inR.length > 1 ? inR[inR.length - 1].kg - inR[0].kg : null;
  return `
  <section class="card">
    <form data-form="addWeight" class="stack">
      <div class="row2">
        <label>Datum<input type="date" name="date" value="${today()}" max="${today()}" required></label>
        <label>Gewicht (kg)<input name="kg" inputmode="decimal" placeholder="${cur ? fmt(cur.kg) : 'z. B. 80,5'}" required></label>
      </div>
      <button class="btn wide">Speichern</button>
    </form>
  </section>
  <section class="card">
    <div class="card-head"><h2>Verlauf</h2>${rangePicker('weight')}</div>
    <div class="chart" data-chart="weight"></div>
    <div class="legend"><span class="sw a"></span>Gewicht <span class="sw b"></span>Ø 7 Tage${goal ? ' <span class="sw g"></span>Ziel' : ''}</div>
    <div class="stats">
      <div><b>${cur ? fmt(cur.kg) + ' kg' : '–'}</b><span>Aktuell</span></div>
      <div><b>${change == null ? '–' : diffText(change)}</b><span>Veränderung</span></div>
      <div><b>${goal && cur ? diffText(goal - cur.kg) : '–'}</b><span>${goal ? `bis Ziel (${fmt(goal)} kg)` : 'Ziel in ⚙︎ setzen'}</span></div>
    </div>
  </section>
  ${ws.length ? `<section class="card"><h2>Einträge</h2><ul class="list">${ws.slice().reverse().slice(0, 30).map(w =>
    `<li><span>${fmtDay(w.date)}</span><span><b>${fmt(w.kg)} kg</b><button class="del" data-action="delWeight" data-date="${w.date}" aria-label="Eintrag löschen">×</button></span></li>`).join('')}</ul></section>` : ''}`;
}

function viewFortschritt() {
  const exs = exercises();
  if (!exs.length) return `<p class="muted center">Trag zuerst ein Training ein – dann siehst du hier deinen Fortschritt pro Übung.</p>
    <button class="btn wide" data-action="goTrainToday">Zum Training</button>`;
  if (!ui.exercise || !exs.includes(ui.exercise)) ui.exercise = exs[0];
  const ses = sessionsFor(ui.exercise);
  const bestW = ses.reduce((a, s) => s.maxW > a.maxW ? s : a, ses[0]);
  const best1 = ses.reduce((a, s) => s.e1rm > a.e1rm ? s : a, ses[0]);
  const metrics = [['maxW', 'Max. Gewicht'], ['e1rm', '1RM (geschätzt)'], ['volume', 'Volumen']];
  return `
  <section class="card">
    <label>Übung<select data-change="exercise">${exs.map(e => `<option ${e === ui.exercise ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></label>
    <div class="seg">${metrics.map(([k, l]) => `<button class="${ui.metric === k ? 'active' : ''}" data-action="metric" data-m="${k}">${l}</button>`).join('')}</div>
    <div class="card-head"><span class="muted small">${ui.metric === 'e1rm' ? 'Geschätztes Maximum für 1 Wdh.' : ui.metric === 'volume' ? 'Gewicht × Wdh. pro Einheit' : 'Schwerster Satz pro Einheit'}</span>${rangePicker('progress')}</div>
    <div class="chart" data-chart="progress"></div>
    <div class="stats">
      <div><b>${fmt(bestW.maxW, 2)} kg</b><span>Rekord (${fmtDay(bestW.date).slice(4).trim()})</span></div>
      <div><b>${fmt(best1.e1rm, 1)} kg</b><span>Bestes 1RM</span></div>
      <div><b>${ses.length}</b><span>Einheiten</span></div>
    </div>
  </section>
  <section class="card"><h2>Einheiten</h2><ul class="list">${ses.slice().reverse().slice(0, 20).map(s =>
    `<li data-action="setTrainDate" data-date="${s.date}"><span>${fmtDay(s.date)}</span><span class="muted">${s.sets.map(x => `${fmt(x.weight, 2)}×${x.reps}`).join(', ')}</span></li>`).join('')}</ul></section>`;
}

function viewSettings() {
  return `
  <section class="card">
    <form data-form="settings" class="stack">
      <label>Protein-Ziel pro Tag (g)<input name="proteinGoal" inputmode="numeric" value="${state.settings.proteinGoal}" required></label>
      <label>Zielgewicht (kg, optional)<input name="weightGoal" inputmode="decimal" value="${state.settings.weightGoal ?? ''}"></label>
      <button class="btn wide">Speichern</button>
    </form>
  </section>
  <section class="card">
    <h2>Daten</h2>
    <p class="muted small">Deine Daten liegen nur auf diesem iPhone. Exportiere ab und zu ein Backup (z. B. in die Dateien-App oder iCloud).</p>
    <button class="btn wide secondary" data-action="export">Backup exportieren</button>
    <label class="btn wide secondary">Backup importieren<input type="file" accept="application/json,.json" data-change="import" hidden></label>
    <button class="btn wide danger" data-action="reset">Alle Daten löschen</button>
  </section>
  <p class="muted center small">GymTrack v1 · ${state.sets.length} Sätze · ${state.protein.length} Protein-Einträge · ${state.weights.length} Gewichtseinträge</p>`;
}

const VIEWS = { heute: viewHeute, training: viewTraining, protein: viewProtein, gewicht: viewGewicht, fortschritt: viewFortschritt, settings: viewSettings };
const TITLES = { heute: 'Heute', training: 'Training', protein: 'Protein', gewicht: 'Körpergewicht', fortschritt: 'Fortschritt', settings: 'Einstellungen' };

/* ---------- Charts ---------- */
const CHARTS = {
  protein(el) {
    const { m, days } = proteinRangeDays();
    Charts.bar(el, { data: days.map(x => ({ x, y: m[x] || 0 })), goal: state.settings.proteinGoal, unit: 'g' });
  },
  weight(el) {
    const { inR, ma } = weightSeries();
    Charts.line(el, {
      series: [{ points: inR.map(w => ({ x: w.date, y: w.kg })), cls: 'a', dots: true }, { points: inR.length > 2 ? ma : [], cls: 'b' }],
      goal: state.settings.weightGoal, unit: 'kg'
    });
  },
  progress(el) {
    const st = rangeStart(ui.range.progress);
    const ses = sessionsFor(ui.exercise).filter(s => !st || s.date >= st);
    Charts.line(el, { series: [{ points: ses.map(s => ({ x: s.date, y: Math.round(s[ui.metric] * 10) / 10 })), cls: 'a', dots: true }], unit: 'kg' });
  }
};

/* ---------- Rendern ---------- */
const view = $('#view');
function render() {
  $('#title').textContent = TITLES[ui.tab];
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  view.innerHTML = VIEWS[ui.tab]();
  view.querySelectorAll('[data-chart]').forEach(el => CHARTS[el.dataset.chart](el));
}
function go(tab) { ui.tab = tab; render(); window.scrollTo(0, 0); }

/* ---------- Events ---------- */
const ACTIONS = {
  go: t => go(t.dataset.tab),
  goTrainToday: () => { ui.trainDate = today(); go('training'); },
  quickProtein: t => addProtein(today(), +t.dataset.g),
  addProtein: t => addProtein(ui.protDate, +t.dataset.g),
  delProtein: t => { state.protein = state.protein.filter(p => p.id !== t.dataset.id); save(); render(); },
  delSet: t => { if (!confirm('Satz löschen?')) return; state.sets = state.sets.filter(s => s.id !== t.dataset.id); save(); render(); },
  delWeight: t => { if (!confirm('Eintrag löschen?')) return; state.weights = state.weights.filter(w => w.date !== t.dataset.date); save(); render(); },
  editWeightToday: () => {
    const v = prompt('Gewicht heute (kg):', String(weightOn(today())?.kg ?? '').replace('.', ','));
    if (v != null) upsertWeight(today(), num(v));
  },
  pickEx: t => {
    const ex = t.dataset.ex;
    ui.draftEx = ex;
    const ref = setsOn(ui.trainDate).filter(s => s.exercise === ex).pop() || lastSessionBefore(ex, ui.trainDate)?.sets.at(-1);
    if (ref) { ui.draftW = String(ref.weight).replace('.', ','); ui.draftR = String(ref.reps); }
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },
  setTrainDate: t => { ui.trainDate = t.dataset.date; go('training'); },
  shiftDate: t => {
    const k = t.dataset.key, nd = addDays(ui[k], +t.dataset.n);
    if (nd > today()) return;
    ui[k] = nd; render();
  },
  range: t => { ui.range[t.dataset.key] = t.dataset.r; render(); },
  metric: t => { ui.metric = t.dataset.m; render(); },
  export: async () => {
    const name = `gymtrack-backup-${today()}.json`;
    const file = new File([JSON.stringify(state, null, 2)], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'GymTrack Backup' }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  reset: () => {
    if (!confirm('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden.')) return;
    state = structuredClone(DEFAULTS); save(); go('heute');
  }
};

const FORMS = {
  weightToday: fd => upsertWeight(today(), num(fd.get('kg'))),
  addWeight: fd => upsertWeight(fd.get('date') || today(), num(fd.get('kg'))),
  addProtein: fd => {
    const g = num(fd.get('g'));
    if (!(g > 0)) return alert('Bitte eine gültige Menge eingeben.');
    addProtein(ui.protDate, g, String(fd.get('note') || '').trim());
  },
  addSet: fd => {
    const exercise = String(fd.get('exercise') || '').trim().replace(/\s+/g, ' ');
    const weight = num(fd.get('weight')), reps = Math.round(num(fd.get('reps')));
    if (!exercise) return alert('Bitte eine Übung eingeben.');
    if (!(weight >= 0) || !(reps > 0)) return alert('Bitte Gewicht und Wiederholungen eingeben.');
    // vorhandene Schreibweise übernehmen (z. B. "bankdrücken" → "Bankdrücken")
    const known = exercises().find(e => e.toLowerCase() === exercise.toLowerCase()) || exercise;
    state.sets.push({ id: uid(), date: ui.trainDate, exercise: known, weight, reps, ts: Date.now() });
    ui.draftEx = known; ui.draftW = String(weight).replace('.', ','); ui.draftR = String(reps);
    save(); render();
  },
  settings: fd => {
    const pg = num(fd.get('proteinGoal')), wg = num(fd.get('weightGoal'));
    if (!(pg > 0)) return alert('Bitte ein gültiges Protein-Ziel eingeben.');
    state.settings.proteinGoal = Math.round(pg);
    state.settings.weightGoal = wg > 0 ? wg : null;
    save(); go('heute');
  }
};

const CHANGES = {
  trainDate: t => { if (t.value) { ui.trainDate = t.value > today() ? today() : t.value; render(); } },
  protDate: t => { if (t.value) { ui.protDate = t.value > today() ? today() : t.value; render(); } },
  exercise: t => { ui.exercise = t.value; render(); },
  import: async t => {
    const f = t.files?.[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.sets) || !Array.isArray(data.protein) || !Array.isArray(data.weights)) throw new Error('Format');
      if (!confirm('Backup importieren? Die aktuellen Daten werden ersetzt.')) return;
      state = { ...structuredClone(DEFAULTS), ...data, settings: { ...DEFAULTS.settings, ...(data.settings || {}) } };
      save(); go('heute');
    } catch (e) { alert('Diese Datei ist kein gültiges GymTrack-Backup.'); }
  }
};

view.addEventListener('click', e => {
  const t = e.target.closest('[data-action]');
  if (t && view.contains(t)) ACTIONS[t.dataset.action]?.(t, e);
});
view.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  FORMS[f.dataset.form](new FormData(f), f);
});
view.addEventListener('change', e => {
  const t = e.target.closest('[data-change]');
  if (t) CHANGES[t.dataset.change](t);
});
view.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.input === 'draftEx') { ui.draftEx = t.value.trim(); $('#lastHint').textContent = lastHint(ui.draftEx, ui.trainDate); }
  if (t.name === 'weight' && t.closest('[data-form=addSet]')) ui.draftW = t.value;
  if (t.name === 'reps' && t.closest('[data-form=addSet]')) ui.draftR = t.value;
});
document.querySelector('.tabbar').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]');
  if (b) go(b.dataset.tab);
});
$('#settingsBtn').addEventListener('click', () => go('settings'));

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => view.querySelectorAll('[data-chart]').forEach(el => CHARTS[el.dataset.chart](el)), 150);
});
// Neuer Tag, während die App offen war → neu rendern
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
navigator.storage?.persist?.();
