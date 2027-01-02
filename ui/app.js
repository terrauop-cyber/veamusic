'use strict';
const $ = (s) => document.querySelector(s);
const post = (m) => window.ipc.postMessage(JSON.stringify(m));

/* ---------- small helpers ---------- */
// Everything from YouTube goes in as text nodes; only our own icons use innerHTML.
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
const ICONS = {
  pencil: '<path d="M4.500 19.500l1-4L16 5a2.100 2.100 0 0 1 3 3L8.500 18.500zM14 7l3 3"/>',
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  library: '<path d="M5 5v14M9.5 5v14M14 5.5l4.5 13"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.500 10C19.500 15.400 12 20 12 20z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.500V12l3 2"/>',
  palette: '<path d="M12 3.500a8.500 8.500 0 1 0 0 17c1.500 0 2-1 1.500-2.200-.6-1.500.4-2.800 2-2.800h2A3 3 0 0 0 20.500 12c0-4.700-3.800-8.500-8.500-8.500z"/><circle class="f" cx="8" cy="11" r=".8"/><circle class="f" cx="11.500" cy="7.500" r=".8"/><circle class="f" cx="15.500" cy="9.500" r=".8"/>',
  user: '<circle cx="12" cy="8.500" r="3.800"/><path d="M4.500 20c.8-4 4-5.500 7.500-5.500s6.700 1.500 7.500 5.500"/>',
  globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4 4"/>',
  expand: '<path d="M14 4.500h5.500V10M19.500 4.500L13.500 10.500M10 19.500H4.500V14M4.500 19.500l6-6"/>',
  back: '<path d="M14.500 5.500L8 12l6.500 6.500"/>',
  copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2.500"/><path d="M15.500 5.500a1.500 1.500 0 0 0-1.500-1H6.500a2 2 0 0 0-2 2V14a1.500 1.500 0 0 0 1 1.500"/>',
  translate: '<path d="M4 6.500h9M8.500 4.500v2M11 6.500c-1 4-3.500 6.500-7 8M6 9.500c1 2.200 2.800 3.800 5 4.800M12.500 20l4-9 4 9M13.900 17h5.200"/>',
  latin: '<path d="M3 18L7.500 6 12 18M4.600 14h5.800M20.500 11v7"/><circle cx="17.500" cy="14.500" r="3"/>',
  mic: '<rect x="9" y="3.500" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  play: '<path class="f" d="M8 5.500v13l10.500-6.500z"/>',
  pause: '<path class="f" d="M7.500 6h2.500v12H7.500zM14 6h2.500v12H14z"/>',
  next: '<path class="f" d="M6 6v12l9-6z"/><path d="M18 6v12"/>',
  prev: '<path class="f" d="M18 6v12l-9-6z"/><path d="M6 6v12"/>',
  shuffle: '<path d="M4 7h3.500L16 17h4M4 17h3.500L10 14M13.500 9.900L16 7h4M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500"/>',
  repeat: '<path d="M5 11V9.500A2.500 2.500 0 0 1 7.500 7H19M16.500 4.500L19 7l-2.500 2.500M19 13v1.500a2.500 2.500 0 0 1-2.500 2.500H5M7.500 14.500L5 17l2.500 2.500"/>',
  repeat1: '<path d="M5 11V9.500A2.500 2.500 0 0 1 7.500 7H19M16.500 4.500L19 7l-2.500 2.500M19 13v1.500a2.500 2.500 0 0 1-2.500 2.500H5M7.500 14.500L5 17l2.500 2.500M11 11l1.200-.8V14"/>',
  volume: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  plus: '<circle cx="12" cy="12" r="8.500"/><path d="M12 8.200v7.600M8.200 12h7.600"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  add: '<path d="M4 7h11M4 12h7M4 17h7M17 12v7M13.500 15.500h7"/>',
  after: '<path d="M4 6h16M4 11h7M4 16h7"/><path class="f" d="M14.500 11v7l5.500-3.500z"/>',
  keys: '<rect x="3.500" y="6.500" width="17" height="11" rx="2.500"/><path d="M7 10h.01M10.300 10h.01M13.700 10h.01M17 10h.01M8.500 14h7"/>',
  sliders: '<path d="M6 4v7M6 15v5M12 4v3M12 11v9M18 4v9M18 17v3M4 13h4M10 9h4M16 15h4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.500v2.700M12 17.800v2.700M3.500 12h2.700M17.800 12h2.700M6 6l1.900 1.900M16.100 16.100L18 18M18 6l-1.900 1.900M7.900 16.100L6 18"/>',
  discord: '<path d="M7.500 6.500C10.300 5.300 13.700 5.300 16.500 6.500c2 3 3 6.500 2.800 10.200-1.400 1-2.700 1.600-4 1.900l-1-1.900c-1.500.4-3.100.4-4.600 0l-1 1.900c-1.300-.3-2.600-.9-4-1.900C4.500 13 5.500 9.500 7.500 6.500z"/><circle class="f" cx="9.300" cy="12.500" r="1.200"/><circle class="f" cx="14.700" cy="12.500" r="1.200"/>',
  spotify: '<circle cx="12" cy="12" r="8.500"/><path d="M7.500 9.700c3-.9 6.400-.6 9 .8M8.200 12.500c2.500-.7 5.200-.4 7.300.8M8.900 15.100c1.900-.5 3.900-.3 5.500.6"/>',
  osu: '<circle cx="12" cy="12" r="8.500"/><circle class="f" cx="12" cy="12" r="3.500"/>',
  download: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>',
  picture: '<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><circle cx="9" cy="10" r="1.600"/><path d="M5 17l5-4.500 3.500 3 3-2.500 3.500 3"/>',
  mini: '<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><rect class="f" x="11.500" y="12" width="6.500" height="4.500" rx="1"/>',
  min: '<path d="M5 12h14"/>', max: '<rect x="5.500" y="5.500" width="13" height="13" rx="2"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const icon = (n) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
  return t.content.firstChild;
};
const setIcon = (el, n) => { if (el.dataset.i !== n) { el.dataset.i = n; el.replaceChildren(icon(n)); } };
const sized = (url, n) => (url || '').replace(/=w\d+-h\d+/, `=w${n}-h${n}`);
const img = (url, n) => (url?.startsWith('osu:') ? osuThumb(url.slice(4)) : url ? h('img', { src: sized(url, n), alt: '', loading: 'lazy', draggable: 'false' }) : null);
const time = (s) => { s = Math.max(0, Math.floor(s || 0)); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };
let toastTimer;
function toast(t) { const e = $('#toast'); e.textContent = tx(t); e.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), 2400); }

/* ---------- talking to the player ---------- */
let ready = false, logged = false, seq = 0;
const waiting = new Map(), backlog = [];
const forward = (msg) => post({ op: 'player', msg });
// While a song of osu! plays, the same buttons drive our own player.
const forPlayer = (msg) => { if (source()?.takes(msg.cmd)) { source().run(msg.cmd, msg); if (msg.cmd !== 'volume' || !ready) return; } forward(msg); };
function send(cmd, args = {}) { ready || source()?.takes(cmd) ? forPlayer({ cmd, ...args }) : toast(tx('YouTube Music ещё загружается')); }
// Requests that only read may be sent again; repeating a write could add a track twice.
const SLOW = ['entries', 'tracks', 'arrange'];
const READS = ['browse', 'more', 'search', 'videos', 'suggest', 'lyrics', 'playlists', 'description'];
function ask(cmd, args = {}) {
  return new Promise((ok, fail) => {
    const req = ++seq;
    const post = () => forward({ cmd, req, ...args });
    const again = READS.includes(cmd) ? () => waiting.has(req) && post() : null;
    const go = () => {
      waiting.set(req, { ok, fail, again });
      post();
      // Around startup the page can lose a request without a word.
      if (again) for (const s of [4000, 10000]) setTimeout(again, s);
      setTimeout(() => { if (waiting.delete(req)) fail(new Error(tx('YouTube Music не ответил'))); }, SLOW.includes(cmd) ? 120000 : 20000);
    };
    ready ? go() : backlog.push(go);
  });
}

/* ---------- theme ---------- */
const PRESETS = {
  midnight: [tx('Полночь'), '#7C9CFF', '#0E1220'], sakura: [tx('Сакура'), '#FF9EBB', '#1D1218'],
  forest: [tx('Лес'), '#7FCFA0', '#0F1814'], amber: [tx('Янтарь'), '#F2B45C', '#1A140C'],
  graphite: [tx('Графит'), '#D5D8DE', '#151617'], paper: [tx('Бумага'), '#3D5BD9', '#F1F2F5'],
};
const saved = (() => { try { return JSON.parse(localStorage.prefs || '{}'); } catch { return {}; } })();
const prefs = { theme: 'vealo', wall: true, fx: true, eggs: true, openLyrics: true, closeToTray: true, minToTray: false, miniEnabled: true, miniInTray: true, miniOnTop: true, gpu: false, volume: null, ...saved };
const save = () => { localStorage.prefs = JSON.stringify(prefs); };
let about = {}, vealo = null, coverColor = null, engine = null, engineColor = null, engineStill = '';

const rgb = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
const hexOf = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const lum = (c) => c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
// Vealo accents can be darker than the background allows: move them until they read.
function readable(accent, bg, light) {
  let c = accent;
  for (let i = 0; i < 20 && contrast(c, bg) < 5.5; i++) c = mix(c, light ? [0, 0, 0] : [255, 255, 255], 0.09);
  return c;
}
// The wallpaper is only ever seen blurred, so blur a small copy once: that takes 0.3 MB
// instead of 9 and leaves nothing to recompute when something moves above it.
async function shrink(url) {
  try {
    const b = await createImageBitmap(await (await fetch(url)).blob(), { resizeWidth: 320, resizeQuality: 'medium' });
    const c = Object.assign(document.createElement('canvas'), { width: b.width, height: b.height });
    const x = c.getContext('2d');
    x.filter = 'blur(9px) saturate(1.25)';
    x.drawImage(b, -14, -14, b.width + 28, b.height + 28); b.close();
    return c.toDataURL('image/jpeg', 0.85);
  } catch { return url; }
}
function sendLook() {
  const css = document.documentElement.style;
  post({ op: 'look', vars: Object.fromEntries(['--bg', '--fg', '--dim', '--accent', '--on', '--hover', '--line'].map((k) => [k, css.getPropertyValue(k)])) });
}
function applyTheme() {
  let [, accent, bg] = PRESETS[prefs.theme] || PRESETS.midnight;
  let style = 'glass';
  if (prefs.theme === 'vealo' && vealo) ({ accent, bg, style } = vealo);
  if (prefs.theme === 'engine') { accent = engine?.scheme || engineColor || '#A8C0EB'; bg = hexOf(mix(rgb(accent), [14, 15, 19], 0.86)); }
  if (prefs.theme === 'cover') { accent = coverColor || '#A8C0EB'; bg = hexOf(mix(rgb(accent), [14, 15, 19], 0.86)); }
  const b = rgb(bg), light = lum(b) > 0.35, a = readable(rgb(accent), b, light), ink = light ? '0,0,0' : '255,255,255';
  const root = document.documentElement, set = (k, v) => root.style.setProperty(k, v);
  const pic = prefs.theme === 'engine' && engineStill ? engineStill : vealo?.wall ? '/wall?v=' + vealo.wall : '';
  const wall = prefs.wall && !!pic;
  const fg = light ? [24, 26, 33] : [240, 242, 248];
  set('--bg', bg); set('--accent', hexOf(a)); set('--on', contrast(a, [18, 19, 24]) > contrast(a, [255, 255, 255]) ? '#121318' : '#ffffff');
  set('--fg', hexOf(fg)); set('--dim', hexOf(mix(fg, b, 0.3)));
  set('--panel', light ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.055)');
  set('--hover', `rgba(${ink},${light ? 0.07 : 0.09})`); set('--line', `rgba(${ink},${light ? 0.12 : 0.1})`);
  set('--tint', wall ? (light ? 0.8 : 0.7) : 1);
  set('--glow', style === 'neon' ? `0 0 24px ${hexOf(a)}80` : 'none');
  root.style.colorScheme = light ? 'light' : 'dark';
  root.dataset.style = style;
  sendLook();
  snow.restart();
  const w = $('#wall');
  if (wall && w.dataset.v !== pic) { w.dataset.v = pic; w.onload = () => w.classList.toggle('on', prefs.wall); shrink(pic).then((small) => { if (w.dataset.v === pic) w.src = small; }); }
  else w.classList.toggle('on', wall && w.complete);
  effects.sync();
}
// Average of a picture's more colourful pixels.
function vivid(i) {
  const c = Object.assign(document.createElement('canvas'), { width: 24, height: 24 }), x = c.getContext('2d');
  x.drawImage(i, 0, 0, 24, 24);
  const d = x.getImageData(0, 0, 24, 24).data, sum = [0, 0, 0];
  let n = 0.001;
  for (let p = 0; p < d.length; p += 4) {
    const m = Math.max(d[p], d[p + 1], d[p + 2]), k = ((m - Math.min(d[p], d[p + 1], d[p + 2])) / 255) ** 2 * (m / 255) + 0.0005;
    n += k; for (let j = 0; j < 3; j++) sum[j] += d[p + j] * k;
  }
  return hexOf(sum.map((v) => Math.min(255, v / n)));
}
function readCover(url) {
  const i = new Image();
  i.crossOrigin = 'anonymous';
  i.onload = () => {
    try { coverColor = vivid(i); } catch { return; /* cover without CORS: keep the previous colour */ }
    if (prefs.theme === 'cover') applyTheme();
  };
  i.src = sized(url, 60);
}
// Previews are often animated GIFs; one still frame is enough behind the blur and costs nothing.
function readEngine(w) {
  engine = w; engineColor = null; engineStill = '';
  const done = () => { applyTheme(); if (route?.themes) show(); };
  if (!w) return done();
  const i = new Image();
  i.onload = () => {
    if (engine !== w) return;
    const c = Object.assign(document.createElement('canvas'), { width: 480, height: Math.max(1, Math.round((480 * i.height) / i.width)) });
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    engineStill = c.toDataURL('image/jpeg', 0.85); engineColor = vivid(i); done();
  };
  i.onerror = done;
  i.src = '/engine?v=' + w.version + encodeURIComponent(w.title);
}

/* ---------- Vealo's desktop effect, echoed quietly ---------- */
const effects = (() => {
  const cv = $('#fx'), x = cv.getContext('2d');
  let bits = [], raf = 0, last = 0, focus = true, kind = '';
  const fit = () => { cv.width = innerWidth; cv.height = innerHeight; };
  const spawn = () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, z: 0.35 + Math.random() * 0.65, a: Math.random() * 6.28 });
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 32) return;
    const dt = Math.min(0.06, (now - last) / 1000) * vealo.effect_speed; last = now;
    x.clearRect(0, 0, cv.width, cv.height);
    x.fillStyle = x.strokeStyle = vealo.effect_color;
    for (const b of bits) {
      b.a += dt;
      const up = kind === 'sparks', v = { snow: 45, rain: 620, leaves: 60, sparks: -50 }[kind];
      b.y += v * b.z * dt; b.x += (kind === 'rain' ? 0 : Math.sin(b.a) * 14) * dt;
      if (up ? b.y < -10 : b.y > cv.height + 10) Object.assign(b, spawn(), { y: up ? cv.height + 8 : -8 });
      x.globalAlpha = 0.38 * b.z;
      x.beginPath();
      if (kind === 'rain') { x.moveTo(b.x, b.y); x.lineTo(b.x, b.y + 14 * b.z); x.stroke(); }
      else if (kind === 'leaves') { x.ellipse(b.x, b.y, 6 * b.z, 3 * b.z, b.a, 0, 7); x.fill(); }
      else { x.arc(b.x, b.y, (up ? 1.4 : 2.4) * b.z, 0, 7); x.fill(); }
    }
  }
  function sync() {
    kind = vealo?.effect === 'storm' ? 'rain' : vealo?.effect;
    // Without the graphics card a full-window animation would keep a processor core busy.
    const on = prefs.fx && about.gpu && prefs.theme === 'vealo' && focus && ['snow', 'rain', 'leaves', 'sparks'].includes(kind) && !matchMedia('(prefers-reduced-motion:reduce)').matches;
    if (on && !raf) { fit(); if (!bits.length) bits = Array.from({ length: 70 }, spawn); last = performance.now(); raf = requestAnimationFrame(frame); }
    if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
    if (!on && (!prefs.fx || prefs.theme !== 'vealo' || !kind)) x.clearRect(0, 0, cv.width, cv.height);
  }
  addEventListener('resize', fit);
  return { sync, focus(v) { focus = v; sync(); } };
})();

/* ---------- pages ---------- */
const NAV = [
  ['home', tx('Главная'), { home: true }],
  ['library', tx('Плейлисты'), { browse: 'FEmusic_liked_playlists', auth: true }], ['heart', tx('Понравилось'), { browse: 'VLLM', auth: true }],
  ['clock', tx('История'), { browse: 'FEmusic_history', auth: true }], ['osu', 'osu!', { osu: true }], ['spotify', 'Spotify', { spotify: true }], null, ['sliders', tx('Эквалайзер'), { eq: true }], ['keys', tx('Клавиши'), { keys: true }], ['palette', tx('Темы'), { themes: true }], ['gear', tx('Настройки'), { settings: true }],
];
const FILTERS = [[tx('Всё'), ''], [tx('Треки'), 'EgWKAQIIAWoSEAUQCRAKEAMQBBAOEBUQEBAR'], [tx('Альбомы'), 'EgWKAQIYAWoSEAUQCRAKEAMQBBAOEBUQEBAR'], [tx('Исполнители'), 'EgWKAQIgAWoSEAUQCRAKEAMQBBAOEBUQEBAR'], [tx('Видео'), 'EgWKAQIQAWoSEAUQCRAKEAMQBBAOEBUQEBAR']];
const trail = [];
let route = null, visit = 0, state = {}, queue = { at: -1, items: [] };

function go(r, back) {
  closePicker();
  if (route && !back) { route.y = $('#view').scrollTop; trail.push(route); }
  route = r; $('#back').disabled = !trail.length; $('#suggest').hidden = true;
  drawRail(); show();
}
function drawRail() {
  $('#rail').replaceChildren(
    ...NAV.filter((n) => (!n?.[2].osu || prefs.osu) && (!n?.[2].spotify || prefs.spotify)).flatMap((n) => n ? h('button', { class: JSON.stringify(route) !== '' && ((n[2].browse && n[2].browse === route?.browse) || (n[2].themes && route?.themes) || (n[2].home && route?.home) || (n[2].keys && route?.keys) || (n[2].settings && route?.settings) || (n[2].eq && route?.eq) || (n[2].osu && route?.osu) || (n[2].spotify && route?.spotify)) ? 'on' : '', title: n[1], onclick: () => go({ ...n[2] }) }, icon(n[0]), h('span', {}, n[1])) : [h('button', { title: tx('Новый плейлист'), onclick: (e) => openPicker(e.currentTarget, null) }, icon('plus'), h('span', {}, tx('Новый плейлист'))), h('div', { class: 'grow' })]),
    h('button', { title: logged ? tx('Сайт YT Music') : tx('Войти'), onclick: () => (logged ? site(true) : login()) }, icon(logged ? 'globe' : 'user'), h('span', {}, logged ? tx('Сайт YT Music') : tx('Войти'))),
  );
}
const empty = (title, body, label, act) => h('div', { class: 'empty' }, h('b', {}, title), typeof body === 'string' ? tx(body) : body, label && h('div', {}, h('button', { class: 'pill main', onclick: act }, label)));

async function show() {
  const view = $('#view'), me = ++visit, r = route;
  view.scrollTop = 0;
  placeSpotify();
  if (r.spotify && r.site) return view.replaceChildren(empty('Spotify', tx('Открываю Spotify…')));
  if (r.spotify) {
    view.replaceChildren(h('div', { class: 'grid' }, ...Array.from({ length: 10 }, () => h('div', { class: 'load' }))));
    return spotifyPage(me, r);
  }
  if (r.osu) return view.replaceChildren(...osuPage(r));
  if (r.eq) return view.replaceChildren(...(spot.on ? [h('p', { class: 's', style: 'white-space:normal' }, tx('Сейчас играет Spotify: его звук защищён, эквалайзер на него не действует'))] : []), ...eqPage());
  if (r.settings) return view.replaceChildren(...settingsPage());
  if (r.keys) return view.replaceChildren(...keysPage());
  if (r.themes) return view.replaceChildren(...themesPage());
  if (r.home && !ready) return view.replaceChildren(h('div', { class: 'grid' }, ...Array.from({ length: 10 }, () => h('div', { class: 'load' }))));
  if ((r.auth || r.home) && ready && !logged) return view.replaceChildren(empty(tx('Здесь будет твоя музыка'), tx('Войди в аккаунт Google, чтобы увидеть плейлисты, лайки и историю.'), tx('Войти'), login));
  view.replaceChildren(h('div', { class: 'grid' }, ...Array.from({ length: 10 }, () => h('div', { class: 'load' }))));
  if (r.home) return home(me);
  if (r.search != null && isVideoSearch(r)) return videoSearch(me, r);
  try {
    const data = r.search != null ? await ask('search', { query: r.search, params: r.params }) : await ask('browse', { id: r.browse, params: r.params });
    if (me !== visit) return;
    if (r.browse === 'FEmusic_liked_playlists') {
      const s = data.sections.find((x) => x.items.some((i) => i.page));
      if (s) s.items = withFresh(s.items); else if (fresh().length) data.sections.push({ title: '', items: withFresh([]) });
    }
    const list = h('div', {});
    const mine = data.editable && r.browse?.startsWith('VL');
    if (mine) list.playlist = { id: r.browse.slice(2), data };
    view.replaceChildren(...[r.search != null && filters(r), data.header && hero(data), mine && playlistEditor(list), list].filter(Boolean));
    list.append(...data.sections.map((s) => section(s, data)));
    if (!data.sections.length && r.made) list.append(empty(tx('Плейлист пока пустой'), tx('Найди трек и нажми плюс в его строке, чтобы добавить сюда.')));
    else if (!data.sections.length) list.append(empty(tx('Пусто'), data.message || tx('YouTube Music ничего не вернул для этой страницы.'), !logged && data.message ? tx('Войти') : null, login));
    if (data.more) pager(view, list, data, r);
    if (r.search != null && !r.params) { osuMatches(r, list); addMixes(me, r, list); }
    if (r.y) view.scrollTop = r.y;
  } catch (e) {
    if (me === visit) view.replaceChildren(empty(tx('Не получилось загрузить'), e.message, tx('Повторить'), show));
  }
}
// Only the listener's own music: nothing here is picked by YouTube.
async function home(me) {
  const view = $('#view');
  const parts = [[tx('Недавно слушал'), 'FEmusic_history', 24], [tx('Понравилось'), 'VLLM', 24], [tx('Мои плейлисты'), 'FEmusic_liked_playlists', 30]];
  const got = await Promise.allSettled(parts.map(([, id]) => ask('browse', { id })));
  if (me !== visit) return;
  const seen = new Set();
  const shelves = got.flatMap((g, n) => {
    if (g.status !== 'fulfilled') return [];
    const [title, id, max] = parts[n];
    const all = g.value.sections.flatMap((s) => s.items);
    const items = (id === 'FEmusic_liked_playlists' ? withFresh(all) : all).filter((i) => {
      if (id === 'FEmusic_liked_playlists') return i.page;
      const key = n + (i.play?.videoId || '');
      return i.play?.videoId && !seen.has(key) && seen.add(key);
    }).slice(0, max);
    return items.length ? [section({ title, items, shelf: true, page: { id } }, {})] : [];
  });
  if (shelves.length) return view.replaceChildren(h('div', {}, shelves));
  const failed = got.every((g) => g.status === 'rejected');
  view.replaceChildren(failed ? empty(tx('Не получилось загрузить'), got[0].reason.message, tx('Повторить'), show)
    : empty(tx('Пока пусто'), tx('Послушай что-нибудь через поиск, и треки появятся здесь.')));
}
function pager(view, list, data, r) {
  const mark = h('div', { style: 'height:1px' });
  let more = data.more, busy = false;
  view.append(mark);
  const eye = new IntersectionObserver(async ([e]) => {
    if (!e.isIntersecting || busy || data.sorted) return;
    busy = true; eye.unobserve(mark);
    try {
      const d = isVideoSearch(r) ? await moreVideos(r, more) : await ask('more', { token: more, search: r.search != null });
      if (data.sorted) return; // the list has been rebuilt in another order meanwhile
      const tail = [...list.querySelectorAll('.list')].at(-1);
      for (const s of d.sections) {
        if (!s.title && tail && s.items[0].row) tail.append(...s.items.map((i, n) => row(i, { ctx: data.header, n: data.numbered && tail.children.length + n + 1 })));
        else list.append(section(s, data));
      }
      // A page of video results can be filtered away whole and still have a next one.
      more = d.sections.length || isVideoSearch(r) ? d.more : null;
      data.more = more;
    } catch { more = null; }
    busy = false;
    if (more && mark.isConnected) eye.observe(mark);
  }, { root: view, rootMargin: '500px' });
  eye.observe(mark);
}
// The chips of YouTube Music, then our own two: long mixes and the filters, which search YouTube.
function filters(r) {
  const to = (more) => { route = { search: r.search, ...more }; show(); };
  const used = Object.values(r.f || {}).some(Boolean);
  const chips = h('div', { class: 'chips' },
    FILTERS.map(([n, p]) => h('button', { class: !isVideoSearch(r) && (r.params || '') === p ? 'on' : '', onclick: () => to({ params: p }) }, n)),
    h('button', { class: r.long ? 'on' : '', onclick: () => to({ long: true }) }, tx('Подборки')),
    h('button', { class: used || r.panel ? 'on' : '', 'aria-expanded': String(!!r.panel), onclick: () => { r.panel = !r.panel; const at = $('#view .filters'); at.replaceWith(filterPanel(r)); } }, tx('Фильтры')));
  return h('div', {}, chips, filterPanel(r));
}
function filterPanel(r) {
  const f = r.f || {};
  const pick = (name, list) => h('select', { class: 'pick', name }, list.map(([v, n]) => h('option', { value: v, selected: (f[name] || '') === v }, n)));
  const year = (name) => h('input', { class: 'pick year', name, type: 'number', min: 2005, max: new Date().getFullYear(), placeholder: '—', value: f[name] });
  const field = (label, ...kids) => h('label', {}, h('small', {}, label), ...kids);
  const apply = (next) => { route = { search: r.search, long: r.long, f: next, panel: true }; show(); };
  return h('form', { class: 'filters', hidden: !r.panel, onsubmit: (e) => { e.preventDefault(); apply(Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, v.trim()]))); } },
    field(tx('Автор'), h('input', { class: 'pick', name: 'author', value: f.author, autocomplete: 'off', spellcheck: 'false' })),
    field(tx('Жанр'), pick('genre', [['', tx('Любой')], ...GENRES])),
    field(tx('Длительность'), pick('len', [['', tx('Любая')], ['short', tx('До 5 минут')], ['mid', tx('5–20 минут')], ['long', tx('20–60 минут')], ['hour', tx('Больше часа')]])),
    field(tx('Год загрузки: с'), year('from')), field(tx('по'), year('to')),
    h('button', { class: 'pill main', type: 'submit' }, tx('Найти')),
    h('button', { class: 'pill', type: 'button', onclick: () => apply({}) }, tx('Сбросить')),
    h('p', {}, tx('Фильтры ищут по YouTube. Год — это когда ролик загрузили, а не когда вышла песня.')));
}

/* ---------- searching YouTube itself ---------- */
const GENRES = [['phonk', tx('Фонк')], ['rock', tx('Рок')], ['pop', tx('Поп')], ['hip hop', tx('Хип-хоп')], ['rap', tx('Рэп')], ['electronic', tx('Электроника')],
  ['house', tx('Хаус')], ['techno', 'Techno'], ['dubstep', tx('Дабстеп')], ['drum and bass', 'Drum & Bass'], ['metal', tx('Метал')], ['jazz', tx('Джаз')], ['classical music', tx('Классика')], ['lofi', 'Lo-fi']];
// Seconds, from and below.
const LENGTHS = { short: [0, 301], mid: [301, 1201], long: [1201, 3601], hour: [3601, Infinity], mixes: [1201, Infinity] };
const OVER_20_MIN = 'EgIYAg==';
const MIX_WORDS = /подборк|сборник|(?<!ре)микс|плейлист|нарезк|\bmix\b|compilation|playlist/i;
const isVideoSearch = (r) => r.search != null && (r.long || Object.values(r.f || {}).some(Boolean));
const seconds = (clock) => String(clock).split(':').reduce((a, v) => a * 60 + +v, 0);
function videoRequest(r) {
  const f = r.f || {}, length = f.len || (r.long ? 'mixes' : '');
  const words = [f.author, r.search.replace(/\.{2,}|…/g, ' ').trim(), f.genre];
  // "Подборки" asks for a mix even when the words typed do not say so.
  if (r.long && !MIX_WORDS.test(r.search)) words.push('mix');
  if (+f.from) words.push(`after:${f.from - 1}-12-31`);
  if (+f.to) words.push(`before:${+f.to + 1}-01-01`);
  return { query: words.filter(Boolean).join(' '), params: LENGTHS[length]?.[0] >= 1200 ? OVER_20_MIN : undefined, hl: I18N.lang };
}
// YouTube's own length filter knows only a few ranges, and none for authors: check here.
function sifted(r, items) {
  const f = r.f || {}, [low, high] = LENGTHS[f.len || (r.long ? 'mixes' : '')] || [0, Infinity], who = (f.author || '').toLowerCase();
  return items.filter((i) => { const s = seconds(i.dur); return s >= low && s < high && (!who || `${i.by} ${i.title}`.toLowerCase().includes(who)); });
}
// Pages of YouTube's results repeat each other here and there.
const unseen = (seen, items) => items.filter((i) => !seen.has(i.play.videoId) && seen.add(i.play.videoId));
async function moreVideos(r, token) {
  const d = await ask('videos', { token, hl: I18N.lang }), items = unseen(r.seen, sifted(r, d.items));
  return { sections: items.length ? [{ title: '', items }] : [], more: d.more };
}
async function videoSearch(me, r) {
  const view = $('#view');
  try {
    r.seen = new Set();
    let d = await ask('videos', videoRequest(r)), items = unseen(r.seen, sifted(r, d.items));
    // Narrow filters can leave a first page nearly empty.
    for (let n = 0; n < 4 && items.length < 10 && d.more && me === visit; n++) {
      d = await ask('videos', { token: d.more, hl: I18N.lang });
      items = items.concat(unseen(r.seen, sifted(r, d.items)));
    }
    if (me !== visit) return;
    const list = h('div', {});
    view.replaceChildren(filters(r), list);
    if (items.length) list.append(section({ title: '', items }, {}));
    else list.append(empty(tx('Пусто'), tx('Ничего не подошло под фильтры.')));
    if (d.more && items.length) pager(view, list, { more: d.more }, r);
    if (r.y) view.scrollTop = r.y;
  } catch (e) {
    if (me === visit) view.replaceChildren(filters(r), empty(tx('Не получилось загрузить'), e.message, tx('Повторить'), show));
  }
}
// A few long mixes among the ordinary results: first when the words ask for a mix, else
// after the best match. It arrives later and never holds the results up.
async function addMixes(me, r, list) {
  const mixes = { search: r.search, long: true };
  let items;
  try { items = sifted(mixes, (await ask('videos', videoRequest(mixes))).items).slice(0, 4); } catch { return; }
  if (me !== visit || !items.length) return;
  const box = section({ title: '', items }, {});
  box.prepend(h('h2', {}, tx('Длинные подборки'), h('button', { onclick: () => go(mixes) }, tx('Показать всё'))));
  const results = list.querySelector('.list');
  if (MIX_WORDS.test(r.search) || !results) return list.prepend(box);
  // YouTube Music's results are one long list: cut it after the best match and three more.
  const rest = [...results.children].slice(4);
  results.parentNode.after(box);
  if (rest.length) box.after(h('section', {}, h('div', { class: 'list' }, rest)));
}

function hero(d) {
  const x = d.header;
  return h('div', { class: 'hero' }, x.art && h('div', { class: 'art' }, img(x.art, 400)),
    h('div', {}, h('h1', {}, x.title), h('div', { class: 's' }, x.sub), x.desc && h('div', { class: 's desc' }, x.desc),
      (x.play || x.run) && h('button', { class: 'pill main', onclick: () => (x.run ? x.run() : play(x.play)) }, icon('play'), tx('Слушать')),
      discordOn() && (x.link || sharedList(x.play?.playlistId)) && h('button', { class: 'pill', title: tx('Закрытый плейлист бот не откроет'), onclick: () => toDiscord('play ' + (x.link || 'https://www.youtube.com/playlist?list=' + x.play.playlistId)) }, icon('discord'), tx('В Discord'))));
}
function section(s, d) {
  const box = h('section', {});
  if (s.title) box.append(h('h2', {}, s.title, s.page && h('button', { onclick: () => go({ browse: s.page.id, params: s.page.params }) }, tx('Показать всё'))));
  const rows = s.items.every((i) => i.row || i.top);
  if (!rows) box.append(h('div', { class: s.shelf ? 'shelf' + (s.items.every((i) => i.wide) ? ' wide' : '') : 'grid' }, s.items.map(card)));
  else {
    const numbered = !s.shelf && s.items.length > 1 && s.items.every((i) => !i.art);
    if (numbered) d.numbered = true;
    box.append(h('div', { class: s.shelf ? 'shelf rows' : 'list' }, s.items.map((i, n) => row(i, { ctx: d.header, n: numbered && n + 1 }))));
  }
  return box;
}
function play(p) { if (ready) { local.stop(); spot.stop(); } send('play', p); }
function open(i) {
  if (i.run) return i.run();
  if (i.page && !(i.play?.videoId && i.row)) go({ browse: i.page.id, params: i.page.params });
  else if (i.play) play(i.play);
}
const press = (fn) => (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fn(); } };
function card(i) {
  const act = () => open(i);
  return h('div', { class: `card${i.wide ? ' w' : ''}${i.page?.type === 'artist' ? ' round' : ''}`, tabindex: 0, role: 'button', 'aria-label': i.title, onclick: act, onkeydown: press(act) },
    h('div', { class: 'art' }, img(i.art, 320), i.play && h('button', { class: 'go', 'aria-label': tx('Слушать ') + i.title, onclick: (e) => { e.stopPropagation(); play(i.play); } }, icon('play'))),
    h('div', { class: 't', title: i.title }, i.title), h('div', { class: 's' }, i.sub));
}
const linked = (i) => i.links?.some((l) => l.page)
  ? i.links.map((l) => l.page ? h('button', { class: 'link', onclick: (e) => { e.stopPropagation(); go({ browse: l.page.id, params: l.page.params }); } }, l.text) : l.text) : [i.sub];
function row(i, { ctx, n } = {}) {
  const act = () => open(i), id = i.play?.videoId;
  const add = (next) => async (e) => { e.stopPropagation(); if (local.on) return toast(tx('Сейчас играет osu!, у неё своя очередь')); if (spot.on) return toast(tx('Сейчас играет Spotify, у него своя очередь')); try { await ask('enqueue', { videoId: id, next }); toast(next ? tx('Сыграет следующим') : tx('Добавлено в очередь')); } catch (x) { toast(x.message); } };
  const what = !spot.on && (i.song ? { song: i.song } : i.row && !i.run && id ? { id } : null);
  return h('div', { class: `row${i.top ? ' top' : ''}${id && id === state.id ? ' cur' : ''}`, 'data-v': id, 'data-set': i.set, tabindex: 0, role: 'button', 'aria-label': i.title, onclick: act, onkeydown: press(act), draggable: what ? 'true' : null, ondragstart: what ? (e) => startDrag({ ...what, set: i.set, el: e.currentTarget }, e) : null },
    h('div', { class: 'art' }, n ? String(n) : img(i.art || ctx?.art, i.top ? 200 : 96)),
    h('div', { style: 'min-width:0' }, h('div', { class: 't', title: i.title }, i.title), h('div', { class: 's' }, linked(i))),
    h('div', { class: 'acts' }, i.song ? osuActs(i) : i.run ? spotActs(i) : id && [h('button', { class: 'icon', title: tx('В плейлист'), 'aria-label': tx('В плейлист'), onclick: (e) => { e.stopPropagation(); openPicker(e.currentTarget, { id, title: i.title }); } }, icon('plus')), h('button', { class: 'icon', title: tx('Сыграть следующим'), 'aria-label': tx('Сыграть следующим'), onclick: add(true) }, icon('after')), h('button', { class: 'icon', title: tx('В очередь'), 'aria-label': tx('В очередь'), onclick: add(false) }, icon('add')), discordOn() && discordButton(tx('В Discord'), () => trackToDiscord(id))]),
    h('div', { class: 'd' }, i.dur || ''));
}

// In the settings and next to the themes' own effects: people look for it in either place.
const snowOption = () => h('label', { class: 'opt' }, h('span', {}, tx('Новогодний снег'), h('small', {}, tx('Лёгкий снег поверх окна. Замирает, когда окно не на переднем плане'))), h('input', { type: 'checkbox', checked: snow.wanted(), onchange: (e) => { prefs.snow = e.target.checked; save(); snow.sync(); } }));

function themesPage() {
  const tile = (id, name, note, accent, bg, wall) => h('button', { class: 'theme' + (prefs.theme === id ? ' on' : ''), 'aria-pressed': String(prefs.theme === id), onclick: () => { prefs.theme = id; save(); applyTheme(); show(); } },
    h('div', { class: 'p', style: `background-color:${bg};${wall ? `background-image:url(${wall})` : ''}` }, h('i', { style: `background:${accent}` }), h('b', { style: `background:${accent}` })),
    h('div', {}, h('div', { class: 't' }, name), h('div', { class: 's' }, note)));
  const opt = (k, name, note) => h('label', { class: 'opt' }, h('span', {}, name, h('small', {}, note)), h('input', { type: 'checkbox', checked: prefs[k], onchange: (e) => { prefs[k] = e.target.checked; save(); applyTheme(); } }));
  const css = getComputedStyle(document.documentElement);
  return [h('h1', {}, tx('Темы')),
    h('div', { class: 'themes' },
      tile('vealo', tx('Как в Vealo'), vealo ? tx('Меняется вместе с рабочим столом') : tx('Vealo не найден'), vealo ? hexOf(readable(rgb(vealo.accent), rgb(vealo.bg), false)) : '#A8C0EB', vealo?.bg || '#17181D', vealo?.wall && '/wall?v=' + vealo.wall),
      tile('engine', 'Wallpaper Engine', engine ? engine.title : tx('Обои не найдены'), engine?.scheme || engineColor || '#A8C0EB', '#15161B', engineStill),
      tile('cover', tx('По обложке'), tx('Цвет играющего трека'), coverColor || css.getPropertyValue('--accent'), '#15161B'),
      ...Object.entries(PRESETS).map(([id, [n, a, b]]) => tile(id, n, tx('Своя палитра'), a, b))),
    h('h2', {}, tx('Фон')), snowOption(), opt('wall', tx('Обои рабочего стола'), tx('Размытые обои под панелями, в любой теме')), opt('fx', tx('Эффект из Vealo'), tx('Снег, дождь, листья или искры в теме «Как в Vealo». Нужна «Плавная графика» в настройках')),
    h('h2', {}, tx('Поиск')), opt('eggs', tx('Пасхалки'), tx('Иногда при поиске выскакивает надпись'))];
}

/* ---------- sound ---------- */
const BANDS = [31, 63, 87, 125, 175, 250, 350, 500, 700, 1000, 1400, 2000, 2800, 4000, 5600, 8000, 11200, 16000];
const hertz = (f) => (f >= 1000 ? +(f / 1000).toFixed(1) + 'k' : String(f));
const RANGE = 15, FLAT = BANDS.map(() => 0);
// gains: dB per band; pre: preamp, dB; auto: lower the input as the curve rises; bass, air: shelves, dB;
// width: 0 mono, 1 as recorded, 2 wide; balance: -1 to 1; reverb: 0 to 1; pitch: keep the tone at other speeds.
const SOUND = { on: false, gains: FLAT, pre: 0, auto: true, bass: 0, air: 0, width: 1, balance: 0, reverb: 0, level: false, karaoke: false, speed: 1, pitch: true };

// Presets are written for ten octaves and spread over the eighteen bands.
const TEN = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const spread = (ten) => BANDS.map((f) => {
  const k = TEN.findIndex((t) => t >= f), i = Math.max(1, k < 0 ? 9 : k), at = Math.max(0, Math.min(1, Math.log(f / TEN[i - 1]) / Math.log(TEN[i] / TEN[i - 1])));
  return Math.round((ten[i - 1] + (ten[i] - ten[i - 1]) * at) * 2) / 2;
});
const CURVES = {
  'Ровно': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 'Бас': [6, 5, 4, 2, 0, 0, 0, 0, 0, 0], 'Мощный бас': [11, 10, 6, 2, -1, -1, 0, 0, 1, 1], 'Сабвуфер': [12, 9, 2, -2, -3, -2, -1, 0, 0, 0],
  'Фонк': [9, 8, 4, 0, -2, 0, 2, 3, 3, 2], 'Электроника': [6, 5, 1, 0, -2, 1, 1, 2, 4, 5], 'Хаус': [5, 6, 3, 0, -1, 0, 1, 3, 4, 3], 'Дабстеп': [9, 7, 2, -2, -3, 0, 3, 4, 5, 4],
  'Хип-хоп': [7, 6, 3, 1, -1, 0, 1, 1, 3, 3], 'Рок': [5, 4, 2, 0, -1, 0, 2, 3, 4, 4], 'Метал': [4, 5, 2, -1, -3, -1, 2, 4, 5, 3], 'Поп': [-1, 1, 2, 3, 3, 2, 1, 1, 2, 2],
  'Вокал': [-3, -2, -1, 1, 3, 4, 4, 3, 1, 0], 'Джаз': [3, 2, 1, 2, -1, -1, 0, 1, 3, 3], 'Классика': [3, 2, 1, 0, 0, 0, -1, 0, 2, 3], 'Акустика': [3, 3, 2, 1, 1, 1, 2, 2, 2, 1],
  'Наушники': [4, 5, 3, 0, -1, 0, 1, -1, 3, 4], 'Ноутбук': [-6, 0, 5, 4, 1, 0, 1, 2, 3, 3],
};
const MOODS = {
  'Slowed + Reverb': { gains: spread([5, 4, 2, 0, 0, 0, -1, -2, -3, -4]), speed: 0.85, pitch: false, reverb: 0.4 },
  'Nightcore': { gains: spread([3, 3, 1, 0, 0, 1, 2, 2, 2, 1]), speed: 1.22, pitch: false },
  'Клуб': { gains: spread([8, 8, 4, 0, -2, -1, 0, 2, 3, 2]), bass: 3, width: 1.25, reverb: 0.14 },
  'Концерт': { gains: spread([3, 3, 1, 0, 0, 1, 2, 2, 1, 0]), width: 1.4, reverb: 0.3 },
  'Ночь': { gains: spread([-8, -6, -3, 0, 1, 2, 2, 0, -2, -4]), level: true },
};

const oldEq = saved.eq?.gains?.length === 10 ? { on: !!saved.eq.on, gains: spread(saved.eq.gains) } : {};
prefs.sound = { ...SOUND, ...oldEq, ...prefs.sound }; delete prefs.eq;
prefs.mySounds ||= saved.eqOwn?.length === 10 ? { [tx('Мой')]: { ...SOUND, on: true, gains: spread(saved.eqOwn) } } : {}; delete prefs.eqOwn;
prefs.trackSounds ||= {};
const ownTrack = () => state.id && Object.hasOwn(prefs.trackSounds, state.id);
const soundNow = () => (ownTrack() ? { ...SOUND, ...prefs.trackSounds[state.id] } : prefs.sound);

// The same filter formulas Web Audio uses, so what is drawn is what is really heard.
const RATE = 48000, WIDTHS = BANDS.map((_, i) => [1.2, 1.6][i] || 2.1);
const peak = (f, q, db) => {
  const A = 10 ** (db / 40), w = (2 * Math.PI * f) / RATE, c = Math.cos(w), a = Math.sin(w) / (2 * q);
  return [1 + a * A, -2 * c, 1 - a * A, 1 + a / A, -2 * c, 1 - a / A];
};
const shelf = (low, f, db) => {
  const A = 10 ** (db / 40), w = (2 * Math.PI * f) / RATE, c = Math.cos(w), k = low ? 1 : -1, r = Math.sqrt(2 * A) * Math.sin(w);
  return [A * (A + 1 - k * (A - 1) * c + r), k * 2 * A * (A - 1 - k * (A + 1) * c), A * (A + 1 - k * (A - 1) * c - r), A + 1 + k * (A - 1) * c + r, k * -2 * (A - 1 + k * (A + 1) * c), A + 1 + k * (A - 1) * c - r];
};
const loudness = ([b0, b1, b2, a0, a1, a2], f) => {
  const w = (2 * Math.PI * f) / RATE, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  return 10 * Math.log10(((b0 + b1 * c1 + b2 * c2) ** 2 + (b1 * s1 + b2 * s2) ** 2) / ((a0 + a1 * c1 + a2 * c2) ** 2 + (a1 * s1 + a2 * s2) ** 2));
};
// Neighbouring bands add up, so filters set to the sliders' values would overshoot them. Work
// out filter gains whose sum meets every slider: a linear estimate, corrected a few times.
const spill = BANDS.map((f) => BANDS.map((b, k) => loudness(peak(b, WIDTHS[k], 6), f) / 6));
function solve(goal) {
  const m = spill.map((r, i) => [...r, goal[i]]), n = m.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const k = m[r][i] / m[i][i]; for (let c = i; c <= n; c++) m[r][c] -= k * m[i][c]; }
  }
  return m.map((r, i) => r[n] / r[i]);
}
function filtersFor(gains) {
  if (!gains.some(Boolean)) return [...gains];
  let set = solve(gains);
  for (let round = 0; round < 4; round++) {
    const parts = set.map((db, i) => peak(BANDS[i], WIDTHS[i], db));
    const fix = solve(gains.map((want, i) => want - parts.reduce((sum, p) => sum + loudness(p, BANDS[i]), 0)));
    set = set.map((v, i) => Math.max(-30, Math.min(30, v + fix[i])));
  }
  return set.map((v) => Math.round(v * 100) / 100);
}
function response(s) {
  const parts = filtersFor(s.gains).map((db, i) => db && peak(BANDS[i], WIDTHS[i], db)).filter(Boolean);
  if (s.bass) parts.push(shelf(true, 90, s.bass));
  if (s.air) parts.push(shelf(false, 7000, s.air));
  return (f) => parts.reduce((sum, p) => sum + loudness(p, f), 0);
}
let soundSave;
function sendSound() {
  if (!ready && !source()) return;
  // While singing the original voice goes, whatever the equalizer is set to.
  const now = soundNow(), sing = singing && prefs.voice.mute;
  const s = sing ? { ...(now.on ? now : { ...SOUND, speed: now.speed, pitch: now.pitch }), on: true, karaoke: true } : now, at = response(s);
  const top = Math.max(0, ...Array.from({ length: 60 }, (_, i) => at(25 * 720 ** (i / 59))));
  forPlayer({ cmd: 'sound', listen: !!singing, ...s, gains: filtersFor(s.gains), pre: s.pre - (s.auto ? top / 2 : 0) });
}
function setSound(change, keepName) {
  const next = { ...soundNow(), ...change };
  if (!keepName) next.name = '';
  if (ownTrack()) prefs.trackSounds[state.id] = next; else prefs.sound = next;
  sendSound(); clearTimeout(soundSave); soundSave = setTimeout(save, 300);
}
let bars = [], drawEq = null, scopeTimer = 0;
function eqPage() {
  const s0 = soundNow(), label = (v) => (v > 0 ? '+' : '') + +v.toFixed(1), again = () => { const y = $('#view').scrollTop; show(); $('#view').scrollTop = y; };
  const canvas = h('canvas', {}), x = canvas.getContext('2d');
  const css = getComputedStyle(document.documentElement), ink = (k) => css.getPropertyValue(k).trim();
  const colors = { accent: ink('--accent'), line: ink('--line'), dim: ink('--dim') };
  // Bands stand at equal distances; everything else is placed between them by its pitch.
  const place = (f) => {
    let i = BANDS.findIndex((b) => b > f); i = i < 0 ? BANDS.length - 1 : Math.max(1, i);
    return i - 1 + Math.log(f / BANDS[i - 1]) / Math.log(BANDS[i] / BANDS[i - 1]);
  };
  const pitchAt = (p) => { const i = Math.max(0, Math.min(BANDS.length - 2, Math.floor(p))); return BANDS[i] * (BANDS[i + 1] / BANDS[i]) ** (p - i); };
  let curve = [];
  const bend = () => { const at = response(soundNow()); curve = Array.from({ length: 145 }, (_, k) => at(pitchAt(-0.5 + (k / 144) * BANDS.length))); };
  drawEq = () => {
    const W = canvas.clientWidth, H = canvas.clientHeight, dpr = devicePixelRatio;
    if (!W) return;
    if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    const edge = 9, y = (db) => H / 2 - (db / RANGE) * (H / 2 - edge), px = (p) => ((p + 0.5) / BANDS.length) * W, on = soundNow().on;
    x.lineWidth = 1; x.strokeStyle = colors.line;
    for (const db of [-15, -10, -5, 0, 5, 10, 15]) { x.globalAlpha = db ? 0.55 : 1; x.beginPath(); x.moveTo(0, Math.round(y(db)) + 0.5); x.lineTo(W, Math.round(y(db)) + 0.5); x.stroke(); }
    x.fillStyle = colors.accent; x.globalAlpha = 0.2;
    bars.forEach((db, i) => {
      const a = px(place(25 * 720 ** (i / 72))), b = px(place(25 * 720 ** ((i + 1) / 72))), t = Math.max(0, Math.min(1, (db + 92) / 72)) * (H - 4);
      if (t > 1) x.fillRect(a + 1, H - t, Math.max(1, b - a - 2), t);
    });
    const trace = () => { x.beginPath(); curve.forEach((db, k) => x.lineTo((k / 144) * W, Math.max(2, Math.min(H - 2, y(db))))); };
    x.globalAlpha = on ? 0.16 : 0.06; trace(); x.lineTo(W, y(0)); x.lineTo(0, y(0)); x.fill();
    x.globalAlpha = on ? 1 : 0.35; x.strokeStyle = colors.accent; x.lineWidth = 2.5; x.lineJoin = 'round'; trace(); x.stroke();
    x.globalAlpha = 1;
  };
  const on = h('input', { type: 'checkbox', checked: s0.on, onchange: (e) => { setSound({ on: e.target.checked }, true); if (!e.target.checked) bars = []; drawEq(); } });
  const chips = [];
  const markOff = () => { on.checked = true; chips.forEach((c) => c.classList.remove('on')); };
  const wheel = (input, change) => input.addEventListener('wheel', (e) => { e.preventDefault(); input.value = +input.value - Math.sign(e.deltaY) * input.step; change(); }, { passive: false });

  const bands = BANDS.map((f, i) => {
    const out = h('output', {}, label(s0.gains[i]));
    const input = h('input', { type: 'range', min: -RANGE, max: RANGE, step: 0.5, value: s0.gains[i], 'aria-label': hertz(f) + tx(' Гц') });
    const change = () => { const gains = [...soundNow().gains]; gains[i] = +input.value; out.textContent = label(gains[i]); setSound({ on: true, gains }); markOff(); bend(); drawEq(); };
    input.addEventListener('input', change); wheel(input, change);
    input.addEventListener('dblclick', () => { input.value = 0; change(); });
    return h('div', { class: 'band' }, out, input, h('span', {}, hertz(f)));
  });
  const knob = (k, name, min, max, step, text, scale = 1, normal = SOUND[k] * scale) => {
    const out = h('output', {}), input = h('input', { type: 'range', min, max, step, value: s0[k] * scale, 'aria-label': name });
    const paint = () => { input.style.setProperty('--p', ((input.value - min) / (max - min)) * 100 + '%'); out.textContent = text(+input.value); };
    const change = () => { paint(); setSound({ [k]: +input.value / scale, ...(k === 'speed' ? {} : { on: true }) }); if (k !== 'speed') markOff(); bend(); drawEq(); };
    input.addEventListener('input', change); wheel(input, change);
    input.addEventListener('dblclick', () => { input.value = normal; change(); });
    paint();
    return h('label', { class: 'knob' }, h('span', {}, name), out, input);
  };
  const flip = (k, name, note, always) => h('label', { class: 'opt' }, h('span', {}, name, h('small', {}, note)), h('input', { type: 'checkbox', checked: s0[k], onchange: (e) => { setSound({ [k]: e.target.checked, ...(always ? {} : { on: true }) }); if (!always) markOff(); } }));
  const chip = (name, value, mine) => {
    const c = h('button', { class: s0.name === name && s0.on ? 'on' : '', onclick: () => { setSound({ ...SOUND, ...value, on: true, name }, true); again(); } }, mine ? name : tx(name));
    chips.push(c);
    return mine ? h('span', { class: 'mine' }, c, h('button', { title: tx('Удалить пресет'), 'aria-label': tx('Удалить ') + name, onclick: () => { delete prefs.mySounds[name]; save(); again(); } }, icon('close'))) : c;
  };
  const field = h('input', { type: 'text', maxlength: 40, placeholder: tx('Название своего пресета'), 'aria-label': tx('Название своего пресета'), spellcheck: 'false' });
  const keep = () => {
    const name = field.value.trim();
    if (!name) return field.focus();
    prefs.mySounds[name] = { ...soundNow(), name }; setSound({ name }, true); save(); toast(tx('Сохранено: «{0}»', name)); again();
  };
  field.addEventListener('keydown', (e) => e.key === 'Enter' && keep());
  const percent = (v) => Math.round(v) + '%';

  bend(); requestAnimationFrame(() => drawEq?.());
  clearInterval(scopeTimer);
  scopeTimer = setInterval(() => {
    if (!canvas.isConnected) { clearInterval(scopeTimer); drawEq = null; bars = []; return; }
    if (state.playing && focused && soundNow().on) forPlayer({ cmd: 'spectrum' });
    else if (bars.length) { bars = bars.map((b) => b - 5).filter((b) => b > -95); if (bars.length < 72) bars = []; drawEq(); }
  }, 66);
  return [h('div', { class: 'sound' }, h('h1', {}, tx('Эквалайзер')),
    h('label', { class: 'opt', style: 'margin-top:12px' }, h('span', {}, tx('Включить'), h('small', {}, tx('Меняет звук только в VeaMusic'))), on),
    state.id && h('label', { class: 'opt' }, h('span', {}, tx('Отдельный звук для этого трека'), h('small', {}, state.title)), h('input', { type: 'checkbox', checked: ownTrack(), onchange: (e) => {
      if (e.target.checked) prefs.trackSounds[state.id] = { ...soundNow() }; else delete prefs.trackSounds[state.id];
      const all = Object.keys(prefs.trackSounds); if (all.length > 300) delete prefs.trackSounds[all[0]];
      save(); sendSound(); again();
    } })),
    h('div', { class: 'chips', style: 'margin:16px 0 14px' }, Object.entries(CURVES).map(([n, c]) => chip(n, { gains: spread(c) })), Object.entries(MOODS).map(([n, m]) => chip(n, m)), Object.entries(prefs.mySounds).map(([n, m]) => chip(n, m, true))),
    h('div', { class: 'eq' }, h('div', { class: 'scale' }, ['+15', '0', '−15'].map((t) => h('span', {}, t))), h('div', { class: 'field' }, canvas, h('div', { class: 'bands' }, bands))),
    h('div', { class: 'knobs' },
      knob('pre', tx('Предусиление'), -15, 15, 0.5, (v) => label(v) + tx(' дБ')), knob('bass', tx('Глубокий бас'), 0, 15, 0.5, (v) => label(v) + tx(' дБ')),
      knob('air', tx('Чёткость'), 0, 15, 0.5, (v) => label(v) + tx(' дБ')), knob('width', tx('Ширина стерео'), 0, 200, 5, percent, 100),
      knob('reverb', tx('Реверберация'), 0, 100, 2, percent, 100), knob('balance', tx('Баланс'), -100, 100, 5, (v) => (v ? (v < 0 ? tx('Л ') : tx('П ')) + Math.abs(v) + '%' : tx('центр')), 100),
      knob('speed', tx('Скорость'), 50, 200, 1, (v) => (v / 100).toFixed(2) + '×', 100)),
    flip('pitch', tx('Сохранять тон при другой скорости'), tx('Если выключить, голос станет выше или ниже, как в nightcore и slowed'), true),
    flip('level', tx('Выровнять громкость'), tx('Тихие места громче, громкие тише: удобно ночью и в шуме')),
    flip('karaoke', tx('Караоке'), tx('Приглушает голос. Чтобы петь самому, открой трек на всё окно (F11) и нажми «Петь»')),
    flip('auto', tx('Запас от перегруза'), tx('Немного убавляет вход, когда полосы подняты, чтобы звук не хрипел'), true),
    h('div', { class: 'keep' }, field, h('button', { class: 'pill main', onclick: keep }, tx('Сохранить пресет')), h('button', { class: 'pill', onclick: () => { setSound({ ...SOUND, on: soundNow().on, name: 'Ровно' }, true); again(); } }, tx('Сбросить всё'))),
    h('p', { class: 's', style: 'white-space:normal;margin-top:12px' }, tx('Двойной клик по ползунку возвращает его на место, колёсико меняет на один шаг.')))];
}

/* ---------- tray and mini player ---------- */
const sendOptions = () => { $('[data-win=mini]').hidden = !prefs.miniEnabled; post({ op: 'options', options: { closeToTray: prefs.closeToTray, minToTray: prefs.minToTray, miniEnabled: prefs.miniEnabled, miniInTray: prefs.miniInTray, miniOnTop: prefs.miniOnTop, miniX: prefs.miniX, miniY: prefs.miniY, miniSize: prefs.miniSize, lang: I18N.lang, labels: {
  show: tx('Открыть VeaMusic'), play: tx('Пауза или играть'), next: tx('Следующий трек'), prev: tx('Предыдущий трек'), mini: tx('Мини-плеер'), quit: tx('Выйти'),
  ontop: tx('Поверх всех окон'), unmini: tx('Убрать мини-плеер') } } }); };
let miniOpen = false, miniSave, copiedText = '';
function settingsPage() {
  const opt = (k, name, note) => h('label', { class: 'opt' }, h('span', {}, name, h('small', {}, note)), h('input', { type: 'checkbox', checked: prefs[k], onchange: (e) => { prefs[k] = e.target.checked; save(); sendOptions(); if (k === 'openLyrics') { lyricCache.clear(); lyricsFor = ''; delete $('#s-lyrics').dataset.track; if (tab === 'lyrics') side(); } if (k === 'miniEnabled') { const y = $('#view').scrollTop; show(); $('#view').scrollTop = y; } } }));
  const language = h('select', { class: 'pick', 'aria-label': tx('Язык'), onchange: (e) => {
    prefs.lang = e.target.value; save(); sessionStorage.settings = '1'; location.reload();
  } }, h('option', { value: 'auto' }, tx('Авто ({0})', I18N.LANGS[I18N.auto])),
  Object.entries(I18N.LANGS).map(([code, name]) => h('option', { value: code, selected: prefs.lang === code }, name)));
  return [h('h1', {}, tx('Настройки')),
    h('label', { class: 'opt' }, h('span', {}, tx('Язык'), h('small', {}, tx('Определяется по стране и языкам Windows'))), language),
    h('label', { class: 'opt' }, h('span', {}, tx('Какую ссылку копировать'), h('small', {}, tx('Кнопка под обложкой и горячая клавиша'))), h('select', { class: 'pick', 'aria-label': tx('Какую ссылку копировать'), onchange: (e) => { prefs.linkType = e.target.value; save(); } }, Object.entries(LINKS).map(([k, [name]]) => h('option', { value: k, selected: (prefs.linkType || 'discord') === k }, name)))),
    snowOption(),
    ...osuSettings(),
    ...spotifySettings(),
    ...discordSettings(),
    h('h2', {}, tx('Трей')),
    opt('closeToTray', tx('Крестик прячет в трей'), tx('Музыка играет дальше. Выйти совсем: правый клик по значку в трее, «Выйти»')),
    opt('minToTray', tx('Сворачивать тоже в трей'), tx('Кнопка «Свернуть» убирает окно с панели задач')),
    h('h2', {}, tx('Мини-плеер')),
    opt('miniEnabled', tx('Включить мини-плеер'), tx('Если выключить, он не появится ни в трее, ни по кнопке, ни по горячей клавише')),
    ...(!prefs.miniEnabled ? [] : [
    opt('miniInTray', tx('Показывать, когда клиент в трее'), tx('Маленькое плавающее окно с обложкой и кнопками')),
    opt('miniOnTop', tx('Поверх всех окон'), tx('Мини-плеер не закрывают другие программы')),
    h('div', { class: 'opt', style: 'cursor:default' }, h('span', {}, tx('Размер'), h('small', {}, tx('Меняется и кнопкой на самом мини-плеере'))), h('span', { class: 'sizes' }, [['s', tx('Маленький')], ['m', tx('Средний')], ['l', tx('Большой')]].map(([k, name]) => h('button', { class: (prefs.miniSize || 'm') === k ? 'pill main' : 'pill', onclick: () => { prefs.miniSize = k; save(); sendOptions(); show(); } }, name)))),
    h('div', { style: 'margin-top:18px' }, h('button', { class: 'pill main', onclick: () => post({ op: 'mini' }) }, icon('mini'), miniOpen ? tx('Убрать мини-плеер') : tx('Показать мини-плеер')))]),
    h('h2', {}, tx('Тексты песен')),
    opt('openLyrics', tx('Искать в LRCLIB'), tx('Открытая база с построчной синхронизацией. Туда уходят только название, исполнитель и длина трека')),
    h('h2', {}, tx('Память')),
    h('label', { class: 'opt' }, h('span', {}, tx('Плавная графика'), h('small', {}, tx('Рисовать через видеокарту: работает снег из Vealo, но уходит примерно на 60 МБ больше памяти. Сработает после перезапуска'))), h('input', { type: 'checkbox', checked: prefs.gpu, onchange: (e) => { prefs.gpu = e.target.checked; save(); post({ op: 'gpu', on: prefs.gpu }); toast(tx('Выйди через трей и запусти снова')); } })),
    h('h2', {}, tx('Аккаунт')),
    h('p', { class: 's', style: 'white-space:normal;margin-bottom:12px' }, logged ? tx('Вход выполнен.') : tx('Вход не выполнен. Если он не получается, пришли отчёт: в нём версии и шаги входа, без почты и пароля.')),
    !logged && h('button', { class: 'pill main', onclick: login }, icon('user'), tx('Войти')),
    h('button', { class: 'pill', onclick: () => { copiedText = tx('Отчёт скопирован'); post({ op: 'copy', text: report() }); } }, icon('copy'), tx('Отчёт о входе')),
    versionRow()].filter(Boolean);
}

/* ---------- playlist picker ---------- */
// A new playlist takes YouTube a while to list, so show it ourselves until it does.
const fresh = () => (prefs.made || []).filter((p) => Date.now() - p.at < 15 * 60e3);
function withFresh(items) {
  const known = new Set(items.map((i) => i.page?.id));
  return [...fresh().filter((p) => !known.has('VL' + p.id)).map((p) => ({ title: p.title, sub: tx('Новый плейлист'), art: '', play: { playlistId: p.id }, page: { id: 'VL' + p.id, type: 'playlist' } })), ...items];
}
let mine = [], picker = null;
function closePicker() { picker?.box.remove(); picker = null; placeSpotify(); }
// track: { id, title }, or null to only create a playlist.
function openPicker(anchor, track, bulk) {
  const again = picker?.anchor === anchor;
  closePicker();
  if (again) return;
  if (!ready) return toast(tx('YouTube Music ещё загружается'));
  if (!logged) return toast(tx('Сначала войди в аккаунт'));
  const field = h('input', { type: 'text', placeholder: track ? tx('Найти или создать') : tx('Название плейлиста'), maxlength: 150, autocomplete: 'off', spellcheck: 'false', 'aria-label': tx('Название плейлиста') });
  const list = h('div', { class: 'plist' });
  const box = h('div', { class: 'picker', role: 'dialog', 'aria-label': track ? tx('Добавить в плейлист') : tx('Новый плейлист') },
    h('div', { class: 't' }, track ? track.title || tx('Играющий трек') : tx('Новый плейлист')), field, list);
  const self = picker = { box, anchor }; placeSpotify();
  let busy = false, loading = !!track, failed = '';
  const run = async (job) => {
    if (busy) return;
    busy = true; box.classList.add('busy');
    try { await job(); if (picker === self) closePicker(); } catch (e) { toast(e.message); post({ op: 'log', text: `${new Date().toISOString()} playlist: ${e.message}` }); }
    busy = false; box.classList.remove('busy');
  };
  const add = (p) => run(async () => {
    if (bulk) { await bulk.move(p); prefs.lastList = p.id; return save(); }
    if (p.has) return toast(tx('Уже есть в «{0}»', p.title));
    await ask('addto', { playlistId: p.id, videoId: track.id });
    prefs.lastList = p.id; save();
    toast(tx('Добавлено в «{0}»', p.title));
  });
  const create = (title) => run(async () => {
    const { id } = await ask('create', bulk ? { title, videoIds: bulk.ids } : { title, videoId: track?.id });
    prefs.lastList = id; prefs.made = [{ id, title, at: Date.now() }, ...fresh()]; save();
    if (bulk) return bulk.made({ id, title });
    toast(track ? tx('Создан «{0}», трек уже в нём', title) : tx('Создан «{0}»', title));
    if (!track) go({ browse: 'VL' + id, auth: true, made: true });
  });
  const draw = () => {
    const name = field.value.trim(), low = name.toLowerCase();
    const shown = track ? mine.filter((p) => p.id !== bulk?.from && !(bulk && p.id === 'LM') && p.title.toLowerCase().includes(low)) : [];
    const exact = track && mine.some((p) => p.title.toLowerCase() === low);
    list.replaceChildren(...[
      ...shown.map((p) => h('button', { onclick: () => add(p) }, h('div', { class: 'art' }, img(p.art, 80)), h('span', {}, p.title), !bulk && p.has && icon('check'))),
      name && !exact && h('button', { class: 'new', onclick: () => create(name) }, h('div', { class: 'art' }, icon('plus')), h('span', {}, tx('Создать «{0}»', name))),
      track && !name && !shown.length && h('p', { class: 's' }, loading ? tx('Загружаю плейлисты') : failed || tx('Плейлистов пока нет. Введи название, чтобы создать.')),
    ].filter(Boolean));
  };
  const place = () => {
    const a = anchor.getBoundingClientRect(), b = box.getBoundingClientRect();
    box.style.left = Math.max(10, Math.min(a.left, innerWidth - b.width - 10)) + 'px';
    box.style.top = (a.bottom + b.height + 16 < innerHeight ? a.bottom + 6 : Math.max(10, Math.min(a.top - b.height - 6, innerHeight - b.height - 10))) + 'px';
  };
  field.addEventListener('input', () => { draw(); place(); });
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { closePicker(); anchor.focus(); }
    if (e.key === 'Enter' && e.target === field) list.querySelector('button')?.click();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const all = [field, ...list.querySelectorAll('button')], at = all.indexOf(document.activeElement);
      all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
    }
  });
  if (track) mine = mine.map((p) => ({ ...p, has: false }));
  document.body.append(box); draw(); place(); field.focus();
  if (!track) return;
  // The list from last time is usable at once; the fresh one replaces it when it arrives.
  ask('playlists', { videoId: track.id }).then((got) => {
    const known = new Set(got.map((p) => p.id));
    mine = [...fresh().filter((p) => !known.has(p.id)).map((p) => ({ id: p.id, title: p.title, art: '', has: false })), ...got].sort((a, b) => (b.id === prefs.lastList) - (a.id === prefs.lastList));
  }, (e) => { failed = e.message; }).then(() => { loading = false; if (picker === self) { draw(); place(); } });
}
addEventListener('mousedown', (e) => { if (picker && !picker.box.contains(e.target) && !picker.anchor.contains(e.target)) closePicker(); });
addEventListener('resize', closePicker);

/* ---------- global hotkeys ---------- */
const ACTIONS = [
  ['play', tx('Пауза и воспроизведение'), 'Ctrl+Alt+KeyP'], ['next', tx('Следующий трек'), 'Ctrl+Alt+ArrowRight'], ['prev', tx('Предыдущий трек'), 'Ctrl+Alt+ArrowLeft'],
  ['volup', tx('Громче'), 'Ctrl+Alt+ArrowUp'], ['voldown', tx('Тише'), 'Ctrl+Alt+ArrowDown'], ['mute', tx('Выключить звук'), 'Ctrl+Alt+Digit0'],
  ['seekfwd', tx('Вперёд на 10 секунд'), 'Ctrl+Alt+Period'], ['seekback', tx('Назад на 10 секунд'), 'Ctrl+Alt+Comma'],
  ['like', tx('Нравится'), 'Ctrl+Alt+KeyL'], ['share', tx('Скопировать ссылку'), 'Ctrl+Alt+KeyD'],
  ['discord', tx('Играющий трек в очередь бота'), ''], ...BOT.map(([cmd, , name]) => ['bot-' + cmd, name, '']),
  ['shuffle', tx('Перемешать'), ''], ['repeat', tx('Повтор'), ''], ['window', tx('Показать или свернуть окно'), 'Ctrl+Alt+KeyY'], ['mini', tx('Мини-плеер'), 'Ctrl+Alt+KeyI'],
];
let taken = [], recording = null;
const combo = (id) => prefs.keys?.[id] ?? ACTIONS.find((a) => a[0] === id)[2];
const registerKeys = () => post({ op: 'keys', keys: prefs.hot === false || recording ? [] : ACTIONS.filter(([id]) => combo(id)).map(([id]) => [id, combo(id)]) });
const NAMES = { Space: tx('Пробел'), ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Comma: ',', Period: '.', Minus: '−', Equal: '=', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backquote: '`' };
const keyName = (c) => NAMES[c] || c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
function setVolume(v) { v = Math.max(0, Math.min(100, Math.round(v))); prefs.volume = v; save(); $('#vol').value = v; fill($('#vol')); send('volume', { to: v }); }
function seekBy(d) { if (!state.dur || state.ad) return; base = Math.max(0, Math.min(state.dur - 1, base + passed() + d)); stamp = performance.now(); tick(); send('seek', { to: base }); }
let loud = 60;
const DO = {
  play: () => $('#play').click(), next: () => send('next'), prev: () => send('prev'), shuffle: () => send('shuffle'), repeat: () => send('repeat'),
  like: () => $('#like').click(), share: () => $('#share').click(),
  discord: playingToDiscord, ...Object.fromEntries(BOT.map(([cmd]) => ['bot-' + cmd, () => toDiscord(cmd)])),
  volup: () => setVolume(+$('#vol').value + 5), voldown: () => setVolume(+$('#vol').value - 5),
  mute: () => { const v = +$('#vol').value; if (v) loud = v; setVolume(v ? 0 : loud); },
  seekfwd: () => seekBy(10), seekback: () => seekBy(-10),
};
function assign(id, value) {
  prefs.keys = { ...prefs.keys, [id]: value };
  const other = value && ACTIONS.find(([o]) => o !== id && combo(o) === value);
  if (other) { prefs.keys[other[0]] = ''; toast(tx('Снято с «{0}»', other[1])); }
  save();
}
function stopRecording() { recording = null; registerKeys(); if (route?.keys) show(); }
addEventListener('keydown', (e) => {
  if (!recording) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.code === 'Escape') return stopRecording();
  if (/^(Control|Alt|Shift|Meta|OS)/.test(e.code) || !e.code || e.repeat) return;
  const fn = /^F\d+$/.test(e.code);
  if (!/^(Key[A-Z]|Digit\d|Numpad\d|F\d+|Space|Arrow\w+|Page\w+|Home|End|Insert|Delete)$/.test(e.code) && !NAMES[e.code]) return toast(tx('Эту клавишу назначить нельзя'));
  // A bare letter would stop working everywhere else in Windows.
  if (!fn && !e.ctrlKey && !e.altKey) return toast(tx('Добавь Ctrl или Alt'));
  assign(recording, [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.code].filter(Boolean).join('+'));
  stopRecording();
}, true);
addEventListener('blur', () => recording && stopRecording());
function keysPage() {
  const rows = ACTIONS.map(([id, name]) => {
    const now = combo(id), rec = recording === id, bad = now && taken.includes(id);
    return h('div', { class: 'opt key' }, h('span', {}, name, bad && h('small', { class: 'bad' }, tx('Занято другой программой, выбери другое сочетание'))),
      h('button', { class: 'combo' + (rec ? ' rec' : ''), 'aria-label': tx('Изменить: {0}', name), onclick: () => { recording = id; registerKeys(); show(); } },
        rec ? tx('Нажми сочетание, Esc отменит') : now ? now.split('+').map((k) => h('kbd', {}, keyName(k))) : tx('Не назначено')),
      h('button', { class: 'icon', title: tx('Убрать'), 'aria-label': tx('Убрать: {0}', name), disabled: !now, onclick: () => { assign(id, ''); registerKeys(); show(); } }, icon('close')));
  });
  return [h('h1', {}, tx('Горячие клавиши')),
    h('label', { class: 'opt', style: 'margin-top:12px' }, h('span', {}, tx('Включить'), h('small', {}, tx('Работают везде, даже когда VeaMusic свёрнут или открыта игра'))), h('input', { type: 'checkbox', checked: prefs.hot !== false, onchange: (e) => { prefs.hot = e.target.checked; save(); registerKeys(); } })),
    ...rows, h('div', { style: 'margin-top:18px' }, h('button', { class: 'pill', onclick: () => { prefs.keys = {}; save(); registerKeys(); show(); } }, tx('Вернуть стандартные')))];
}

/* ---------- easter eggs ---------- */
// Now and then a search pops up one of these, without covering the results for clicks.
const EGGS = [
  { say: 'Слава вайбкоду', big: '⌨️', rain: ['💻', '✨', '🤖', '☕'], move: 'pulse' },
  { say: 'О великий Альдо Апачи', big: '🪶', rain: ['🪶', '⭐', '🎬'], move: 'float' },
  { say: 'О Саня фортеця Польша', big: '🏰', rain: ['🏰', '🤍', '❤️', '🛡️'], move: 'pulse' },
  { say: 'Сикс севен', big: '6 7', rain: ['6️⃣', '7️⃣'], move: 'sway' },
  { say: 'СУ 27 УБ (всё ещё под вопросом)', jet: 'su27', rain: ['❓', '🤔', '☁️'], move: 'float' },
  { say: 'Альдо сын Клода', big: '👨‍👦', rain: ['🤖', '🪶', '🍼'], move: 'pulse' },
  { say: 'Клод, сделай красиво', big: '💅', rain: ['✨', '🎨', '🌸', '💎'], move: 'pulse' },
  { say: 'Как же мне повезло', jet: 'mig29', rain: ['🍀', '☁️', '⭐'], move: 'float' },
  { say: 'Как же мне повезло, МиГ 25 просто создан для скорости', jet: 'mig25', rain: ['💨', '🔥', '☁️'], move: 'dash' },
  { say: 'навайбкодил69', scrawl: true },
  { say: 'тут был апачи', scrawl: true },
  { say: 'тут был диззи', scrawl: true },
  { say: 'тут был крокодил', scrawl: true },
  { say: 'тут был Афи', scrawl: true },
];
// Top views, right half only (x from the centre line, y from the nose); the left is mirrored.
const JETS = {
  mig29: [[0, 3], [2.5, 12], [3.5, 24], [7, 32], [10, 44], [37, 63], [37, 69], [12, 68], [12, 77], [26, 88], [26, 93], [11, 91], [9, 95], [4, 95], [3, 82], [0, 80]],
  mig25: [[0, 2], [2, 14], [4, 27], [11, 30], [12, 45], [39, 64], [39, 70], [12, 71], [12, 78], [28, 90], [28, 95], [12, 93], [11, 97], [2, 97], [0, 92]],
  su27: [[0, 2], [2.5, 12], [4, 24], [9, 36], [12, 46], [38, 64], [38, 71], [13, 69], [13, 78], [28, 89], [28, 94], [12, 91], [10, 94], [5, 94], [3, 84], [1.5, 98], [0, 98]],
};
function jet(name) {
  const half = JETS[name], all = [...half, ...half.slice(1).reverse().map(([x, y]) => [-x, y])];
  const t = document.createElement('template');
  t.innerHTML = `<svg class="jet" viewBox="-50 0 100 100" aria-hidden="true"><path class="f" d="M${all.map((p) => p.join(' ')).join('L')}Z"/><path class="cut" d="M0 14c2 3 2 8 0 11c-2-3-2-8 0-11zM7 74l3 13M-7 74l-3 13"/></svg>`;
  return t.content.firstChild;
}
// About one search in seven, and never two within three searches.
let quiet = 0;
function maybeEgg() {
  if (!prefs.eggs) return false;
  if (quiet > 0) { quiet--; return false; }
  if (Math.random() >= 1 / 5) return false;
  quiet = 2;
  return true;
}
let eggTimer, bag = [], lastEgg = null;
function hideEgg() { clearTimeout(eggTimer); document.querySelectorAll('.pop,.rain').forEach((x) => x.remove()); }
function popEgg() {
  hideEgg();
  // Shuffled bag: all of them come up before any repeats, and never the same one twice in a row.
  if (!bag.length) {
    bag = EGGS.map((e) => [Math.random(), e]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    if (bag.at(-1) === lastEgg) bag.reverse();
  }
  const e = lastEgg = bag.pop();
  eggTimer = setTimeout(hideEgg, 4500);
  if (e.scrawl) {
    return document.body.append(h('div', { class: 'pop' }, h('div', { class: 'scrawl', role: 'status', style: `left:${22 + Math.random() * 26}%;top:${30 + Math.random() * 32}%;rotate:${-14 + Math.random() * 20}deg` }, e.say)));
  }
  document.body.append(
    h('div', { class: 'rain', 'aria-hidden': 'true' }, Array.from({ length: 28 }, (_, n) =>
      h('i', { style: `left:${Math.random() * 100}%;font-size:${18 + Math.random() * 26}px;animation-delay:${Math.random() * 0.8}s;animation-duration:${2 + Math.random() * 1.2}s` }, e.rain[n % e.rain.length]))),
    h('div', { class: 'pop', role: 'status' }, h('div', { class: 'egg' }, h('div', { class: 'big ' + e.move }, e.jet ? jet(e.jet) : e.big), h('h1', {}, e.say))));
}

/* ---------- the helicopter ---------- */
const HELI_WORDS = /бразил|brazil|brasil|phonk|фонк|тикток|тик[ -]ток|tiktok|tik[ -]tok/i;
// Seen from the side, nose to the right: our own drawing of an attack helicopter.
const HELI = `<svg viewBox="0 0 240 90" aria-hidden="true">
<g class="rotor"><path d="M14 17.500h105v3H14zM131 17.500h105v3H131z"/></g>
<ellipse cx="125" cy="12" rx="11" ry="6"/><path d="M122 16h6v14h-6z"/>
<path d="M10 24l12 2 12 24 58-6 14-13h38l12 10 10 1 14 9 22 4 12 7-6 5-28 2-10 7H112l-16-9-58-9-16 2-4-6 6-4z"/>
<path class="glass" d="M148 44l9 1 10 8-22-1zM170 54l13 3 8 6h-23z"/>
<path d="M14 54h30v3H14zM96 62h52v7H96zM101 70h42v5h-42zM200 66h24v3h-24zM190 62h8v10h-8z"/>
<path d="M126 68l-10 14M164 70l4 12M40 55l-8 16" fill="none" stroke="currentColor" stroke-width="3"/>
<circle cx="115" cy="82" r="6"/><circle cx="169" cy="82" r="6"/><circle cx="31" cy="72" r="4"/>
<g class="tail"><path d="M17 10h3v32h-3zM2.500 24.500h32v3h-32z"/></g></svg>`;
function flyHeli() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const t = document.createElement('template');
  t.innerHTML = HELI;
  const flight = h('div', { class: 'heli' }, t.content.firstChild);
  flight.style.top = `${12 + Math.random() * 40}%`;
  flight.addEventListener('animationend', (e) => e.target === flight && flight.remove());
  document.querySelectorAll('.heli').forEach((x) => x.remove());
  document.body.append(flight);
}

/* ---------- search ---------- */
let typing, picked = -1, asked = 0;
const q = $('#q'), sug = $('#suggest');
const search = (t) => {
  t = t.trim(); if (!t) return; q.value = t; asked++; clearTimeout(typing); sug.hidden = true; go(route?.spotify ? { spotify: true, q: t } : { search: t });
  // These words bring the helicopter every time, in place of the random captions.
  if (prefs.eggs && HELI_WORDS.test(t)) { hideEgg(); flyHeli(); } else if (maybeEgg()) popEgg(); else hideEgg();
};
q.addEventListener('input', () => {
  if (route?.spotify) return void (sug.hidden = true); // the suggestions are YouTube Music's
  clearTimeout(typing); const n = ++asked;
  if (!q.value.trim()) return void (sug.hidden = true);
  typing = setTimeout(async () => {
    try {
      const list = await ask('suggest', { input: q.value });
      if (n !== asked || document.activeElement !== q) return;
      picked = -1; sug.hidden = !list.length;
      sug.replaceChildren(...list.slice(0, 7).map((t) => h('button', { tabindex: -1, onmousedown: (e) => { e.preventDefault(); search(t); } }, t)));
    } catch { sug.hidden = true; }
  }, 180);
});
q.addEventListener('keydown', (e) => {
  const all = [...sug.children];
  if (e.key === 'Enter') search(!sug.hidden && all[picked] ? all[picked].textContent : q.value);
  else if (e.key === 'Escape') { sug.hidden = true; hideEgg(); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !sug.hidden) {
    e.preventDefault(); picked = (picked + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
    all.forEach((b, i) => b.classList.toggle('on', i === picked));
  }
});
q.addEventListener('blur', () => { sug.hidden = true; });

/* ---------- now playing ---------- */
let focused = true;
let tab = 'queue', base = 0, stamp = 0, seeking = false, lyricsFor = '';
const fill = (el) => el.style.setProperty('--p', `${(el.value / el.max) * 100}%`);
function onState(s) {
  const changed = s.id !== state.id, art = s.art !== state.art;
  if (s.logged !== logged) { logged = s.logged; drawRail(); }
  state = s; base = s.t; stamp = performance.now();
  $('#d-title').textContent = s.ad ? tx('Реклама') : s.title || tx('Ничего не играет');
  if (changed) $('#d-sub').replaceChildren(...(s.links?.length ? linked({ links: s.links, sub: s.sub }) : [s.sub]));
  setIcon($('#play'), s.playing ? 'pause' : 'play'); $('#play').classList.toggle('wait', s.buffering);
  $('#like').classList.toggle('on', s.liked); $('#like').disabled = !(logged || s.spotify) || !s.id || !!s.local; $('#share').disabled = !s.id || !!s.local || !!s.spotify && !s.track; $('#addto').disabled = !s.id || !!s.local || !!s.spotify; $('#download').disabled = !s.id || !!s.ad || !!s.local || !!s.spotify; $('#cover-save').disabled = !s.art || !!s.ad;
  $('#shuffle').classList.toggle('on', s.shuffle);
  $('#repeat').classList.toggle('on', s.repeat !== 'NONE'); setIcon($('#repeat'), s.repeat === 'ONE' ? 'repeat1' : 'repeat');
  $('#seek').disabled = s.ad;
  if (document.activeElement !== $('#vol') && prefs.volume == null) { $('#vol').value = s.volume; fill($('#vol')); }
  if (art && !s.art) { $('#cover img').classList.remove('on'); $('#d-art').removeAttribute('src'); }
  if (art && s.art) {
    const c = $('#cover img'); c.classList.remove('on'); c.onload = () => c.classList.add('on');
    c.src = sized(s.art, 600); $('#d-art').src = sized(s.art, 120); readCover(s.art);
  }
  if (changed) {
    sendSound(); if (route?.eq) show();
    post({ op: 'title', text: s.title ? `${s.title} · ${s.sub}` : '' });
    document.querySelectorAll('.row[data-v]').forEach((r) => r.classList.toggle('cur', r.dataset.v === s.id));
    if (tab === 'lyrics') side();
  }
  paintDiscord();
  paintStage();
  tick();
}
function tick() {
  const t = Math.min(state.dur || 0, base + passed()), k = $('#seek');
  followParts();
  followLyrics(t);
  if (seeking) return;
  k.value = state.dur ? (t / state.dur) * 1000 : 0; fill(k);
  $('#t0').textContent = time(t); $('#t1').textContent = time(state.dur);
}
setInterval(() => state.playing && tick(), 250);
// Seconds of the track gone by since the last report, at the speed it plays.
const passed = () => (state.playing && !state.ad ? ((performance.now() - stamp) / 1000) * (state.rate || 1) : 0);
const now = () => Math.min(state.dur || 0, base + passed());
function seekTo(t) { if (!state.dur || state.ad) return; base = Math.max(0, Math.min(state.dur - 1, t)); stamp = performance.now(); tick(); followLyrics(base); send('seek', { to: base }); }
/* ---------- the queue arranged by hand ---------- */
// What is being dragged: {from} a queue row, {id} a YouTube track, {song} a song of osu!.
let drag = null, queueEdited = false;
function startDrag(what, e) {
  e.dataTransfer.effectAllowed = 'copyMove';
  e.dataTransfer.setData('text/plain', '');
  if (tab !== 'queue') { tab = 'queue'; side(); }
  drag = what;
}
function endDrag() {
  if (!drag) return;
  drag = null; mark(); side();
}
function queueRow(i, n) {
  const at = i.n ?? n, own = at < (queue.own ?? queue.items.length), act = () => send('jump', { index: at });
  return h('div', {
    class: 'row' + (at === queue.at ? ' cur' : ''), 'data-n': at, tabindex: 0, role: 'button', 'aria-label': i.title, onclick: act, onkeydown: press(act),
    draggable: 'true', ondragstart: (e) => startDrag(own ? { from: at } : { id: i.videoId }, e),
  }, h('div', { class: 'art' }, img(i.art, 80)), h('div', { style: 'min-width:0' }, h('div', { class: 't' }, i.title), h('div', { class: 's' }, i.sub)),
    h('div', { class: 'd' }, i.dur, own && at !== queue.at && h('button', { class: 'icon drop-x', title: tx('Убрать'), 'aria-label': tx('Убрать: {0}', i.title), onclick: (e) => { e.stopPropagation(); queueEdited = true; send('remove', { index: at }); } }, icon('close'))));
}
// Where in the queue the pointer is: before the first row whose middle is below it.
function dropPlace(y) {
  const rows = [...$('#side').querySelectorAll('.row')];
  const row = rows.find((r) => { const b = r.getBoundingClientRect(); return y < b.top + b.height / 2; });
  const own = queue.own ?? queue.items.length;
  return { to: Math.min(own, row ? +row.dataset.n : own), row, last: rows.at(-1) };
}
function mark(place) {
  document.querySelectorAll('.drop-before, .drop-after').forEach((r) => r.classList.remove('drop-before', 'drop-after'));
  if (place?.row) place.row.classList.add('drop-before');
  else place?.last?.classList.add('drop-after');
}
async function dropped(what, to) {
  queueEdited = true;
  if (what.from != null) return send('move', { from: what.from, to: to > what.from ? to - 1 : to });
  if (what.song) {
    if (!local.on) return toast(tx('Сначала включи песню из osu!'));
    local.add(what.song, false, to); return toast(tx('Добавлено в очередь'));
  }
  if (local.on) return toast(tx('Сейчас играет osu!, у неё своя очередь'));
  try { await ask('enqueue', { videoId: what.id, at: to }); toast(tx('Добавлено в очередь')); } catch (x) { toast(x.message); }
}
// Inside one of the account's own playlists: where the dragged entry would go.
function playlistPlace(e) {
  const over = drag?.set && e.target.closest?.('.row[data-set]');
  if (!over) return null;
  let holder = over.parentElement;
  while (holder && !holder.playlist) holder = holder.parentElement;
  if (!holder || !holder.contains(drag.el)) return null;
  const rows = [...holder.querySelectorAll('.row[data-set]')], b = over.getBoundingClientRect();
  const before = rows[rows.indexOf(over) + (e.clientY < b.top + b.height / 2 ? 0 : 1)];
  // Below the last row shown there may be pages not loaded yet: "the very end" would be wrong.
  if (!before && holder.playlist.data.more) return null;
  return { holder, rows, before, row: before, last: rows.at(-1) };
}
async function reorder({ holder, rows, before }, el) {
  if (before === el || rows[rows.indexOf(el) + 1] === before) return;
  const { id } = holder.playlist, set = el.dataset.set;
  if (holder.playlist.unsaved) {
    if (before) before.before(el); else rows.at(-1).after(el);
    return holder.playlist.unsaved();
  }
  let was = null;
  const next = before?.dataset.set;
  try { was = await orderNow(id); } catch (x) { return toast(x.message); }
  if (before) before.before(el); else rows.at(-1).after(el);
  try { await ask('reorder', { playlistId: id, set, before: next }); became(id, was); toast(tx('Порядок сохранён')); }
  catch (x) { toast(x.message); show(); }
}
/* ---------- editing one of the account's own playlists ---------- */
const secondsOf = (d) => String(d || '').split(':').reduce((t, x) => t * 60 + +x, 0);
const byText = (f) => (a, b) => f(a).localeCompare(f(b), undefined, { numeric: true, sensitivity: 'base' });
const SORTS = {
  title: [tx('По названию'), byText((i) => i.title)], artist: [tx('По исполнителю'), byText((i) => i.sub || '')],
  short: [tx('Сначала короткие'), (a, b) => secondsOf(a.dur) - secondsOf(b.dur)], long: [tx('Сначала длинные'), (a, b) => secondsOf(b.dur) - secondsOf(a.dur)],
  reverse: [tx('В обратном порядке'), null],
};
// YouTube tells neither when a track was added nor whether the order was changed by hand. New
// tracks go to the end, so an untouched playlist is in the order of adding. Before the first
// change made here that order is put aside, and from then on the playlist's order is "own".
async function orderNow(id) {
  if (prefs.own?.[id]) return null;
  return (await ask('entries', { playlistId: id })).map((i) => i.set);
}
function became(id, was) {
  if (!was) return;
  (prefs.own ??= {})[id] = was; save();
  const pick = $('.edit-top select');
  if (pick) { pick.querySelector('[value=own]').hidden = false; pick.value = 'own'; }
  // (a failed save leaves the screen as it is, so "save" can be pressed again)
}
// Shows the whole playlist in another order. The account changes only on "save".
function sorter(holder) {
  const { id, data } = holder.playlist;
  let sure = false;
  const pick = h('select', { class: 'pick', 'aria-label': tx('Сортировка') },
    h('option', { value: '' }, tx('По дате добавления')), h('option', { value: 'own', hidden: !prefs.own?.[id] }, tx('Своя')),
    Object.entries(SORTS).map(([k, [name]]) => h('option', { value: k }, name)));
  const keep = h('button', { class: 'pill', hidden: true }, tx('Сохранить порядок'));
  // What the account holds now.
  const current = () => (prefs.own?.[id] ? 'own' : '');
  let was = current();
  pick.value = was;
  const calm = () => { sure = false; keep.textContent = tx('Сохранить порядок'); };
  pick.onchange = async () => {
    const key = pick.value;
    pick.disabled = true; calm();
    try {
      const all = await ask('entries', { playlistId: id });
      let shown = all;
      if (!key && prefs.own?.[id]) {
        // The order of adding, as put aside; what has been added since goes after it.
        const at = new Map(prefs.own[id].map((set, n) => [set, n]));
        shown = [...all].sort((a, b) => (at.get(a.set) ?? at.size) - (at.get(b.set) ?? at.size));
      } else if (key === 'reverse') shown = [...all].reverse();
      else if (SORTS[key]) shown = [...all].sort(SORTS[key][1]);
      data.sorted = true; data.more = null;
      holder.replaceChildren(h('div', { class: 'list' }, shown.map((i) => row(i, { ctx: data.header }))));
      keep.hidden = key === current();
      // Dragging in such a view makes an order of its own, still to be saved.
      holder.playlist.unsaved = keep.hidden ? null : () => { pick.querySelector('[value=own]').hidden = false; pick.value = 'own'; calm(); };
      holder.playlist.redrawn?.();
    } catch (e) { toast(e.message); pick.value = current(); keep.hidden = true; }
    pick.disabled = false;
  };
  keep.onclick = async () => {
    if (!sure) { sure = true; keep.textContent = tx('Точно сохранить?'); return; }
    const key = pick.value;
    pick.disabled = keep.disabled = true;
    try {
      // The old order is put aside first: a long playlist is sent in parts, and one may fail.
      if (key) became(id, await orderNow(id));
      // What is on screen: tracks may have been removed or dragged since the sorting.
      await ask('arrange', { playlistId: id, sets: [...holder.querySelectorAll('.row[data-set]')].map((r) => r.dataset.set) });
      if (!key) { delete prefs.own?.[id]; save(); }
      holder.playlist.unsaved = null;
      toast(tx('Порядок сохранён')); show();
    } catch (e) { toast(e.message); post({ op: 'log', text: `${new Date().toISOString()} playlist sort: ${e.message}` }); pick.disabled = keep.disabled = false; calm(); }
  };
  return [pick, keep];
}
function playlistEditor(holder) {
  const { id } = holder.playlist, rows = () => [...holder.querySelectorAll('.row[data-set]')];
  const picked = () => rows().filter((r) => r.classList.contains('picked'));
  let sure = false, busy = false;
  const count = h('span', { class: 's' }), all = h('button', { class: 'pill' }, tx('Выбрать показанные'));
  const move = h('button', { class: 'pill' }, tx('Перенести')), del = h('button', { class: 'pill' });
  const toggle = h('button', { class: 'icon', title: tx('Изменить'), 'aria-label': tx('Изменить'), 'aria-pressed': 'false' }, icon('pencil'));
  const tools = h('div', { class: 'edit-tools', hidden: true },
    h('p', { class: 's' }, tx('Щелчком выбери треки, чтобы перенести или удалить их. Порядок меняется перетаскиванием')), count, all, move, del);
  const draw = () => {
    const n = picked().length;
    count.textContent = tx('Выбрано: {0}', n);
    move.disabled = del.disabled = busy || !n;
    del.textContent = sure ? tx('Точно удалить: {0}', n) : tx('Удалить');
  };
  const items = (list) => list.map((r) => ({ set: r.dataset.set, videoId: r.dataset.v }));
  // Rows leave the page only after the account has agreed.
  const take = async (list) => { await ask('removefrom', { playlistId: id, items: items(list) }); list.forEach((r) => r.remove()); };
  // YouTube says "done" before the tracks can be seen, so look until they are all there.
  const arrived = async (to, ids) => {
    for (let n = 0; n < 4; n++) {
      if (n) await new Promise((ok) => setTimeout(ok, 1500));
      try { const have = new Set(await ask('tracks', { playlistId: to })); if (ids.every((v) => have.has(v))) return true; } catch { /* a new playlist takes a moment */ }
    }
    return false;
  };
  const work = async (job) => {
    busy = true; draw();
    try { await job(); } catch (e) { toast(e.message); post({ op: 'log', text: `${new Date().toISOString()} playlist edit: ${e.message}` }); }
    busy = false; sure = false; draw();
  };
  toggle.onclick = () => {
    const on = !holder.classList.contains('editing');
    holder.classList.toggle('editing', on);
    rows().forEach((r) => r.classList.remove('picked'));
    tools.hidden = !on; toggle.setAttribute('aria-pressed', String(on)); sure = false; draw();
  };
  all.onclick = () => { const every = picked().length < rows().length; rows().forEach((r) => r.classList.toggle('picked', every)); sure = false; draw(); };
  del.onclick = () => {
    if (!sure) { sure = true; return draw(); }
    const list = picked();
    work(async () => { await take(list); toast(tx('Удалено из плейлиста: {0}', list.length)); });
  };
  move.onclick = () => {
    const list = picked(), ids = [...new Set(list.map((r) => r.dataset.v))];
    // Nothing leaves this playlist until the other one is seen to hold all of it.
    const done = async (p) => {
      if (!await arrived(p.id, ids)) return toast(tx('Треки скопированы, но не убраны отсюда: проверь «{0}»', p.title));
      await take(list); draw(); toast(tx('Перенесено в «{0}»: {1}', p.title, list.length));
    };
    openPicker(move, { id: ids[0], title: tx('Выбрано: {0}', list.length) }, {
      from: id, ids,
      move: async (p) => {
        const have = new Set(await ask('tracks', { playlistId: p.id })), missing = ids.filter((v) => !have.has(v));
        if (missing.length) await ask('addmany', { playlistId: p.id, videoIds: missing });
        await done(p);
      },
      made: done,
    });
  };
  // While editing, a click on a row chooses it instead of playing.
  const choose = (e) => {
    const row = holder.classList.contains('editing') && e.target.closest('.row[data-set]');
    if (!row || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault(); e.stopPropagation();
    if (!busy) { row.classList.toggle('picked'); sure = false; draw(); }
  };
  holder.addEventListener('click', choose, true); holder.addEventListener('keydown', choose, true);
  holder.playlist.redrawn = () => { sure = false; draw(); };
  return h('div', { class: 'edit-bar' }, h('div', { class: 'edit-top' }, toggle, sorter(holder)), tools);
}
const overQueue = (e) => drag && tab === 'queue' && $('#side').contains(e.target);
document.addEventListener('dragover', (e) => {
  const place = overQueue(e) ? dropPlace(e.clientY) : playlistPlace(e);
  mark(place); if (place) e.preventDefault();
});
document.addEventListener('drop', (e) => {
  const place = playlistPlace(e);
  if (place) {
    e.preventDefault();
    const { el } = drag;
    mark(); reorder(place, el); return endDrag();
  }
  if (!overQueue(e)) return;
  e.preventDefault();
  const what = drag, { to } = dropPlace(e.clientY);
  drag = null; mark(); dropped(what, to).finally(side);
});
document.addEventListener('dragend', endDrag);
// A row that was redrawn while being dragged never reports the end.
document.addEventListener('mousemove', (e) => { if (!e.buttons) endDrag(); });

async function side() {
  const box = $('#side');
  document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  if (tab !== 'lyrics' || !state.id) $('#lyr-tools').replaceChildren();
  if (tab === 'queue') {
    lyricsFor = '';
    if (drag) return; // redrawing would pull the rows from under the pointer
    if (!queue.items.length) return box.replaceChildren(empty(tx('Очередь пуста'), tx('Включи любой трек, и здесь появится продолжение.')));
    const y = box.scrollTop;
    box.replaceChildren(...queue.items.map(queueRow));
    // After an edit by hand the list stays where the user left it.
    if (queueEdited) { queueEdited = false; box.scrollTop = y; }
    else box.children[queue.at]?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (!state.id) return box.replaceChildren(empty(tx('Текста нет'), tx('Сначала включи трек.')));
  if (lyricsFor === state.id) return;
  delete box.dataset.part;
  lyricsFor = state.id;
  showLyrics(box);
}

/* ---------- lyrics ---------- */
// LRCLIB is an open lyrics database with timed lines; YouTube Music is the second source.
const lyricCache = new Map();
const bare = (t) => t.toLowerCase().replace(/ё/g, 'е')
  .replace(/[([{][^)\]}]*[)\]}]/g, ' ').replace(/\b(feat|ft|prod)\b\.?.*$/, ' ')
  .replace(/\b(official|music|lyrics?|video|audio|visualizer|sped up|speed up|slowed( down)?|reverb|nightcore|hd|4k)\b/g, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const parseLrc = (text) => (text || '').split('\n').flatMap((row) => {
  const words = row.replace(/\[[^\]]*\]/g, '').trim();
  return [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => ({ t: m[1] * 60 + +m[2], text: words }));
}).sort((a, b) => a.t - b.t);
async function lrclib(path, query, again = true) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(`https://lrclib.net/api/${path}?` + new URLSearchParams(query), { signal: stop.signal });
    if (r.status === 404) return null;
    if (r.ok) return await r.json();
    if (r.status !== 429 || !again) throw new Error('LRCLIB ' + r.status);
    // Too many requests: the service says how long to wait.
    await new Promise((ok) => setTimeout(ok, Math.min(20, +r.headers.get('retry-after') || 5) * 1000));
  } finally { clearTimeout(timer); }
  return lrclib(path, query, false);
}
// Channels are not artists: "AdeleVEVO", "Rammstein Official", "Queen - Topic".
const performer = (a) => bare(a.replace(/vevo\b/i, '').replace(/\s-\sTopic$/i, ''));
// Remixes are mostly uploaded by whoever remade them, so the database knows the song under
// another name. Words like these are taken off only for that second search: "AIRTEL PHONK"
// must not turn into "airtel" for the ordinary one.
const REMADE = /re-?mix|ремикс|hard ?tekk|\btekk\b|bootleg|mash-?up|\bflip\b|\bedit\b|best part|extended|club mix|[([][^\])]*(phonk|funk|cover|кавер)[^\])]*[\])]/i;
const PACED = /sped|speed up|slowed|nightcore/i;
const songName = (title) => bare(title.replace(/\b(re-?mix|hard ?tekk|tekk|bootleg|mash-?up|best part|tik-?tok|extended|club mix)\b|(?<!\p{L})(ремикс|кавер)(?!\p{L})/giu, ' ').replace(/(?<=\S)\s+(edit|flip)\s*$/i, ''));
// Uploaders add their own tails after a bar, and tags.
// "Song - Slowed — Artist": how the song was changed is not one of its names.
const PACE_TAIL = /\s[-–—]\s(?:(?:super|ultra)\s+)?(?:slowed|sped up|speed up)(?:\s*(?:\+|&|and)\s*reverb(?:ed)?)?(?=\s[-–—]\s|$)/gi;
const untail = (title) => title.split(/\s(?:\||\/\/)\s/)[0].replace(/#\S+/g, ' ').replace(PACE_TAIL, '').trim();
// "Song - DJ Someone Remix" names the song first; "Artist - Song" names it second.
function songPart(title) {
  const parts = untail(title).split(/\s[-–—]\s/);
  if (parts.length < 2) return parts[0];
  const rest = parts.slice(1).join(' ');
  return parts.length === 2 && REMADE.test(parts[1]) && !/[([]/.test(parts[1]) ? parts[0] : rest;
}
const plainOf = (x) => x.plainLyrics || parseLrc(x.syncedLyrics).map((l) => l.text).join('\n').trim();
// Several songs can share a name. Put first the artist the upload itself mentions, then the
// song most people have added.
async function otherArtists(track) {
  const want = songName(songPart(track.title));
  if (want.length < 4) return [];
  const found = (await lrclib('search', { track_name: want })) || [];
  const by = new Map();
  for (const x of found) {
    if (songName(x.trackName) !== want || !plainOf(x)) continue;
    const names = bare(x.artistName).split(' ');
    const key = names.slice(0, /^(the|dj|mc|lil)$/.test(names[0]) ? 2 : 1).join(' ');
    by.set(key, [...(by.get(key) || []), x]);
  }
  const hint = ' ' + bare(track.title.replace(/[([{\])}]/g, ' ')) + ' ';
  const named = (list) => (hint.includes(' ' + bare(list[0].artistName) + ' ') ? 1 : 0);
  return [...by.values()].sort((a, b) => named(b) - named(a) || b.length - a.length).slice(0, 8);
}
// Who might be singing and what the song might be called, the likeliest first.
function guesses(track) {
  // Many uploads are called "Artist - Title", often by a channel that is neither.
  const dash = untail(track.title).split(/\s[-–—]\s/), tries = [];
  const add = (who, want) => {
    for (const one of [who, who.split(/\s(?:x|х|vs\.?|&|and|и)\s|\s*[,;]\s*/i)[0]]) {
      const pair = [performer(one), want];
      if (pair[0] && pair[1] && !tries.some((t) => t[0] === pair[0] && t[1] === pair[1])) tries.push(pair);
    }
  };
  if (dash.length > 1) add(dash[0], songName(dash.slice(1).join(' ')));
  add(track.artist, bare(untail(track.title)) || track.title);
  add(track.artist, songName(songPart(track.title)));
  // And the other way round: "Title - Artist".
  if (dash.length === 2) add(dash[1], songName(dash[0]));
  return tries;
}
async function openLyrics(track) {
  const tries = guesses(track);
  let fits = [];
  for (const [who, want] of tries) {
    const found = (await lrclib('search', { track_name: want, artist_name: who })) || [];
    fits = found.filter((x) => {
      const by = bare(x.artistName), name = bare(x.trackName);
      return (name === want || name.startsWith(want + ' ') || name.endsWith(' ' + want)) && (by.includes(who) || by && who.includes(by));
    });
    if (fits.length) break;
  }
  const remade = REMADE.test(track.title), changed = PACED.test(track.title);
  if (track.pick || !fits.length && (remade || changed || track.guess)) {
    const groups = await otherArtists(track);
    if (groups.length) {
      const all = groups.flat(), mine = all.find((x) => x.id === track.pick);
      const list = mine ? groups.find((g) => g.includes(mine)) : groups[0];
      const head = mine || list[0];
      const source = tx('LRCLIB, возможно это {0} — {1}', head.artistName, head.trackName);
      const choices = groups.map((g) => ({ id: g[0].id, label: `${g[0].artistName} — ${g[0].trackName}`, on: g === list }));
      // A pure change of speed keeps the lines in order; anything remade does not.
      // Several songs of this name and nothing to tell them apart: lit lines of the wrong one would mislead.
      const sure = mine || groups.length === 1 && !track.guess;
      const timed = sure && !remade && changed && list.map((x) => ({ x, lines: parseLrc(x.syncedLyrics) }))
        .filter((c) => c.lines.length > 3).sort((a, b) => Math.abs(a.x.duration - track.dur) - Math.abs(b.x.duration - track.dur))[0];
      const pace = timed ? track.dur / timed.x.duration : 0;
      if (pace > 0.55 && pace < 1.8) return { lines: timed.lines.map((l) => ({ ...l, t: l.t * pace })), source: source + tx(', время подогнано'), choices };
      return { text: plainOf(list.find(plainOf)), source: source + tx('. Без подсветки: это переделанная версия'), choices };
    }
  }
  const off = (x) => Math.abs(x.duration - track.dur);
  // Inside a mix a song starts where the list says and may be cut short: light the lines
  // only when its length is near that of the whole song.
  if (track.part) {
    const whole = fits.map((x) => ({ x, lines: parseLrc(x.syncedLyrics) })).filter((c) => c.lines.length > 3).sort((a, b) => off(a.x) - off(b.x))[0];
    if (whole && !changed && !remade && off(whole.x) <= 20) return { lines: whole.lines, source: 'LRCLIB' };
    const text = fits.map(plainOf).find(Boolean);
    return text ? { text, source: 'LRCLIB' } : null;
  }
  // Anyone can add entries: drop those whose lines run past their own song, and of several
  // that fit take the one most others agree with about where the singing starts.
  const good = fits.map((x) => ({ x, lines: parseLrc(x.syncedLyrics) })).filter(({ x, lines }) => lines.length > 3 && lines.at(-1).t <= x.duration + 3);
  const close = good.filter(({ x }) => off(x) <= 4), starts = close.map((c) => c.lines[0].t).sort((a, b) => a - b), usual = starts[starts.length >> 1];
  const best = close.sort((a, b) => Math.abs(a.lines[0].t - usual) - Math.abs(b.lines[0].t - usual) || off(a.x) - off(b.x))[0];
  if (best) return { lines: best.lines, source: 'LRCLIB' };
  // A sped-up or slowed version runs through the same lines at another pace.
  const slow = changed && !remade && good.sort((a, b) => off(a.x) - off(b.x))[0], pace = slow ? track.dur / slow.x.duration : 0;
  if (pace > 0.55 && pace < 1.8) return { lines: slow.lines.map((l) => ({ ...l, t: l.t * pace })), source: tx('LRCLIB, время подогнано под эту версию') };
  const plain = fits.find((x) => x.plainLyrics)?.plainLyrics;
  return plain ? { text: plain, source: 'LRCLIB' } : null;
}
// The same song as YouTube Music itself has it: for remixes and songs inside mixes,
// where the upload that plays has no words of its own.
async function originalLyrics(track) {
  for (const [who, want] of guesses(track).slice(0, 3)) {
    const found = await ask('search', { query: `${who} ${want}`, params: FILTERS[1][1] });
    const hit = found.sections.flatMap((s) => s.items).find((i) => {
      const by = bare(i.sub || '');
      return i.play?.videoId && songName(i.title) === want && who.split(' ').some((w) => w.length > 2 && by.includes(w));
    });
    if (!hit) continue;
    const words = await ask('lyrics', { videoId: hit.play.videoId });
    return words && { text: words.text, source: tx('YouTube Music, оригинал: {0}', hit.title) };
  }
  return null;
}
// Every place in turn, the surest first. A part of a mix has no video of its own.
async function findLyrics(track) {
  let failed = false;
  const quiet = (job) => job.catch(() => { failed = true; return null; });
  const open = prefs.openLyrics ? await quiet(openLyrics(track)) : null;
  if (open?.lines || track.pick && open) return { found: open };
  const own = track.part || track.local || track.spotify ? null : await quiet(ask('lyrics', { videoId: track.videoId }));
  let found = own || open || await quiet(originalLyrics(track));
  // Last, the same title under any artist, marked as a guess.
  // Not for a song of a mix that names its artist: another artist's words would mislead.
  if (!found && prefs.openLyrics && !(track.part && /\s[-–—]\s/.test(track.title))) found = await quiet(openLyrics({ ...track, guess: true }));
  return { found, failed };
}
function getLyrics(part) {
  const id = part.key;
  if (!lyricCache.has(id)) {
    const artist = state.links?.find((l) => l.page)?.text || (state.sub || '').split(/,| & | • /)[0];
    const track = part.entry ? { title: part.entry.name, artist: '', dur: part.entry.dur, part: true, pick: prefs.lyricPick?.[id] }
      : { videoId: state.id, local: state.local, spotify: state.spotify, title: state.local ? state.title.replace(/\s*[([](?:tv|cut|short|full|game|movie)\s?(?:size|ver|edit|version)[^)\]]*[)\]]/gi, '') : state.title, artist, dur: state.dur, pick: prefs.lyricPick?.[id] };
    const job = findLyrics(track).then(({ found, failed }) => {
      if (failed && !found) lyricCache.delete(id); // busy or offline: ask again next time
      return found;
    });
    lyricCache.set(id, job);
    if (lyricCache.size > 60) lyricCache.delete(lyricCache.keys().next().value);
    job.then((l) => l || lyricCache.delete(id), () => lyricCache.delete(id));
  }
  return lyricCache.get(id);
}
/* ---------- which song of a long mix ---------- */
const lists = new Map();
let chosen = {}; // picked by hand in a list without times
const LONG = 8 * 60;
async function listFor(id, length) {
  if (length < LONG || /^(osu|spotify):/.test(id)) return [];
  if (!lists.has(id)) {
    const about = await ask('description', { videoId: id }).catch(() => null);
    if (about == null) return [];
    lists.set(id, tracklist(about, length));
    if (lists.size > 40) lists.delete(lists.keys().next().value);
  }
  return lists.get(id);
}
// What the lyrics are for right now: the whole track, or one song of its list.
function partNow(id) {
  const list = lists.get(id);
  if (!list?.length) return { key: id };
  const n = list[0].start === null ? chosen[id] : Math.max(-1, list.findLastIndex((e) => e.start <= now() + 0.5));
  return { key: n >= 0 ? `${id}#${n}` : id, n, entry: list[n], list };
}
// The mix has moved on to its next song: both views follow.
function followParts() {
  if (!state.id || state.ad || !lists.get(state.id)?.length) return;
  const key = partNow(state.id).key;
  if (tab === 'lyrics' && $('#side').dataset.part && $('#side').dataset.part !== key) showLyrics($('#side'));
  if (staged && $('#s-lyrics').dataset.part && $('#s-lyrics').dataset.part !== key) showLyrics($('#s-lyrics'));
}
function partPicker(box, id, part) {
  if (!part.list) return null;
  const timed = part.list[0].start !== null;
  return h('select', { class: 'pick part', 'aria-label': tx('Трек из сборника'), onchange: (e) => {
    const n = +e.target.value;
    if (timed) seekTo(part.list[n].start); else chosen[id] = n;
    showLyrics(box);
  } }, !timed && part.n === undefined && h('option', { value: '', selected: true, disabled: true }, tx('Выбери трек из сборника')),
  part.list.map((e, n) => h('option', { value: n, selected: n === part.n }, (timed ? time(e.start) + ' ' : '') + e.name)));
}
const lyricViews = new Set();
/* ---------- translation of the lyrics ---------- */
// Google's public endpoint: free and without a key, but not an official service.
const TRANSLATE = 'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=';
let translating = false;
// One translation per line, in step with the originals; `same` when there is nothing to translate.
async function translate(lines, to) {
  const words = lines.map((l) => l.replace(/^♪+$/, '').trim()), out = words.map(() => ''), parts = [];
  words.forEach((w, i) => {
    if (!w) return;
    const last = parts.at(-1);
    if (last && last.size + w.length < 1500) { last.at.push(i); last.size += w.length + 1; } else parts.push({ at: [i], size: w.length });
  });
  let same = true;
  for (const part of parts) {
    const r = await fetch(TRANSLATE + (to === 'zh' ? 'zh-CN' : to), { method: 'POST', body: new URLSearchParams({ q: part.at.map((i) => words[i]).join('\n') }) });
    if (!r.ok) throw new Error('translate ' + r.status);
    const [text, from] = (await r.json())[0], got = text.split('\n');
    // A line lost or added would put every translation under the wrong original.
    if (got.length !== part.at.length) throw new Error('translate: lines');
    if (!String(from).startsWith(to)) same = false;
    part.at.forEach((i, n) => { if (got[n].trim().toLowerCase() !== words[i].toLowerCase()) out[i] = got[n].trim(); });
  }
  return same ? { same } : { lines: out };
}
// Draw both views again, or the other one stops following the song.
function redrawLyrics(box) {
  lyricsFor = ''; delete $('#s-lyrics').dataset.track;
  if (tab === 'lyrics') side();
  if (box !== $('#side')) showLyrics(box);
}
const tool = (name, title, on, act) => h('button', { class: 'tool' + (on ? ' on' : ''), title, 'aria-label': title, 'aria-pressed': on === null ? null : String(on), onclick: act }, icon(name));
// Translation and transcription, when there are words to work on. In the side panel they sit
// beside the "Текст" tab, with the way into karaoke; on the whole window, above the lines.
function lyricTools(box, texts) {
  const side = box === $('#side');
  const found = [
    texts && tool('translate', translating ? tx('Убрать перевод') : tx('Перевод'), translating, () => { translating = !translating; redrawLyrics(box); }),
    texts?.some((t) => FOREIGN.test(t)) && tool('latin', prefs.roman ? tx('Убрать транскрипцию') : tx('Латинская транскрипция'), !!prefs.roman, () => { prefs.roman = !prefs.roman; save(); redrawLyrics(box); }),
    side && tool('mic', tx('Караоке: петь на всё окно'), null, () => { stage(true); startSinging(); }),
  ].filter(Boolean);
  if (side) $('#lyr-tools').replaceChildren(...found);
  return found;
}

/* ---------- latin transcription ---------- */
// A letter that is neither Latin nor Cyrillic.
const FOREIGN = /(?![\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Common}\p{Script=Inherited}])\p{L}/u;
const ROMAN = 'https://clients5.google.com/translate_a/single?client=dict-chrome-ex&sl=auto&tl=en&dt=rm';
// One transcription per line that needs it. Google joins lines, so a mark keeps them apart.
async function romanize(lines) {
  const out = lines.map(() => ''), parts = [];
  lines.forEach((line, i) => {
    if (!FOREIGN.test(line)) return;
    const last = parts.at(-1);
    if (last && last.size + line.length < 1200) { last.at.push(i); last.size += line.length + 3; } else parts.push({ at: [i], size: line.length });
  });
  for (const part of parts) {
    const r = await fetch(ROMAN, { method: 'POST', body: new URLSearchParams({ q: part.at.map((i) => lines[i].replaceAll('¶', ' ').trim()).join(' ¶ ') }) });
    if (!r.ok) throw new Error('romanize ' + r.status);
    const got = (await r.json())[0].map((x) => x?.[3]).filter(Boolean).join(' ').split('¶');
    if (got.length !== part.at.length) throw new Error('romanize: lines');
    part.at.forEach((i, n) => { out[i] = got[n].trim(); });
  }
  return out;
}
// The transcription stands right under the original, above the translation.
function addRoman(box, id, lyrics, texts, rows, note) {
  lyrics.rm ||= romanize(texts);
  note.textContent = tx('Записываю латиницей…');
  lyrics.rm.then((done) => {
    if (box.dataset.track !== id || !prefs.roman) return;
    note.textContent = done.some(Boolean) ? tx('Транскрипция от Google: эти строки уходят туда, только когда она включена') : '';
    done.forEach((line, i) => line && rows[i].insertBefore(h('span', { class: 'rm' }, line), rows[i].querySelector('.tr')));
  }, () => {
    delete lyrics.rm; // try again next time
    if (box.dataset.track !== id) return;
    note.textContent = tx('Транскрипция сейчас недоступна');
    toast('Транскрипция сейчас недоступна');
  });
}
// Puts the translation under each line; the original stays.
function addTranslation(box, id, lyrics, texts, rows, note) {
  const to = I18N.lang;
  lyrics.tr ||= {};
  lyrics.tr[to] ||= translate(texts, to);
  note.textContent = tx('Перевожу…');
  lyrics.tr[to].then((done) => {
    if (box.dataset.track !== id || !translating) return;
    note.textContent = done.same ? tx('Текст уже на этом языке') : tx('Переводит Google: текст песни уходит туда, только когда перевод включён');
    if (done.same) toast('Текст уже на этом языке'); // the note may be scrolled out of sight
    done.lines?.forEach((line, i) => line && rows[i].append(h('span', { class: 'tr' }, line)));
  }, () => {
    delete lyrics.tr[to]; // try again next time
    if (box.dataset.track !== id) return;
    note.textContent = tx('Перевод сейчас недоступен');
    toast('Перевод сейчас недоступен');
  });
}
async function showLyrics(box) {
  const id = box.dataset.track = state.id;
  lyricTools(box); // the last song's buttons must not stay
  // The length is needed to pick the right version and arrives a moment after the title.
  for (let n = 0; n < 30 && state.id === id && (!state.dur || state.ad); n++) {
    if (!n) box.replaceChildren(empty(state.ad ? tx('Текст появится после рекламы') : tx('Ищу текст'), ''));
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (box.dataset.track !== id || state.id !== id) return;
  box.replaceChildren(empty(tx('Ищу текст'), ''));
  await listFor(id, state.dur);
  if (box.dataset.track !== id || state.id !== id) return;
  const part = partNow(id), key = box.dataset.part = part.key;
  const picker = partPicker(box, id, part);
  // A list without times and nothing picked yet: there is no telling which song this is.
  if (part.list && part.n === undefined) {
    lyricViews.forEach((v) => v.box === box && lyricViews.delete(v));
    return box.replaceChildren(h('div', { class: 'lyr' }, picker));
  }
  const l = await getLyrics(part).catch(() => null);
  if (box.dataset.track !== id || box.dataset.part !== key) return;
  lyricViews.forEach((v) => v.box === box && lyricViews.delete(v));
  if (!l) return box.replaceChildren(...[picker && h('div', { class: 'lyr' }, picker), empty(tx('Текста нет'), tx('Не нашёл текст для этого трека.'))].filter(Boolean));
  const foot = h('div', { class: 's' }, l.lines ? tx('Источник: ') + l.source : (l.source || '').replace(/^(?=LRCLIB)/, tx('Источник: ')));
  // Another song of the same name may be the right one; remember which for this track.
  const other = l.choices?.length > 1 && h('select', { class: 'pick', 'aria-label': tx('Другой текст'), onchange: (e) => {
    prefs.lyricPick = Object.fromEntries([...Object.entries({ ...prefs.lyricPick, [key]: +e.target.value })].slice(-200));
    save(); lyricCache.delete(key); showLyrics(box);
  } }, l.choices.map((c) => h('option', { value: c.id, selected: c.on }, c.label)));
  if (other) foot.append(h('div', {}, tx('Другой текст: '), other));
  const note = h('div', { class: 's' }), latinNote = h('div', { class: 's' });
  const words = l.lines ? l.lines.map((x) => x.text || '') : l.text.split('\n');
  const buttons = lyricTools(box, words), own = box !== $('#side') && h('div', { class: 'tools' }, buttons);
  const bar = (own || picker) && h('div', { class: 'tr-bar' }, own, picker);
  if (!l.lines) {
    const plain = words.map((x) => h('div', {}, x || ' '));
    box.replaceChildren(h('div', { class: 'lyr plain' }, ...[bar, latinNote, note, ...plain, foot].filter(Boolean)));
    if (prefs.roman) addRoman(box, id, l, words, plain, latinNote);
    if (translating) addTranslation(box, id, l, words, plain, note);
    return;
  }
  const shift = (by) => { prefs.lyricShift = { ...prefs.lyricShift, [key]: (prefs.lyricShift?.[key] || 0) + by }; save(); showLyrics(box); };
  foot.append(h('div', {}, h('button', { class: 'pill', onclick: () => shift(-1) }, tx('−1 с')), h('button', { class: 'pill', onclick: () => shift(1) }, tx('+1 с'))));
  // In a mix the lines count from where the song starts.
  const moved = (prefs.lyricShift?.[key] || 0) + (part.entry?.start || 0);
  if (moved) l.lines = (l.base ||= l.lines).map((x) => ({ ...x, t: Math.max(0, x.t + moved) }));
  else if (l.base) l.lines = l.base;
  const rows = l.lines.map((x) => h('button', { class: 'line', onclick: () => seekTo(x.t) }, x.text || '♪'));
  box.replaceChildren(h('div', { class: 'lyr timed' }, ...[bar, latinNote, note, ...rows, foot].filter(Boolean)));
  if (prefs.roman) addRoman(box, id, l, words, rows, latinNote);
  if (translating) addTranslation(box, id, l, words, rows, note);
  const view = { box, rows, lines: l.lines, at: -2, free: 0 };
  for (const e of ['wheel', 'pointerdown']) box.addEventListener(e, () => { view.free = Date.now() + 4000; }, { passive: true });
  lyricViews.add(view); followLyrics(now(), true);
}
function followLyrics(t, jump) {
  for (const v of lyricViews) {
    if (!v.rows[0]?.isConnected) { lyricViews.delete(v); continue; }
    if (v.box.dataset.track !== state.id || state.ad) continue;
    const at = v.lines.findLastIndex((l) => l.t <= t + 0.25);
    if (at === v.at) continue;
    v.rows[v.at]?.classList.remove('on'); v.at = at; v.rows[at]?.classList.add('on');
    if (at >= 0 && Date.now() > v.free) {
      const row = v.rows[at], top = row.getBoundingClientRect().top - v.box.getBoundingClientRect().top + v.box.scrollTop;
      v.box.scrollTo({ top: top - v.box.clientHeight * 0.38, behavior: jump ? 'auto' : 'smooth' });
    }
  }
}

/* ---------- singing along ---------- */
// volume: 1 is as recorded; echo: 0 to 1; speakers: the sound does not go to headphones.
const VOICE = { volume: 1, echo: 0.3, device: '', speakers: false, mute: true };
prefs.voice = { ...VOICE, ...prefs.voice };
let singing = null, singBusy = false;
// The note in a piece of sound, as a MIDI number with fractions, or null for speech noise and
// silence. YIN: finds the delay after which the wave repeats itself best.
function notePitch(wave, rate) {
  let loud = 0;
  for (const v of wave) loud += v * v;
  if (Math.sqrt(loud / wave.length) < 0.004) return null;
  const step = rate > 30000 ? 2 : 1, r = rate / step, n = Math.floor(wave.length / step), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = step === 2 ? (wave[2 * i] + wave[2 * i + 1]) / 2 : wave[i];
  const long = Math.min(Math.floor(r / 75), n >> 1), short = Math.floor(r / 1050), span = n - long, d = new Float32Array(long + 1);
  let sum = 0;
  d[0] = 1;
  for (let t = 1; t <= long; t++) {
    let e = 0;
    for (let i = 0; i < span; i++) { const k = x[i] - x[i + t]; e += k * k; }
    sum += e; d[t] = sum ? (e * t) / sum : 1;
  }
  for (let t = Math.max(2, short); t < long; t++) {
    if (d[t] > 0.16) continue;
    while (t + 1 < long && d[t + 1] < d[t]) t++;
    const a = d[t - 1], b = d[t], c = d[t + 1], fine = t + (a - c) / (2 * (a - 2 * b + c) || 1);
    return 69 + 12 * Math.log2(r / fine / 440);
  }
  return null;
}
function buildVoice(stream) {
  const ctx = new AudioContext({ latencyHint: 0 }), v = { ctx, stream };
  const gain = (x) => { const n = ctx.createGain(); n.gain.value = x; return n; };
  const line = (...nodes) => nodes.reduce((a, b) => (a.connect(b), b));
  const low = ctx.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 95; // hum and breath
  const even = ctx.createDynamicsCompressor();
  even.threshold.value = -26; even.ratio.value = 3; even.attack.value = 0.004; even.release.value = 0.2;
  v.volume = gain(0);
  const end = gain(1), limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -4; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.1;
  const input = ctx.createMediaStreamSource(stream);
  v.raw = ctx.createAnalyser(); v.raw.fftSize = 8192; input.connect(v.raw); // the microphone itself, before any slider
  line(input, low, even, v.volume, end, limit, gain(0.8), ctx.destination);
  // Two quiet repeats that get darker, like a small stage.
  v.echo = gain(0);
  const wait = ctx.createDelay(1), back = gain(0.34), dark = ctx.createBiquadFilter();
  wait.delayTime.value = 0.21; dark.type = 'lowpass'; dark.frequency.value = 3200;
  line(v.volume, v.echo, wait, dark, end); line(dark, back, wait);
  return v;
}
function tuneVoice() {
  if (!singing) return;
  const { ctx, volume, echo } = singing;
  volume.gain.setTargetAtTime(prefs.voice.volume, ctx.currentTime, 0.02);
  echo.gain.setTargetAtTime(prefs.voice.echo * 0.7, ctx.currentTime, 0.02);
}
async function startSinging() {
  if (singBusy) return;
  if (spot.on) return toast(tx('Караоке со Spotify не работает: его звук защищён'));
  singBusy = true; stopSinging(true);
  try {
    const { device, speakers } = prefs.voice;
    // Cleaning adds delay and eats singing, so only without headphones, where it stops the howling.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: {
      ...(device ? { deviceId: { ideal: device } } : {}), channelCount: 1,
      echoCancellation: speakers, noiseSuppression: speakers, autoGainControl: false,
    } });
    if (!staged) return stream.getTracks().forEach((t) => t.stop()); // left the screen meanwhile
    singing = buildVoice(stream);
    stream.getAudioTracks()[0].onended = () => { stopSinging(); toast(tx('Микрофон отключился')); };
    await singing.ctx.resume();
    singing.inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications');
    resetScore(); tuneVoice(); sendSound();
  } catch (e) {
    toast({ NotAllowedError: tx('Windows не даёт микрофон: Параметры → Конфиденциальность → Микрофон'), NotFoundError: tx('Микрофон не найден'), NotReadableError: tx('Микрофон занят другой программой') }[e.name] || tx('Микрофон не включился: ') + e.message);
  } finally { singBusy = false; paintSing(); }
}
function stopSinging(quiet) {
  if (!singing) return;
  if (!quiet) { const r = scoreText(); if (r) toast(r); }
  singing.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  singing.ctx.close(); clearInterval(singing.timer); singing = null;
  sendSound(); if (!quiet) paintSing();
}
function paintSing() {
  const box = $('#sing'), on = !!singing;
  box.classList.toggle('on', on); $('#stage').classList.toggle('singing', on);
  const main = h('button', { class: 'pill' + (on ? ' main' : ''), 'aria-pressed': String(on), onclick: () => (on ? stopSinging() : startSinging()) }, icon('mic'), on ? tx('Закончить') : tx('Петь'));
  if (!on) return box.replaceChildren(main);
  const set = (change) => { prefs.voice = { ...prefs.voice, ...change }; save(); };
  const slide = (k, name, max) => {
    const input = h('input', { type: 'range', min: 0, max, value: Math.round(prefs.voice[k] * 100), 'aria-label': name });
    fill(input); input.addEventListener('input', () => { fill(input); set({ [k]: +input.value / 100 }); tuneVoice(); });
    return h('label', {}, h('span', {}, name), input);
  };
  const check = (k, name, then) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: prefs.voice[k], onchange: (e) => { set({ [k]: e.target.checked }); then(); } }), name);
  const pick = h('select', { 'aria-label': tx('Микрофон'), onchange: (e) => { set({ device: e.target.value }); startSinging(); } },
    singing.inputs.map((d) => h('option', { value: d.deviceId, selected: d.deviceId === singing.stream.getAudioTracks()[0].getSettings().deviceId }, d.label || tx('Микрофон'))));
  const level = h('i', {});
  const delay = Math.round(((singing.ctx.baseLatency || 0) + (singing.ctx.outputLatency || 0)) * 1000);
  const graph = h('canvas', { class: 'notes', 'aria-hidden': 'true' }), verdict = h('b', {}), tally = h('span', { class: 's' }), hint = h('div', { class: 'hint', hidden: true });
  box.replaceChildren(graph, h('div', { class: 'verdict' }, verdict, tally), h('div', { class: 'row1' }, main, h('div', { class: 'level', title: tx('Уровень микрофона') }, level)), hint,
    slide('volume', tx('Голос'), 250), slide('echo', tx('Эхо'), 100), pick,
    check('mute', tx('Убрать голос из песни'), sendSound), check('speakers', tx('Я без наушников'), startSinging),
    h('p', { class: 's' }, prefs.voice.speakers ? tx('Чистим звук от свиста, поэтому голос чуть запаздывает.') : tx('Надень наушники: с колонками микрофон начнёт свистеть.'), delay > 70 ? tx(' Задержка вывода около {0} мс, с проводными наушниками будет меньше.', delay) : ''));
  clearInterval(singing.timer);
  Object.assign(singing, { graph, verdict, tally, hint, level, shown: 0, quiet: Date.now() });
  singing.timer = setInterval(listen, 80);
  listen();
}
/* ---------- singing: is it the right note, at the right time? ---------- */
const NOTES = [tx('До'), tx('До♯'), tx('Ре'), tx('Ре♯'), tx('Ми'), tx('Фа'), tx('Фа♯'), tx('Соль'), tx('Соль♯'), tx('Ля'), tx('Ля♯'), tx('Си')];
let score = null, tune = []; // tune: what the song seemed to sing in the last half second
function resetScore() {
  tune = [];
  score = { track: state.id, hits: 0, judged: 0, lines: new Map(), trail: [] };
  document.querySelectorAll('.line').forEach((r) => r.classList.remove('sang', 'partly', 'missed'));
}
function onMelody(guess) { if (guess) tune.push({ at: performance.now(), ...guess }); }
// Distance to the nearest octave of a note, -6 to 6: men and women sing the same tune apart.
const away = (a, b) => ((((a - b) % 12) + 18) % 12) - 6;
function activeLine(t) {
  const v = [...lyricViews].find((x) => x.box.id === 's-lyrics');
  if (!v) return null;
  const at = v.lines.findLastIndex((l) => l.t <= t + 0.2), l = v.lines[at];
  if (!l?.text) return { v, at: -1 };
  // A line is sung for about as long as its words take, not until the next one starts.
  const end = Math.min(v.lines[at + 1]?.t ?? Infinity, l.t + 1.2 + l.text.split(/\s+/).length * 0.5);
  return { v, at: t <= end ? at : -1 };
}
function listen() {
  const me = singing;
  if (!me) return;
  if (score.track !== state.id) resetScore();
  const data = me.data ||= new Float32Array(me.raw.fftSize), clock = performance.now();
  me.raw.getFloatTimeDomainData(data);
  let top = 0;
  for (const x of data) top = Math.max(top, Math.abs(x));
  me.shown = Math.max(Math.sqrt(top), me.shown * 0.8);
  me.level.style.width = Math.min(100, me.shown * 110) + '%';

  // A voice is what stands out from the room's own noise.
  me.noise = Math.min(top, (me.noise ?? top) * 1.01 + 0.00002);
  const loud = top > Math.max(0.012, me.noise * 3);
  if (top > 0.002) { me.quiet = Date.now(); me.hint.hidden = true; }
  else if (Date.now() - me.quiet > 3000 && me.hint.hidden) {
    me.hint.hidden = false;
    me.hint.replaceChildren(top ? tx('Микрофон почти не слышно.') : tx('Микрофон отдаёт полную тишину. Проверь кнопку отключения на гарнитуре.'), h('button', { class: 'pill', onclick: findMic }, tx('Найти мой микрофон')));
  }

  if (state.playing && !state.ad) forPlayer({ cmd: 'melody' });
  tune = tune.filter((g) => clock - g.at < 480);
  const mine = loud ? notePitch(data.subarray(data.length - 2048), me.ctx.sampleRate) : null;
  const song = tune.at(-1), t = now(), line = activeLine(t), inLine = !line || line.at >= 0;
  const sureOf = tune.filter((g) => g.sure >= (line ? 0.3 : 0.55));
  let verdict = null;
  if (state.playing && !state.ad && inLine && mine !== null && sureOf.length) {
    const gaps = sureOf.flatMap((g) => [g.note, ...g.also].map((n) => away(mine, n))), near = gaps.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
    verdict = Math.abs(near) <= 0.8 ? 'hit' : away(mine, sureOf.at(-1).note) > 0 ? 'high' : 'low';
    score.judged++; if (verdict === 'hit') score.hits++;
  }
  if (line && line.at >= 0 && state.playing) {
    const l = score.lines.get(line.at) || { all: 0, sung: 0, done: false };
    l.all++; if (loud) l.sung++;
    score.lines.set(line.at, l);
  }
  for (const [at, l] of score.lines) if (!l.done && at !== line?.at) {
    l.done = true; l.part = l.sung / l.all;
    line?.v.rows[at]?.classList.add(l.part >= 0.45 ? 'sang' : l.part >= 0.18 ? 'partly' : 'missed');
  }
  const mean = song && song.sure >= 0.3 && inLine ? song.note : null;
  score.trail.push({ at: clock, song: mean, mine, verdict });
  score.trail = score.trail.filter((p) => clock - p.at < 6000);
  const name = mine === null ? '' : NOTES[((Math.round(mine) % 12) + 12) % 12];
  me.verdict.textContent = verdict === 'hit' ? tx('{0}: попал', name) : verdict === 'high' ? tx('{0}: возьми ниже', name) : verdict === 'low' ? tx('{0}: возьми выше', name) : name || (line && line.at < 0 ? tx('Пауза') : tx('Пой'));
  me.verdict.className = verdict === 'hit' ? 'good' : verdict ? 'bad' : '';
  me.tally.textContent = scoreText();
  drawNotes(me.graph, clock);
}
function scoreText() {
  if (!score) return '';
  const done = [...score.lines.values()].filter((l) => l.done), sung = done.filter((l) => l.part >= 0.45).length;
  return [score.judged > 12 && tx('Ноты {0}%', Math.round((score.hits / score.judged) * 100)), done.length && tx('Строки {0} из {1}', sung, done.length)].filter(Boolean).join(' · ');
}
function drawNotes(canvas, clock) {
  const W = canvas.clientWidth, H = canvas.clientHeight, x = canvas.getContext('2d'), dpr = devicePixelRatio;
  if (!W) return;
  if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
  const css = getComputedStyle(document.documentElement), ink = (k) => css.getPropertyValue(k).trim(), known = score.trail.filter((p) => p.song !== null || p.mine !== null);
  const sorted = known.map((p) => p.song ?? p.mine).sort((a, b) => a - b), goal = sorted.length ? sorted[sorted.length >> 1] : 60;
  score.centre = score.centre === undefined ? goal : score.centre + (goal - score.centre) * 0.06;
  const y = (n) => H / 2 - ((n - score.centre) / 9) * (H / 2 - 6), px = (at) => W - 8 - ((clock - at) / 6000) * (W - 8);
  x.strokeStyle = ink('--line'); x.lineWidth = 1;
  for (let k = -8; k <= 8; k += 4) { x.beginPath(); x.moveTo(0, H / 2 + (k / 9) * (H / 2 - 6)); x.lineTo(W, H / 2 + (k / 9) * (H / 2 - 6)); x.stroke(); }
  const step = (80 / 6000) * W + 1.5;
  x.fillStyle = ink('--dim'); x.globalAlpha = 0.5;
  for (const p of score.trail) if (p.song !== null) x.fillRect(px(p.at) - step, y(p.song) - 5, step, 10);
  x.globalAlpha = 1;
  for (const p of score.trail) if (p.mine !== null) {
    // Shown in the song's octave, whichever one is really sung.
    const n = (p.song ?? score.centre) + away(p.mine, p.song ?? score.centre);
    x.fillStyle = p.verdict === 'hit' ? '#4fd18b' : p.verdict ? '#ff7a7f' : ink('--fg');
    x.beginPath(); x.arc(px(p.at) - step / 2, Math.max(4, Math.min(H - 4, y(n))), 3.2, 0, 7); x.fill();
  }
}
// Opens every microphone for three seconds and keeps the one that hears the most.
async function findMic() {
  if (!singing || singBusy) return;
  const inputs = singing.inputs.filter((d) => d.deviceId !== 'default'), ctx = new AudioContext();
  toast(tx('Скажи что-нибудь: слушаю все микрофоны'));
  const heard = await Promise.all(inputs.map(async (d) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: d.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ear = ctx.createAnalyser(), wave = new Float32Array(ear.fftSize = 4096); ctx.createMediaStreamSource(stream).connect(ear);
      let top = 0;
      for (let n = 0; n < 38; n++) { await new Promise((r) => setTimeout(r, 80)); ear.getFloatTimeDomainData(wave); top = Math.max(top, ...wave.map(Math.abs)); }
      stream.getTracks().forEach((t) => t.stop());
      return { d, top };
    } catch { return { d, top: 0 }; }
  }));
  ctx.close();
  const best = heard.sort((a, b) => b.top - a.top)[0];
  if (!singing) return;
  if (!best || best.top < 0.004) return toast(tx('Ни один микрофон ничего не услышал. Проверь, что он не выключен'));
  prefs.voice = { ...prefs.voice, device: best.d.deviceId }; save();
  await startSinging(); toast(tx('Нашёл: ') + (best.d.label || tx('микрофон')));
}

/* ---------- the track on the whole window ---------- */
let staged = false;
function stage(on) {
  staged = on; document.body.classList.toggle('stage', on); $('#stage').hidden = !on;
  $('#expand').classList.toggle('on', on); closePicker(); placeSpotify(); paintStage();
  if (on) paintSing(); else stopSinging(); // never listen on a screen that does not show it
}
function paintStage() {
  if (!staged) return;
  $('#s-title').textContent = state.ad ? tx('Реклама') : state.title || tx('Ничего не играет');
  $('#s-sub').textContent = state.sub || '';
  const pic = $('#s-art img'), url = state.art || '';
  if (pic.dataset.u !== url) {
    pic.dataset.u = url;
    url ? (pic.src = sized(url, 720)) : pic.removeAttribute('src');
    // Blurred once into a tiny picture: a live blur would be redone whenever a line moves.
    const back = $('#s-back').getContext('2d');
    back.clearRect(0, 0, 96, 60);
    if (url) {
      const i = new Image();
      i.onload = () => { if (pic.dataset.u === url) { back.filter = 'blur(5px) saturate(1.3)'; back.drawImage(i, -6, -24, 108, 108); } };
      i.src = sized(url, 120);
    }
  }
  const box = $('#s-lyrics');
  if (!state.id) box.replaceChildren(empty(tx('Включи трек'), tx('Здесь появятся обложка и текст.')));
  else if (box.dataset.track !== state.id) showLyrics(box);
}


/* ---------- window, official page ---------- */
let signingIn = false;
function site(on) {
  if (!on && signingIn && !logged) post({ op: 'reload' });
  signingIn = on && !logged; note(''); document.body.classList.toggle('site', on); $('#site-back').hidden = !on;
  post({ op: 'site', show: on });
  snow.sync(); placeSpotify();
}
function login() { site(true); post({ op: 'login' }); }
function note(text) { $('#site-note').textContent = text; }
// Where the official page has been, without addresses or anything typed: enough to see
// on which step a sign-in fails on somebody else's computer.
const started = Date.now(), visits = [];
function onVisit(m) {
  const line = `${((Date.now() - started) / 1000).toFixed(1)}s ${m.done ? 'done' : 'open'} ${m.url}`;
  visits.push(line); if (visits.length > 40) visits.shift();
  const u = (() => { try { return new URL(m.url); } catch { return null; } })();
  if (!u) return;
  if (/signin\/(v\d\/)?rejected|deniedsigninrejected/.test(u.pathname)) {
    note(tx('Google отказал во входе из встроенного окна. Нажми «Отчёт о входе» в настройках и пришли его'));
    post({ op: 'log', text: `${new Date().toISOString()} sign-in rejected at ${u.host}${u.pathname}` });
  } else if (/^consent\./.test(u.host)) {
    // Shown once in some countries; until it is answered YouTube Music does not load at all.
    if (m.done && !document.body.classList.contains('site')) { site(true); signingIn = false; consent = true; }
    note(tx('YouTube просит выбрать настройки cookies. Ответь, и клиент продолжит сам'));
  } else if (signingIn) note(u.host === 'accounts.google.com' ? tx('Это страница Google. Пароль видит только она') : '');
}
let consent = false;
const report = () => [`VeaMusic ${about.version || '?'}, WebView2 ${about.webview || '?'}`, navigator.userAgent, `ready ${ready}, logged ${logged}, online ${navigator.onLine}`, ...visits].join('\n');
setTimeout(() => {
  if (ready) return;
  toast(tx('YouTube Music не загрузился: проверь интернет или открой его страницу'));
  post({ op: 'log', text: `${new Date().toISOString()} not ready\n${report()}` });
}, 25000);
window.__vea = (m) => {
  if (m.type === 'reply') { const w = waiting.get(m.req); waiting.delete(m.req); if (w) m.error ? w.fail(new Error(m.error)) : w.ok(m.data); }
  else if (m.type === 'state') source() ? meanwhile(m) : onState(m);
  else if (m.type === 'spotify') spot.heard(m.state);
  else if (m.type === 'queue') { if (source()) return; queue = m; if (tab === 'queue') side(); }
  else if (m.type === 'vealo') { vealo = m.theme; applyTheme(); if (route?.themes) show(); }
  else if (m.type === 'engine') readEngine(m.wallpaper);
  else if (m.type === 'hotkey') DO[m.action]?.();
  else if (m.type === 'visit') onVisit(m);
  else if (m.type === 'about') { about = m; effects.sync(); $('#version')?.replaceWith(versionRow()); }
  else if (m.type === 'cover') toast(m.ok ? tx('Обложка сохранена в «Загрузки»') : tx('Не удалось скачать обложку'));
  else if (m.type === 'seek') { base = Math.max(0, Math.min((state.dur || 1) - 1, m.to)); stamp = performance.now(); tick(); send('seek', { to: base }); }
  else if (m.type === 'hidden') stopSinging();
  else if (m.type === 'mini') { miniOpen = m.open; $('[data-win=mini]').classList.toggle('on', m.open); if (route?.settings) show(); }
  else if (m.type === 'minipos') { prefs.miniX = m.x; prefs.miniY = m.y; clearTimeout(miniSave); miniSave = setTimeout(save, 400); }
  else if (m.type === 'minisize') { prefs.miniSize = m.size; save(); if (route?.settings) show(); }
  else if (m.type === 'miniontop') { prefs.miniOnTop = m.on; save(); if (route?.settings) show(); }
  else if (m.type === 'jump') send('jump', { index: m.index });
  else if (m.type === 'position') source()?.tell();
  else if (m.type === 'osu') onOsu(m);
  else if (m.type === 'discord') onDiscord(m.how);
  else if (m.type === 'volume') setVolume(+m.to || 0);
  else if (m.type === 'nodownload') toast(tx('Сейчас нечего скачивать'));
  else if (m.type === 'copied') toast(m.ok ? copiedText : tx('Не удалось скопировать'));
  else if (m.type === 'keys') { const was = taken.join(); if (!recording) taken = m.failed; if (route?.keys && !recording && was !== taken.join()) show(); }
  else if (m.type === 'melody') onMelody(m.guess);
  else if (m.type === 'spectrum') { bars = m.bars; drawEq?.(); }
  else if (m.type === 'focus') { focused = m.on; effects.focus(m.on); snow.window(m.on); }
  else if (m.type === 'ready') {
    const was = logged, first = !ready;
    ready = true; logged = m.logged; drawRail();
    if (prefs.volume != null) send('volume', { to: prefs.volume });
    sendSound();
    // The page was reloaded: whatever it had not answered yet is gone.
    if (m.fresh && !first) waiting.forEach((w) => w.again?.());
    backlog.splice(0).forEach((f) => f());
    if (consent) { consent = false; site(false); }
    if (signingIn && logged) { site(false); toast(tx('Вход выполнен')); }
    if ((!first && was !== logged) || (first && (route.auth || route.home))) show();
  }
};

for (const [id, i] of Object.entries({ expand: 'expand', like: 'heart', addto: 'plus', share: 'copy', shuffle: 'shuffle', prev: 'prev', play: 'play', next: 'next', repeat: 'repeat', back: 'back', 'vol-ico': 'volume' })) setIcon($('#' + id), i);
$('#searchbox span').append(icon('search'));
for (const id of ['shuffle', 'prev', 'next', 'repeat', 'like']) $('#' + id).onclick = () => send(id);
$('#play').onclick = () => (state.id ? send('toggle') : toast(tx('Сначала выбери трек')));
$('#expand').onclick = () => stage(!staged);
$('#addto').onclick = (e) => state.id && !source() && openPicker(e.currentTarget, { id: state.id, title: state.title });
setIcon($('#todiscord'), 'discord'); paintDiscord();
$('#todiscord').onclick = playingToDiscord;
$('#todiscord').addEventListener('contextmenu', (e) => botMenu(e.currentTarget));
setIcon($('#download'), 'download');
$('#download').onclick = () => post({ op: 'download' });
$('#share').onclick = () => state.local || shareLink();
setIcon($('#cover-save'), 'picture');
$('#cover-save').onclick = saveCover;
$('#back').onclick = () => trail.length && go(trail.pop(), true);
$('#site-back').onclick = () => site(false);
$('#seek').oninput = (e) => { seeking = true; fill(e.target); $('#t0').textContent = time((e.target.value / 1000) * state.dur); };
$('#seek').onchange = (e) => { seeking = false; base = (e.target.value / 1000) * (state.dur || 0); stamp = performance.now(); if (state.dur) send('seek', { to: base }); };
$('#vol').oninput = (e) => { fill(e.target); prefs.volume = +e.target.value; send('volume', { to: prefs.volume }); };
$('#vol').onchange = save;
// One wheel notch is 5%; touchpads send many small steps, so add those up first.
let wheel = 0;
$('.right').addEventListener('wheel', (e) => {
  e.preventDefault();
  wheel -= e.deltaMode ? e.deltaY * 33 : e.deltaY;
  const steps = Math.trunc(wheel / 100);
  if (steps) { wheel -= steps * 100; setVolume(+$('#vol').value + steps * 5); }
}, { passive: false });
if (prefs.volume != null) $('#vol').value = prefs.volume;
fill($('#vol'));
document.querySelectorAll('.tabs [data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; side(); }; });
document.querySelectorAll('.win').forEach((b) => { b.append(icon(b.dataset.win)); b.onclick = () => post({ op: b.dataset.win }); });
$('#titlebar').onmousedown = (e) => { if (e.button === 0 && !e.target.closest('button')) post({ op: e.detail === 2 ? 'max' : 'drag' }); };
for (const [d, css] of Object.entries({
  n: 'top:0;left:8px;right:8px;height:4px;cursor:ns-resize', s: 'bottom:0;left:8px;right:8px;height:5px;cursor:ns-resize',
  w: 'left:0;top:8px;bottom:8px;width:5px;cursor:ew-resize', e: 'right:0;top:8px;bottom:8px;width:5px;cursor:ew-resize',
  nw: 'top:0;left:0;width:8px;height:8px;cursor:nwse-resize', se: 'bottom:0;right:0;width:9px;height:9px;cursor:nwse-resize',
  ne: 'top:0;right:0;width:8px;height:8px;cursor:nesw-resize', sw: 'bottom:0;left:0;width:9px;height:9px;cursor:nesw-resize',
})) $('#edges').append(h('i', { style: css, onmousedown: (e) => { e.preventDefault(); post({ op: 'resize', dir: d }); } }));
addEventListener('contextmenu', (e) => e.target.tagName !== 'INPUT' && e.preventDefault());
addEventListener('keydown', (e) => {
  if (e.key === 'F11' || (e.key === 'Escape' && staged && !picker)) { e.preventDefault(); return stage(e.key === 'F11' && !staged); }
  if (e.ctrlKey && e.key === 'f') { e.preventDefault(); q.focus(); q.select(); return; }
  if (/INPUT|BUTTON/.test(e.target.tagName) || e.target.getAttribute?.('role') === 'button') return;
  if (e.code === 'Space') { e.preventDefault(); $('#play').click(); }
  if (e.ctrlKey && e.key === 'ArrowRight') send('next');
  if (e.ctrlKey && e.key === 'ArrowLeft') send('prev');
  if (e.altKey && e.key === 'ArrowLeft') $('#back').click();
});

applyTheme(); side(); go(sessionStorage.settings ? { settings: true } : { home: true }); delete sessionStorage.settings;
post({ op: 'ready' }); registerKeys(); sendOptions();
if (prefs.osu) osuScan('scan');
new ResizeObserver(placeSpotify).observe($('#main'));
if (prefs.spotify) spot.tell(); // this page may have been reloaded while Spotify played on
