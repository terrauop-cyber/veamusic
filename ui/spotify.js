'use strict';
/* ---------- Spotify: its own web player, kept out of sight ---------- */
// Our pages show what the hidden page has, and our buttons drive it. The page itself is shown
// only to sign in, or when asked for. Its sound is protected: the equalizer cannot reach it.
const spot = (() => {
  const OPS = ['toggle', 'next', 'prev', 'seek', 'volume', 'shuffle', 'repeat', 'like', 'jump', 'sound', 'spectrum', 'melody'];
  let on = false, quiet = 0, shownId = '', away = false;
  const cmd = (msg) => post({ op: 'spotify', do: 'cmd', msg });
  return {
    get on() { return on; },
    get away() { return away; },
    takes: (name) => on && OPS.includes(name),
    run(name, args) {
      if (name === 'jump') return spotify.jump(args.index);
      if (!['jump', 'sound', 'spectrum', 'melody'].includes(name)) cmd({ ...args, cmd: name });
    },
    tell: () => cmd({ cmd: 'hello' }),
    // What the page reports. It takes over when something starts to play there.
    heard(m) {
      if (!prefs.spotify) return;
      if (m.page || m.reply) return spotify.heard(m);
      if (m.playing && m.here) spotify.started();
      if (!on) {
        // Music on the user's phone is not ours to follow, unless it was started from here.
        if (!m.playing || performance.now() < quiet || !m.here && !spotify.asked) return;
        local.stop(true); on = true; shownId = ''; spotify.answered();
        if (ready) forward({ cmd: 'hold' });
        if (prefs.volume != null) cmd({ cmd: 'volume', to: prefs.volume });
      }
      away = m.playing && !m.here;
      const now = {
        type: 'state', spotify: true, track: m.track, logged, id: 'spotify:' + (m.track || m.title + '/' + m.artist), title: m.title, sub: m.artist,
        links: [], art: /^https:\/\//.test(m.art) ? m.art : '', ad: m.ad, playing: m.playing, buffering: false, t: m.t, dur: m.dur, rate: 1,
        volume: m.volume, liked: m.liked, shuffle: m.shuffle, repeat: m.repeat,
      };
      if (now.id !== shownId) {
        shownId = now.id;
        queue = spotify.queueFor(m, now);
        if (tab === 'queue') side();
        post({ op: 'local', queue });
      }
      onState(now); post({ op: 'local', state: { ...now, logged: true } });
    },
    // keep: another player of ours goes on, so YouTube Music stays silent.
    stop(keep) {
      if (!on) return;
      on = false; quiet = performance.now() + 2500; cmd({ cmd: 'pause' });
      if (keep) return;
      onState({ ...state, playing: false }); // YouTube Music may need a moment to answer
      post({ op: 'local' });
      if (ready) forward({ cmd: 'release' });
    },
  };
})();
// Whichever of our own players has the word; null means YouTube Music.
const source = () => (local.on ? local : spot.on ? spot : null);
// YouTube Music reports in the background. If the user plays something on its own page, it wins.
function meanwhile(m) {
  if (m.logged !== logged) { logged = m.logged; drawRail(); }
  if (m.playing && document.body.classList.contains('site')) source().stop();
}
const spotifyLink = () => (state.track ? 'https://open.spotify.com/track/' + state.track : '');

// The page is a window of its own above ours: it has to leave whenever something of ours
// belongs in its place.
let spotPlace = '';
function placeSpotify() {
  const b = $('#main').getBoundingClientRect();
  const show = !!prefs.spotify && !!route?.spotify && !!route.site && !staged && !picker && !document.body.classList.contains('site') && b.width > 50;
  document.body.classList.toggle('spot', show);
  const at = show ? { x: b.left + 7, y: b.top + 7, w: b.width - 14, h: b.height - 14 } : null, key = JSON.stringify(at);
  if (key === spotPlace) return;
  spotPlace = key;
  post(show ? { op: 'spotify', do: 'show', ...at } : { op: 'spotify', do: 'sleep', focus: true });
}

/* ---------- our own pages with Spotify's lists ---------- */
const spotify = (() => {
  let logged = null, played = false, seq = 0, line = Promise.resolve(), list = [], from = '', awake = 0, wanted = -1e6;
  const waiting = new Map(), pages = new Map();
  const wake = () => { clearTimeout(awake); post({ op: 'spotify', do: 'wake' }); };
  // Chromium does not start music in a page that has never been visible, so until the first
  // song plays the page waits outside the window instead of being hidden.
  const rest = (ms) => { clearTimeout(awake); awake = setTimeout(() => document.body.classList.contains('spot') || post({ op: 'spotify', do: 'sleep' }), ms); };
  const cmd = (msg) => post({ op: 'spotify', do: 'cmd', msg });
  async function ready() {
    if (logged !== null) return;
    if (!document.body.classList.contains('spot')) wake();
    for (let n = 0; n < 80 && logged === null; n++) { if (n % 4 === 0) cmd({ cmd: 'hello' }); await new Promise((r) => setTimeout(r, 250)); }
    rest(500);
    if (logged === null) throw new Error(tx('Spotify не ответил. Проверь интернет или открой его страницу'));
  }
  // One page can do one thing at a time, so requests wait for each other. up: the page is
  // woken outside the window, since the timers of a hidden one run only once a second.
  function ask(name, args, up) {
    const job = async () => {
      await ready();
      if (up) wake();
      try {
        return await new Promise((ok, fail) => {
          const req = ++seq;
          waiting.set(req, { ok, fail });
          cmd({ cmd: name, req, ...args });
          setTimeout(() => { if (waiting.delete(req)) fail(new Error(tx('Spotify не ответил. Проверь интернет или открой его страницу'))); }, 25000);
        });
      } finally { if (up) rest(played ? 300 : 8000); }
    };
    const next = line.then(job, job);
    line = next.catch(() => {});
    return next;
  }
  async function open(path) {
    const known = pages.get(path);
    if (known && Date.now() - known.at < 120e3) return known.data;
    const data = await ask('open', { path }, true);
    if (data.rows.length || data.shelves.length || data.library.length) { pages.set(path, { at: Date.now(), data }); if (pages.size > 30) pages.delete(pages.keys().next().value); }
    return data;
  }
  async function start(path, rows, row) {
    if (logged === false) return toast(tx('Сначала войди в Spotify'));
    if (row && spot.on && row.track === state.track) return send('toggle');
    list = rows || []; from = path;
    wanted = performance.now();
    try {
      await ask('play', { path, track: row?.track, index: row?.index }, true);
      setTimeout(() => { if (spot.on && spot.away) toast(tx('Spotify играет на другом устройстве. Выбери этот браузер на странице Spotify')); }, 5000);
    } catch { toast(tx('Не получилось включить. Открой страницу Spotify и попробуй там')); }
  }
  const entry = (r) => ({ videoId: 'spotify:' + r.track, title: r.title, sub: r.sub, dur: r.dur, art: r.art });
  return {
    get logged() { return logged; },
    // Whether a song has just been started with our buttons.
    get asked() { return performance.now() - wanted < 20e3; },
    answered() { wanted = -1e6; },
    open, start,
    more: (path, n) => ask('more', { path, from: n }, true),
    started() { if (!played) { played = true; rest(1500); } },
    jump(n) { if (list[n]) start(from, list, list[n]); },
    // The songs of the list it was started from; Spotify does not tell its own queue.
    queueFor(m, now) {
      // The same song can go by another id in the player.
      const same = list.findIndex((r) => r.track === m.track), at = same >= 0 ? same : list.findIndex((r) => r.title === m.title);
      if (at < 0) return { type: 'queue', at: 0, items: [{ videoId: now.id, title: now.title, sub: now.sub, dur: now.dur ? time(now.dur) : '', art: now.art }] };
      return { type: 'queue', at, items: list.slice(0, 500).map(entry) };
    },
    heard(m) {
      if (m.reply) { const w = waiting.get(m.reply); waiting.delete(m.reply); return w && (m.error ? w.fail(new Error(m.error)) : w.ok(m.data)); }
      if (m.logged === logged) return;
      const was = logged; logged = m.logged; pages.clear();
      if (was === false && logged) toast(tx('Вход выполнен'));
      if (route?.spotify && (was !== null || route.site) && !(route.site && !logged)) { route = { spotify: true }; show(); }
    },
    forget() { logged = null; played = false; list = []; pages.clear(); waiting.clear(); line = Promise.resolve(); },
  };
})();
const spotifyWeb = (path) => 'https://open.spotify.com' + path;
const spotRow = (r, rows, path) => ({ ...r, row: true, play: { videoId: 'spotify:' + r.track }, run: () => spotify.start(path, rows, r) });
const spotCard = (c) => ({ ...c, page: { type: c.path.split('/')[1] }, run: () => go({ spotify: true, path: c.path }) });
const spotActs = (i) => discordOn() && [discordButton(tx('В Discord'), () => toDiscord('play ' + spotifyWeb('/track/' + i.track)))];
const spotPageButton = () => h('button', { class: 'pill', onclick: () => go({ spotify: true, site: true }) }, icon('globe'), tx('Страница Spotify'));
const KINDS = [['', tx('Всё')], ['tracks', tx('Треки')], ['albums', tx('Альбомы')], ['artists', tx('Исполнители')], ['playlists', tx('Плейлисты')]];

async function spotifyPage(me, r) {
  const view = $('#view'), path = r.q ? '/search/' + encodeURIComponent(r.q) + (r.kind ? '/' + r.kind : '') : r.path || '/';
  try {
    const d = await spotify.open(path);
    if (me !== visit) return;
    const out = [], signIn = !spotify.logged && h('div', { class: 'opt', style: 'cursor:default' }, h('span', {}, tx('Войди в Spotify, чтобы слушать'), h('small', {}, tx('Вход на странице самого Spotify. Пароль видит только он'))), h('button', { class: 'pill main', onclick: () => go({ spotify: true, site: true }) }, icon('user'), tx('Войти')));
    if (r.q) out.push(h('div', { class: 'chips' }, KINDS.map(([k, name]) => h('button', { class: (r.kind || '') === k ? 'on' : '', onclick: () => { route = { spotify: true, q: r.q, kind: k }; show(); } }, name))));
    else if (path === '/') out.push(h('div', { class: 'spot-top' }, h('h1', {}, 'Spotify'), spotPageButton()));
    else if (d.head) out.push(hero({ header: { ...d.head, sub: d.total ? tx('Песен: {0}', d.total) : '', run: d.head.play && (() => spotify.start(path, d.rows)), link: spotifyWeb(path) } }));
    out.push(signIn);
    if (path === '/' && spotify.logged) {
      const liked = { path: '/collection/tracks', title: tx('Понравилось'), sub: 'Spotify', art: '' };
      out.push(section({ title: tx('Моя медиатека'), items: [...(d.library.some((x) => x.path === liked.path) ? [] : [liked]), ...d.library].map(spotCard) }, {}));
    }
    if (d.rows.length) {
      const box = section({ title: r.q ? tx('Треки') : '', items: d.rows.map((x) => spotRow(x, d.rows, path)) }, { header: d.head || undefined });
      const rest = h('button', { class: 'pill', style: 'margin:12px 0', onclick: async () => {
        rest.disabled = true;
        try {
          const last = d.rows.at(-1).index, got = (await spotify.more(path, last)).rows.filter((x) => x.index > last);
          if (me !== visit) return;
          d.rows.push(...got); box.querySelector('.list').append(...got.map((x) => row(spotRow(x, d.rows, path), { ctx: d.head })));
          if (!got.length || d.rows.length >= d.total) rest.remove();
        } catch (e) { toast(e.message); }
        rest.disabled = false;
      } }, tx('Показать ещё'));
      out.push(box, !r.q && d.rows.length < d.total && rest);
    }
    out.push(...d.shelves.map((s) => section({ title: s.title, shelf: d.shelves.length > 1, items: s.items.map(spotCard) }, {})));
    if (!d.rows.length && !d.shelves.length && !d.library.length) out.push(empty(tx('Пусто'), tx('Spotify ничего не показал для этой страницы.')));
    view.replaceChildren(...out.filter(Boolean));
    if (r.y) view.scrollTop = r.y;
  } catch (e) {
    if (me === visit) view.replaceChildren(empty(tx('Не получилось загрузить'), e.message, tx('Повторить'), show), h('div', { style: 'text-align:center' }, spotPageButton()));
  }
}
function spotifySettings() {
  const flip = (e) => {
    prefs.spotify = e.target.checked; save();
    if (!prefs.spotify) { spot.stop(); spotify.forget(); post({ op: 'spotify', do: 'off' }); }
    drawRail(); const y = $('#view').scrollTop; show(); $('#view').scrollTop = y;
  };
  return [h('h2', {}, 'Spotify'),
    h('label', { class: 'opt' }, h('span', {}, tx('Подключить Spotify'), h('small', {}, tx('Слева появится Spotify с твоей медиатекой и поиском. Эквалайзер и караоке с ним не работают: его звук защищён. Памяти уходит больше'))), h('input', { type: 'checkbox', checked: prefs.spotify, onchange: flip })),
    prefs.spotify && h('button', { class: 'pill main', style: 'margin-top:14px', onclick: () => go({ spotify: true }) }, icon('spotify'), tx('Открыть'))];
}
