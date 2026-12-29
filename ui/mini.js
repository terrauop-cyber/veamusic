'use strict';
const $ = (s) => document.querySelector(s);
const post = (m) => window.ipc.postMessage(JSON.stringify(m));
const act = (action) => post({ op: 'do', action });
const sized = (url, n) => url.replace(/=w\d+-h\d+/, `=w${n}-h${n}`);
const time = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const PLAY = 'M8 6.200v11.600c0 .9 1 1.500 1.800 1l9.300-5.800c.7-.5.7-1.500 0-2L9.800 5.200C9 4.700 8 5.300 8 6.200z';
const PAUSE = 'M8 5.500h1.500a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM14.500 5.500H16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-1.500a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z';
let state = {}, stamp = 0, wheel = 0, dragging = false, hint = 0, guess = 0;

const face = (playing) => $('#shape').setAttribute('d', playing ? PAUSE : PLAY);
const fill = (v) => { $('#seek').style.setProperty('--p', v / 10 + '%'); };
const position = () => (state.t || 0) + (state.playing && !state.ad ? ((performance.now() - stamp) / 1000) * (state.rate || 1) : 0);
function tick() {
  if (dragging) return;
  const t = Math.min(position(), state.dur || 0), v = state.dur ? (t / state.dur) * 1000 : 0;
  $('#seek').value = v; fill(v);
  $('#t0').textContent = time(t); $('#t1').textContent = time(state.dur);
}
function subtitle() { if (!hint) $('#sub').textContent = state.sub || 'Выбери трек в VeaMusic'; }
// A long title slides to its end and back once, and again whenever the mouse comes over.
let shownTitle = '';
function slide() { const t = $('#title'); t.classList.remove('run'); void t.offsetWidth; t.classList.add('run'); }
function measure() {
  const t = $('#title'), over = t.firstElementChild.offsetWidth - t.clientWidth;
  t.classList.toggle('long', over > 0);
  if (over <= 0) return;
  t.style.setProperty('--shift', `-${over + 26}px`); t.style.setProperty('--time', `${4 + over / 28}s`);
  slide();
}
$('#card').addEventListener('mouseenter', slide);
function paintCover(url) {
  const art = $('#art'), glow = $('#glow');
  art.classList.remove('on');
  if (!url) { art.removeAttribute('src'); glow.removeAttribute('src'); return; }
  art.onload = () => art.classList.add('on');
  art.src = sized(url, 240);
  glow.src = sized(url, 60);
}
window.__vea = (m) => {
  if (m?.type === 'look') for (const [k, v] of Object.entries(m.vars || {})) document.documentElement.style.setProperty(k, v);
  if (m?.type !== 'state') return;
  if (m.art !== state.art) paintCover(m.art);
  if (hint && m.volume !== state.volume) $('#sub').textContent = `Громкость ${Math.round(m.volume)}%`;
  state = m; stamp = performance.now();
  const title = m.ad ? 'Реклама' : m.title || 'Ничего не играет';
  if (title !== shownTitle) { shownTitle = title; $('#title span').textContent = title; $('#title').title = title; measure(); }
  subtitle();
  if (performance.now() > guess) face(m.playing);
  $('#like').classList.toggle('on', m.liked); $('#like').disabled = !m.logged || !m.id;
  $('#seek').disabled = m.ad || !m.dur;
  tick();
};
setInterval(() => state.playing && tick(), 250);
document.querySelectorAll('[data-do]').forEach((b) => {
  b.onclick = () => {
    // Answer the press at once; the player confirms a moment later.
    if (b.dataset.do === 'play' && state.id) { face(!state.playing); guess = performance.now() + 500; setTimeout(() => face(state.playing), 700); }
    if (b.dataset.do === 'like') b.classList.toggle('on');
    act(b.dataset.do);
  };
});
$('#seek').oninput = (e) => { dragging = true; fill(+e.target.value); $('#t0').textContent = time((e.target.value / 1000) * state.dur); };
$('#seek').onchange = (e) => { dragging = false; state.t = (e.target.value / 1000) * (state.dur || 0); stamp = performance.now(); post({ op: 'seek', to: state.t }); };
$('#open').onclick = $('#cover').onclick = () => post({ op: 'show' });
$('#close').onclick = () => post({ op: 'close' });
addEventListener('mousedown', (e) => {
  if (e.button !== 0 || e.target.closest('button,input,#cover')) return;
  post({ op: e.detail === 2 ? 'show' : 'drag' });
});
addEventListener('wheel', (e) => {
  wheel -= e.deltaMode ? e.deltaY * 33 : e.deltaY;
  for (; Math.abs(wheel) >= 100; wheel -= Math.sign(wheel) * 100) act(wheel > 0 ? 'volup' : 'voldown');
  clearTimeout(hint); hint = setTimeout(() => { hint = 0; subtitle(); }, 1300);
  $('#sub').textContent = `Громкость ${Math.round(state.volume ?? 100)}%`;
});
addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('#play').click(); } });
addEventListener('contextmenu', (e) => e.preventDefault());
face(false);
post({ op: 'ready' });
