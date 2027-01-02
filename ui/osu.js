'use strict';
/* ---------- songs of an installed osu!, played by this page itself ---------- */
// The Rust side finds them and hands out files by id; no path ever comes here.
const osu = { songs: [], busy: false, folder: '' };
const osuItem = (s) => ({ videoId: 'osu:' + s.id, title: s.title, sub: s.artist, dur: s.seconds ? time(s.seconds) : '', art: s.picture ? 'osu:' + s.id : '' });

// Backgrounds are full-screen pictures. Only small square copies are kept.
async function osuPicture(id, size) {
  const r = await fetch('/osu/art/' + id);
  if (!r.ok) return '';
  const b = await createImageBitmap(await r.blob(), { resizeHeight: size, resizeQuality: 'medium' });
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const k = Math.max(1, size / b.width), w = b.width * k, y = b.height * k;
  c.getContext('2d').drawImage(b, (size - w) / 2, (size - y) / 2, w, y); b.close();
  return c.toDataURL('image/jpeg', 0.86);
}
// Made when a row scrolls into view, one after another: decoding many at once would take
// hundreds of megabytes.
const osuThumb = (() => {
  const made = new Map();
  let line = Promise.resolve();
  const seen = new IntersectionObserver((list) => list.forEach((e) => {
    if (!e.isIntersecting) return;
    const el = e.target, id = el.dataset.osu;
    seen.unobserve(el);
    line = line.then(async () => {
      if (!el.isConnected) return seen.observe(el); // scrolled or typed away meanwhile
      if (!made.has(id)) { made.set(id, await osuPicture(id, 96).catch(() => '')); if (made.size > 800) made.delete(made.keys().next().value); }
      if (made.get(id)) el.src = made.get(id);
    });
  }));
  return (id) => {
    const el = h('img', { alt: '', draggable: 'false' });
    if (made.get(id)) el.src = made.get(id); else { el.dataset.osu = id; seen.observe(el); }
    return el;
  };
})();

const local = (() => {
  const a = new Audio();
  let on = false, list = [], natural = null, at = -1, repeat = 'NONE', url = '', art = '', turn = 0;
  const sound = veaSound({ find: () => (on ? a : null) });
  const clear = () => { a.pause(); a.removeAttribute('src'); a.load(); URL.revokeObjectURL(url); url = ''; };
  const run = () => a.play().catch(() => {});
  function tell() {
    if (!on) return;
    const s = list[at];
    const now = {
      type: 'state', local: true, logged, id: 'osu:' + s.id, title: s.title, sub: s.artist, links: [], art, ad: false,
      playing: !a.paused && a.readyState > 2, buffering: !!url && !a.paused && a.readyState < 3,
      t: a.currentTime, dur: Number.isFinite(a.duration) ? a.duration : 0, rate: a.playbackRate,
      volume: Math.round(a.volume * 100), liked: false, shuffle: !!natural, repeat,
    };
    onState(now); post({ op: 'local', state: now });
  }
  function tellQueue() {
    queue = { type: 'queue', at, items: list.map(osuItem) };
    if (tab === 'queue') side();
    post({ op: 'local', queue: { ...queue, items: queue.items.map((i) => ({ ...i, art: '' })) } });
  }
  async function load() {
    const s = list[at], me = ++turn;
    art = ''; clear(); tell(); tellQueue();
    navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist });
    if (s.picture) osuPicture(s.id, 600).then((p) => { if (me === turn && on) { art = p; tell(); } }, () => {});
    try {
      const r = await fetch('/osu/audio/' + s.id);
      if (!r.ok) throw new Error();
      const file = await r.blob();
      if (me !== turn) return;
      a.src = url = URL.createObjectURL(file);
      run();
    } catch { if (me === turn) toast(tx('Файл песни не найден. Обнови список в настройках')); }
  }
  const go = (n) => { at = n; load(); };
  function step(by, own) {
    if (at + by >= 0 && at + by < list.length) return go(at + by);
    if (by > 0 && repeat !== 'NONE') return go(0);
    if (by < 0) a.currentTime = 0; else if (own) tell();
  }
  const ops = {
    toggle: () => { a.paused ? (url ? run() : load()) : a.pause(); },
    next: () => step(1),
    prev: () => { if (a.currentTime > 3) a.currentTime = 0; else step(-1); },
    seek: ({ to }) => { a.currentTime = to; },
    volume: ({ to }) => { a.volume = Math.max(0, Math.min(100, to)) / 100; },
    jump: ({ index }) => list[index] && go(index),
    move: ({ from, to }) => {
      if (!list[from] || !list[to] || from === to) return;
      const cur = list[at];
      list.splice(to, 0, ...list.splice(from, 1));
      at = list.indexOf(cur); tellQueue();
    },
    // The song that plays stays: there would be nothing to show in its place.
    remove: ({ index }) => {
      if (!list[index] || index === at) return;
      const [gone] = list.splice(index, 1);
      if (natural) natural = natural.filter((s) => s !== gone);
      if (index < at) at--;
      tellQueue();
    },
    repeat: () => { repeat = { NONE: 'ALL', ALL: 'ONE', ONE: 'NONE' }[repeat]; tell(); },
    shuffle: () => {
      const cur = list[at];
      if (natural) { list = natural; natural = null; at = list.indexOf(cur); }
      else {
        natural = list; list = list.filter((s) => s !== cur);
        for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
        list.unshift(cur); at = 0;
      }
      tell(); tellQueue();
    },
    like: () => {},
    sound: (v) => sound.set(v),
    spectrum: () => window.__vea({ type: 'spectrum', bars: sound.spectrum() }),
    melody: () => window.__vea({ type: 'melody', guess: sound.melody() }),
  };
  a.onended = () => { if (repeat === 'ONE') { a.currentTime = 0; run(); } else step(1, true); };
  a.onloadedmetadata = () => { sound.check(a); tell(); };
  a.onerror = () => { if (on && url) { toast(tx('Не получилось сыграть эту песню')); tell(); } };
  for (const e of ['play', 'pause', 'playing', 'waiting', 'seeked', 'ratechange', 'volumechange']) a.addEventListener(e, tell);
  return {
    get on() { return on; },
    takes: (cmd) => on && Object.hasOwn(ops, cmd),
    run: (cmd, args) => ops[cmd](args),
    tell,
    // songs: what is on the page now; the queue takes at most 500 of them, from the chosen one.
    start(songs, index, mixed) {
      if (!songs[index]) return;
      spot.stop(true);
      const from = songs.length > 500 ? Math.min(index, songs.length - 500) : 0;
      list = songs.slice(from, from + 500); at = index - from; natural = null;
      if (!on) {
        on = true;
        if (ready) forward({ cmd: 'hold' });
        for (const [k, cmd] of Object.entries({ play: 'toggle', pause: 'toggle', nexttrack: 'next', previoustrack: 'prev' })) navigator.mediaSession.setActionHandler(k, () => on && ops[cmd]());
      }
      a.volume = +$('#vol').value / 100;
      if (mixed) ops.shuffle();
      load();
    },
    add(song, next, to) {
      const put = (l, i) => l.splice(i, 0, song);
      if (natural) put(natural, next ? natural.indexOf(list[at]) + 1 : natural.length);
      const spot = to ?? (next ? at + 1 : list.length);
      put(list, spot);
      if (to != null && spot <= at) at++;
      tellQueue();
    },
    // keep: another player of ours goes on, so YouTube Music stays silent.
    stop(keep) {
      if (!on) return;
      on = false; turn++; clear(); sound.sleep(); navigator.mediaSession.metadata = null;
      if (keep) return;
      post({ op: 'local' });
      if (ready) forward({ cmd: 'release' });
    },
  };
})();

const osuRow = (s, songs, n) => ({ ...osuItem(s), play: { videoId: 'osu:' + s.id }, row: true, song: s, run: () => local.start(songs, n) });
function osuActs(i) {
  const add = (next) => (e) => {
    e.stopPropagation();
    if (!local.on) return toast(tx('Сначала включи песню из osu!'));
    local.add(i.song, next); toast(next ? tx('Сыграет следующим') : tx('Добавлено в очередь'));
  };
  return [[true, 'after', tx('Сыграть следующим')], [false, 'add', tx('В очередь')]].map(([next, pic, name]) => h('button', { class: 'icon', title: name, 'aria-label': name, onclick: add(next) }, icon(pic)));
}
function osuFind(text) {
  const words = bare(text).split(' ').filter(Boolean);
  if (!words.length) return osu.songs;
  return osu.songs.filter((s) => { s.key ??= bare(`${s.artist} ${s.title} ${s.latin}`); return words.every((w) => s.key.includes(w)); });
}
// Songs of osu! above what YouTube Music has found.
function osuMatches(r, box) {
  const hits = prefs.osu ? osuFind(r.search) : [];
  if (hits.length && bare(r.search)) box.prepend(section({ title: tx('Из osu!'), items: hits.slice(0, 5).map((s, n) => osuRow(s, hits, n)) }, {}));
}
function osuPage(r) {
  if (!osu.songs.length) return [h('h1', {}, tx('Песни из osu!')), osu.busy ? empty(tx('Ищу песни…'), '') : empty(tx('Песни osu! не найдены'), tx('Выбери папку с игрой или её папку Songs.'), tx('Настройки'), () => go({ settings: true }))];
  const box = h('div', { class: 'list' }), end = h('div', { style: 'height:1px' }), count = h('small', { class: 's' });
  let songs = [], shown = 0;
  const more = () => { box.append(...songs.slice(shown, shown + 80).map((s, n) => row(osuRow(s, songs, shown + n)))); shown += 80; };
  // Checked again after each portion: a tall window may still have room.
  const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting && shown < songs.length) { more(); watch.unobserve(end); watch.observe(end); } }, { rootMargin: '600px' });
  const paint = () => { songs = osuFind(r.q || ''); shown = 0; box.replaceChildren(); more(); count.textContent = tx('Песен: {0}', songs.length); };
  const input = h('input', { class: 'pick find', type: 'search', placeholder: tx('Найти в osu!'), 'aria-label': tx('Найти в osu!'), value: r.q || '', oninput: (e) => { r.q = e.target.value; paint(); } });
  paint(); watch.observe(end);
  return [h('h1', {}, tx('Песни из osu!')),
    h('div', { class: 'osu-bar' }, h('button', { class: 'pill main', onclick: () => local.start(songs, 0) }, icon('play'), tx('Слушать')),
      h('button', { class: 'pill', onclick: () => local.start(songs, Math.floor(Math.random() * songs.length), true) }, icon('shuffle'), tx('Вперемешку')), input, count), box, end];
}
function osuScan(how) { osu.busy = how !== 'choose'; post({ op: 'osu', do: how }); }
function osuSettings() {
  const again = () => { const y = $('#view').scrollTop; show(); $('#view').scrollTop = y; };
  const ask = (how) => () => { osuScan(how); if (osu.busy) again(); };
  const flip = (e) => {
    prefs.osu = e.target.checked; save();
    if (prefs.osu) osuScan('scan'); else { local.stop(); osu.songs = []; osu.busy = false; post({ op: 'osu', do: 'off' }); }
    drawRail(); again();
  };
  const status = osu.busy ? tx('Ищу песни…') : osu.songs.length ? tx('Песен: {0}', osu.songs.length) : tx('Песни osu! не найдены');
  return [h('h2', {}, 'osu!'),
    h('label', { class: 'opt' }, h('span', {}, tx('Песни из osu!'), h('small', {}, tx('Песни установленной игры появятся слева отдельным разделом и в поиске. Файлы osu! только читаются'))), h('input', { type: 'checkbox', checked: prefs.osu, onchange: flip })),
    prefs.osu && h('div', { class: 'opt', style: 'cursor:default' }, h('span', {}, status, h('small', {}, osu.folder || (osu.songs.length || osu.busy ? tx('Папка найдена автоматически') : tx('Выбери папку с игрой или её папку Songs.')))),
      h('span', { class: 'sizes' }, osu.songs.length > 0 && h('button', { class: 'pill main', onclick: () => go({ osu: true }) }, tx('Открыть')),
        h('button', { class: 'pill', disabled: osu.busy, onclick: ask('scan') }, tx('Обновить')),
        h('button', { class: 'pill', disabled: osu.busy, onclick: ask('choose') }, tx('Выбрать папку')),
        osu.folder && h('button', { class: 'pill', disabled: osu.busy, onclick: ask('reset') }, tx('Найти самому')))),
  ];
}
function onOsu(m) {
  if (m.busy) osu.busy = true;
  else if (prefs.osu) Object.assign(osu, { songs: m.songs, folder: m.folder, busy: false });
  if (route?.osu || route?.settings) { const y = $('#view').scrollTop; show(); $('#view').scrollTop = y; }
}
