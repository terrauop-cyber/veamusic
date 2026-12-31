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
function subtitle() { if (!hint) $('#sub').textContent = state.sub || tx('Выбери трек в VeaMusic'); }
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
const paintVolume = (v) => { $('#vol').value = v; $('#vol').style.setProperty('--p', v + '%'); };
function paintQueue({ items = [], at }) {
  const rows = items.map((item, n) => {
    const row = document.createElement('button'), art = document.createElement('img');
    row.className = n === at ? 'row cur' : 'row';
    art.alt = ''; art.loading = 'lazy'; if (item.art) art.src = sized(item.art, 80);
    const text = (cls, value) => Object.assign(document.createElement('span'), { className: cls, textContent: value || '' });
    row.append(art, text('t', item.title), text('s', item.sub), text('d', item.dur));
    row.onclick = () => post({ op: 'jump', index: n });
    return row;
  });
  $('#queue').replaceChildren(...(rows.length ? rows : [Object.assign(document.createElement('p'), { textContent: tx('Очередь пуста') })]));
  showCurrent();
}
function showCurrent() {
  const box = $('#queue'), cur = box.querySelector('.cur');
  if (cur) box.scrollTop += cur.getBoundingClientRect().top - box.getBoundingClientRect().top;
}
// Which of the three sizes the window has now: s, m or l.
const nextSize = () => (innerHeight < 60 ? 'm' : innerHeight > 300 ? 's' : 'l');
window.__vea = (m) => {
  if (m?.type === 'look') for (const [k, v] of Object.entries(m.vars || {})) document.documentElement.style.setProperty(k, v);
  if (m?.type === 'queue') paintQueue(m);
  if (m?.type !== 'state') return;
  if (m.art !== state.art) paintCover(m.art);
  if (hint && m.volume !== state.volume) $('#sub').textContent = tx('Громкость {0}%', Math.round(m.volume));
  state = m; stamp = performance.now();
  $('#download').disabled = m.ad || !m.id || !!m.local || !!m.spotify;
  if (document.activeElement !== $('#vol')) paintVolume(m.volume ?? 100);
  const title = m.ad ? tx('Реклама') : m.title || tx('Ничего не играет');
  if (title !== shownTitle) { shownTitle = title; $('#title span').textContent = title; $('#title').title = title; measure(); }
  subtitle();
  if (performance.now() > guess) face(m.playing);
  $('#like').classList.toggle('on', m.liked); $('#like').disabled = !m.logged || !m.id || !!m.local;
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
$('#open').onclick = () => post({ op: 'show' });
$('#cover').onclick = (e) => { if (!onEdge(e)) post({ op: 'show' }); };
// The cover is most of a small player, so it can be pulled too.
let press = null;
// Any press elsewhere or a release forgets it: a later pull of a slider must not move the window.
addEventListener('mousedown', (e) => { press = e.button === 0 && !onEdge(e) && e.target.closest('#cover') ? [e.screenX, e.screenY] : null; });
addEventListener('mouseup', () => { press = null; });
addEventListener('mousemove', (e) => {
  if (!press || !(e.buttons & 1) || Math.hypot(e.screenX - press[0], e.screenY - press[1]) < 5) return;
  press = null; post({ op: 'drag' });
});
$('#close').onclick = () => post({ op: 'close' });
$('#size').onclick = () => post({ op: 'size', size: nextSize() });
$('#download').onclick = () => post({ op: 'download' });
$('#vol').oninput = (e) => { paintVolume(+e.target.value); post({ op: 'volume', to: +e.target.value }); };
$('#vol').onchange = (e) => e.target.blur();
addEventListener('resize', () => { measure(); showCurrent(); });
// Holding an edge or a corner and pulling steps through the three sizes.
const EDGE = 12, PULL = 50, SIZES = ['s', 'm', 'l'];
let grab = null;
const edgeAt = (e) => (e.target.closest('button,input,#queue') ? null : {
  x: e.clientX < EDGE ? -1 : e.clientX > innerWidth - EDGE ? 1 : 0,
  y: e.clientY < EDGE ? -1 : e.clientY > innerHeight - EDGE ? 1 : 0,
});
const onEdge = (e) => { const at = edgeAt(e); return at && (at.x || at.y) ? at : null; };
const arrows = ({ x, y }) => (x && y ? (x === y ? 'nwse-resize' : 'nesw-resize') : x ? 'ew-resize' : 'ns-resize');
addEventListener('pointerdown', (e) => {
  const at = e.button === 0 && onEdge(e);
  if (!at) return;
  const size = innerHeight < 60 ? 0 : innerHeight > 300 ? 2 : 1;
  grab = { ...at, size, sx: e.screenX, sy: e.screenY };
  // Keeps the events coming while the pointer is outside the window.
  document.documentElement.setPointerCapture(e.pointerId);
});
addEventListener('pointermove', (e) => {
  if (!grab) { const at = onEdge(e); document.documentElement.style.cursor = at ? arrows(at) : ''; return; }
  const out = grab.x * (e.screenX - grab.sx) + grab.y * (e.screenY - grab.sy);
  const size = grab.size + (out > PULL ? 1 : out < -PULL ? -1 : 0);
  if (size === grab.size || !SIZES[size]) return;
  Object.assign(grab, { size, sx: e.screenX, sy: e.screenY });
  post({ op: 'size', size: SIZES[size] });
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { grab = null; });
addEventListener('mousedown', (e) => {
  if (e.button !== 0 || onEdge(e) || e.target.closest('button,input,#cover,#queue')) return;
  post({ op: e.detail === 2 ? 'show' : 'drag' });
});
addEventListener('wheel', (e) => {
  if (e.target.closest('#queue')) return;
  wheel -= e.deltaMode ? e.deltaY * 33 : e.deltaY;
  for (; Math.abs(wheel) >= 100; wheel -= Math.sign(wheel) * 100) act(wheel > 0 ? 'volup' : 'voldown');
  clearTimeout(hint); hint = setTimeout(() => { hint = 0; subtitle(); }, 1300);
  $('#sub').textContent = tx('Громкость {0}%', Math.round(state.volume ?? 100));
});
addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('#play').click(); } });
addEventListener('contextmenu', (e) => { e.preventDefault(); post({ op: 'menu' }); });
face(false);
post({ op: 'ready' });
