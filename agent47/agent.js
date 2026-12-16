// Humunin: the live chat widget. Answers come from the shared core (core.js); the /lab pages
// A/B-test variants of the same core. Change LIVE to promote a variant.
import { createAssistant, VARIANTS, EMAIL } from './core.js?v=5';
const LIVE = VARIANTS.b;
const assistant = createAssistant(LIVE);

// ---- UI ----
const html = `
<button class="a47-launch" id="a47Launch" type="button" aria-expanded="false" aria-controls="a47Panel">
  <span class="a47-badge"><span class="a47-num">H</span><svg class="a47-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></span>
  <span class="a47-lbl">Ask Humunin</span><span class="a47-dot" aria-hidden="true"></span>
</button>
<div class="a47-panel" id="a47Panel" role="dialog" aria-label="Humunin, Pawan's profile assistant" hidden>
  <div class="a47-head">
    <span class="a47-badge" aria-hidden="true">H</span>
    <div class="a47-t"><span class="a47-eb">Profile assistant</span><h2>Humunin</h2></div>
    <button class="a47-close" id="a47Close" type="button" aria-label="Close chat"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
  </div>
  <div class="a47-log" id="a47Log" aria-live="polite"><div class="a47-m a47-bot">Humunin here. My one assignment: Pawan Sastry's profile. Ask me about his work, results or how to reach him.</div></div>
  <div class="a47-chips" id="a47Chips">
    <button type="button">What does Pawan do now?</button>
    <button type="button">What AI products has he built?</button>
    <button type="button">Biggest results?</button>
    <button type="button">How can I contact him?</button>
  </div>
  <div class="a47-load" id="a47Load" hidden><div class="a47-bar"><i id="a47Bar"></i></div><div class="a47-status" id="a47Status"></div></div>
  <form class="a47-form" id="a47Form"><input id="a47Q" placeholder="Ask about Pawan…" autocomplete="off" aria-label="Your question" maxlength="300"><button class="a47-send" aria-label="Send"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>
  <p class="a47-note">Runs privately on your device. AI answers can be wrong.</p>
</div>`;
document.body.insertAdjacentHTML('beforeend', html);
const $ = id => document.getElementById(id);
const log = $('a47Log');
function add(cls, text) { const d = document.createElement('div'); d.className = 'a47-m ' + cls; d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
function status(t) { $('a47Load').hidden = !t; $('a47Status').textContent = t || ''; }

// ---- Model ----
let loading = null, history = [], pending = [], busy = false;

function warmUp(opts = {}) {
  if (assistant.ready || loading) return loading;
  loading = (async () => {
    if (!navigator.gpu) throw new Error('nogpu');
    if (!opts.quiet && navigator.connection && navigator.connection.saveData) throw new Error('savedata');
    const cached = await assistant.isCached();
    if (opts.onlyIfCached && !cached) { loading = null; return; }
    if (!opts.quiet) status(cached ? 'Starting up…' : 'Getting ready (one-time download)…');
    await assistant.load(p => { $('a47Bar').style.width = Math.round(p * 100) + '%'; });
    status('');
    $('a47Launch').classList.add('ready');
    if (pending.length && !busy) { const n = pending.shift(); await run(n.text, n.el); }
  })().catch(e => {
    loading = null; status('');
    const msg = `I can't run the full assistant on this device, but I can still answer the common questions. For anything else, email ${EMAIL}.`;
    pending.forEach(p => { p.el.textContent = msg; }); pending = [];
    if (e.message !== 'nogpu' && e.message !== 'savedata') console.warn('Humunin:', e);
  });
  return loading;
}

async function run(q, out) {
  busy = true;
  try {
    const r = await assistant.ask(q, history, t => { out.textContent = t; log.scrollTop = log.scrollHeight; });
    out.textContent = r.text;
    history.push({ role: 'user', content: q }, { role: 'assistant', content: r.text });
  } catch (e) {
    if (e.code === 'notready') { busy = false; out.textContent = 'One moment, gearing up…'; pending.push({ text: q, el: out }); warmUp(); return; }
    out.textContent = `Something went wrong on my end. Email ${EMAIL} instead.`;
  }
  busy = false;
  log.scrollTop = log.scrollHeight;
  if (assistant.ready && pending.length) { const n = pending.shift(); await run(n.text, n.el); }
}

async function ask(q) {
  q = q.trim(); if (!q) return;
  $('a47Chips').hidden = true;
  add('a47-me', q);
  const out = add('a47-bot', '…');
  if (busy) { pending.push({ text: q, el: out }); return; }
  await run(q, out);
}

// ---- Wiring ----
function setOpen(o) {
  $('a47Panel').hidden = !o;
  $('a47Launch').setAttribute('aria-expanded', o);
  $('a47Launch').classList.toggle('open', o);
  if (o) { warmUp(); setTimeout(() => $('a47Q').focus(), 50); }
}
$('a47Launch').addEventListener('click', () => setOpen($('a47Panel').hidden));
$('a47Launch').addEventListener('pointerenter', () => warmUp(), { once: true });
$('a47Close').addEventListener('click', () => { setOpen(false); $('a47Launch').focus(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('a47Panel').hidden) { setOpen(false); $('a47Launch').focus(); } });
$('a47Form').addEventListener('submit', e => { e.preventDefault(); const v = $('a47Q').value; $('a47Q').value = ''; ask(v); });
$('a47Chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) ask(b.textContent); });

// Returning visitors: if the model is already cached, start it quietly once the page is idle.
(window.requestIdleCallback || (f => setTimeout(f, 2500)))(() => warmUp({ onlyIfCached: true, quiet: true }));
