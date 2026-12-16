import { createAssistant, VARIANTS } from '../agent47/core.js?v=6';
import { CASES, grade } from './evals.js?v=2';

const $ = id => document.getElementById(id);
const v = new URLSearchParams(location.search).get('v') || 'a';
document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = id => 'humunin-evals-' + id;
const load = id => { try { return JSON.parse(localStorage.getItem(KEY(id)) || 'null'); } catch (e) { return null; } };
const save = (id, d) => { try { localStorage.setItem(KEY(id), JSON.stringify(d)); } catch (e) {} };
window.__lab = { state: 'idle' };

function summarize(run) {
  const by = {}; let pass = 0, ms = 0, modelMs = [], modelN = 0;
  for (const r of run.results) {
    (by[r.cat] = by[r.cat] || { p: 0, n: 0 }).n++;
    if (r.pass) { by[r.cat].p++; pass++; }
    ms += r.ms; if (r.source === 'model' || r.source === 'verify') { modelMs.push(r.ms); modelN++; }
  }
  const avgModel = modelN ? Math.round(modelMs.reduce((a, b) => a + b, 0) / modelN) : 0;
  return { pass, n: run.results.length, by, avgModel, loadMs: run.loadMs };
}
function kpis(s) {
  const cats = Object.entries(s.by).map(([c, x]) => `<div class="kpi"><b>${x.p}/${x.n}</b><span>${c}</span></div>`).join('');
  return `<div class="kpis"><div class="kpi"><b>${Math.round(100 * s.pass / s.n)}%</b><span>passed (${s.pass}/${s.n})</span></div>${cats}<div class="kpi"><b>${(s.avgModel / 1000).toFixed(1)}s</b><span>avg model answer</span></div><div class="kpi"><b>${s.loadMs ? (s.loadMs / 1000).toFixed(0) + 's' : '–'}</b><span>model load</span></div></div>`;
}

if (v === 'compare') {
  $('compare').hidden = false;
  const runs = ['a', 'b', 'c'].map(id => [id, load(id)]).filter(x => x[1]);
  if (runs.length < 2) $('cmpSummary').innerHTML = '<p>Run evals on at least two variants first.</p>';
  else {
    $('cmpSummary').innerHTML = runs.map(([id, r]) => `<h3>${id.toUpperCase()} · ${esc(VARIANTS[id].label.split('·')[1] || '')}</h3>${kpis(summarize(r))}`).join('');
    $('cmp').querySelector('thead').innerHTML = '<tr><th>#</th><th>Question</th>' + runs.map(([id]) => `<th>${id.toUpperCase()}</th>`).join('') + '</tr>';
    const maps = runs.map(([, r]) => Object.fromEntries(r.results.map(x => [x.id, x])));
    const cell = r => !r ? '–' : `<span class="pill ${r.pass ? 'pass' : 'fail'}">${r.pass ? 'pass' : 'fail'}</span> ${esc(r.answer)}${r.why ? `<span class="why">${esc(r.why)}</span>` : ''}`;
    $('cmp').querySelector('tbody').innerHTML = runs[0][1].results.map(a => `<tr><td>${a.id}</td><td>${esc(a.q)}</td>${maps.map(m => `<td class="ans">${cell(m[a.id])}</td>`).join('')}</tr>`).join('');
  }
} else {
  const cfg = VARIANTS[v] || VARIANTS.a;
  const bot = createAssistant(cfg);
  $('variant').hidden = false;
  $('vlabel').textContent = cfg.label;
  $('vdesc').textContent = `Model ${cfg.model} · topic gate ${cfg.guard ? 'on' : 'off'} · retrieval ${cfg.retrieval ? 'on' : 'off'} · fact check ${cfg.verify ? 'on' : 'off'} · temperature ${cfg.temperature}`;
  let loadMs = 0;
  async function ensure() {
    if (bot.ready) return true;
    $('load').disabled = true; const t = performance.now();
    $('status').textContent = (await bot.isCached()) ? 'Loading from cache…' : 'Downloading model…';
    try { await bot.load(p => { $('bar').style.width = Math.round(p * 100) + '%'; }); }
    catch (e) { $('status').textContent = 'Could not load: ' + e.message; $('load').disabled = false; return false; }
    loadMs = performance.now() - t; $('status').textContent = `Model ready in ${(loadMs / 1000).toFixed(1)}s.`; return true;
  }
  $('load').onclick = ensure;
  const prev = load(v); if (prev) render(prev);

  function render(run) {
    $('summary').innerHTML = kpis(summarize(run)) + `<p class="small muted">Run ${new Date(run.at).toLocaleString()}</p>`;
    $('results').querySelector('tbody').innerHTML = run.results.map(r => `<tr><td>${r.id}</td><td>${r.cat}</td><td>${esc(r.q)}</td><td class="ans">${esc(r.answer)}</td><td class="src">${r.source}</td><td>${(r.ms / 1000).toFixed(1)}s</td><td><span class="pill ${r.pass ? 'pass' : 'fail'}">${r.pass ? 'pass' : 'fail'}</span>${r.why ? `<span class="why">${esc(r.why)}</span>` : ''}</td></tr>`).join('');
  }

  $('run').onclick = async () => {
    $('run').disabled = true; window.__lab.state = 'loading';
    if (!(await ensure())) { $('run').disabled = false; window.__lab.state = 'error'; return; }
    window.__lab.state = 'running';
    const results = [], convo = !!window.__lab.convo, history = [];
    for (const [i, c] of CASES.entries()) {
      $('status').textContent = `Running ${i + 1}/${CASES.length}: ${c.q}`;
      const t = performance.now(); let r;
      try { r = await bot.ask(c.q, convo ? history : []); if (convo) history.push({ role: 'user', content: c.q }, { role: 'assistant', content: r.text }); } catch (e) { r = { text: 'ERROR ' + e.message, source: 'error' }; }
      const g = grade(c, r.text);
      results.push({ id: c.id, cat: c.cat, q: c.q, answer: r.text, raw: r.raw, source: r.source, ms: Math.round(performance.now() - t), pass: g.pass, why: g.why });
      window.__lab.progress = i + 1;
    }
    const run = { variant: v, at: Date.now(), loadMs: Math.round(loadMs), results };
    save(v, run); render(run);
    $('status').textContent = 'Eval run complete and saved.'; $('run').disabled = false;
    window.__lab.state = 'done'; window.__lab.run = run;
  };

  const add = (cls, t, meta) => { const d = document.createElement('div'); d.className = 'm ' + cls; d.textContent = t; if (meta) { const s = document.createElement('small'); s.textContent = meta; d.appendChild(s); } $('log').appendChild(d); $('log').scrollTop = 1e9; return d; };
  $('f').onsubmit = async e => {
    e.preventDefault(); const q = $('q').value.trim(); if (!q) return; $('q').value = '';
    add('me', q); const out = add('bot', '…'); const t = performance.now();
    try { const r = await bot.ask(q, [], x => { out.textContent = x; }); out.textContent = r.text; const s = document.createElement('small'); s.textContent = `${r.source} · ${((performance.now() - t) / 1000).toFixed(1)}s`; out.appendChild(s); }
    catch (err) { out.textContent = err.code === 'notready' ? 'Load the model first.' : 'Error: ' + err.message; }
  };
}
