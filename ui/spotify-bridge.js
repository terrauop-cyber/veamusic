// Runs inside the official Spotify web player. What plays is read from what the page tells
// Windows (navigator.mediaSession), and commands go the way media keys do. No account data and
// no access tokens are touched. Volume, shuffle, repeat and likes have only buttons.
(() => {
  if (location.hostname !== 'open.spotify.com' || window.top !== window) return;
  const send = (m) => window.ipc.postMessage(JSON.stringify(m));
  const session = navigator.mediaSession;
  const handlers = {};
  let place = { position: 0, duration: 0, at: 0 }, sent = '', expected = 0, sentAt = 0, metaAt = 0, meta = '';

  const setHandler = session.setActionHandler.bind(session), setPlace = session.setPositionState.bind(session);
  session.setActionHandler = (name, run) => { handlers[name] = run; return setHandler(name, run); };
  session.setPositionState = (p) => {
    place = { position: p?.position || 0, duration: p?.duration || 0, at: performance.now() };
    return setPlace(p);
  };

  const find = (id) => document.querySelector(`[data-testid="${id}"]`);
  const playing = () => session.playbackState === 'playing';
  let wasPlaying = false;
  const time = () => Math.min(place.duration || Infinity, place.position + (wasPlaying ? (performance.now() - place.at) / 1000 : 0));
  const slider = (id) => find(id)?.querySelector('input[type=range]');
  // React only notices a value that was set the way a user's drag sets it.
  function drag(input, part) {
    if (!input || input.disabled) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(part * (+input.max || 1)));
    for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }));
    return true;
  }
  const bar = () => find('now-playing-bar') || document;
  const likeButton = () => bar().querySelector('[data-testid="now-playing-widget-v2"] [data-testid="add-button"], [data-testid="now-playing-widget"] [data-testid="add-button"]')
    || bar().querySelector('[data-testid="add-button"]');
  function track() {
    for (const a of bar().querySelectorAll('a[href]')) {
      const id = decodeURIComponent(a.getAttribute('href')).match(/track[:/]([A-Za-z0-9]{22})/)?.[1];
      if (id) return id;
    }
    return '';
  }

  function report(force) {
    const m = session.metadata;
    if (!m?.title) return;
    const on = playing();
    if (on !== wasPlaying) { place = { ...place, position: time(), at: performance.now() }; wasPlaying = on; }
    // The link to a new song appears a moment after its name.
    const name = m.title + '\n' + m.artist;
    if (name !== meta) { meta = name; metaAt = performance.now(); }
    if (performance.now() - metaAt < 500 && !force) return;
    const kind = find('now-playing-bar')?.dataset.testadtype, repeat = find('control-button-repeat')?.getAttribute('aria-checked');
    const volume = slider('volume-bar');
    const state = {
      track: track(), title: m.title, artist: m.artist,
      art: [...(m.artwork || [])].sort((a, b) => parseInt(b.sizes) - parseInt(a.sizes))[0]?.src || '',
      playing: on, ad: !!kind && kind !== 'ad-type-none', dur: place.duration,
      volume: volume ? Math.round((+volume.value / (+volume.max || 1)) * 100) : 100,
      liked: likeButton()?.getAttribute('aria-checked') === 'true',
      shuffle: find('control-button-shuffle')?.getAttribute('aria-checked') === 'true',
      repeat: { true: 'ALL', mixed: 'ONE' }[repeat] || 'NONE',
    };
    const key = JSON.stringify(state), t = time();
    const guess = expected + (on ? (performance.now() - sentAt) / 1000 : 0);
    if (!force && key === sent && Math.abs(t - guess) < 1.2) return;
    sent = key; expected = t; sentAt = performance.now();
    send({ ...state, t });
  }

  const press = (id) => find(id)?.click();
  const ops = {
    toggle: () => (playing() ? ops.pause() : handlers.play ? handlers.play({ action: 'play' }) : press('control-button-playpause')),
    pause: () => { if (playing()) handlers.pause ? handlers.pause({ action: 'pause' }) : press('control-button-playpause'); },
    next: () => (handlers.nexttrack ? handlers.nexttrack({ action: 'nexttrack' }) : press('control-button-skip-forward')),
    prev: () => (handlers.previoustrack ? handlers.previoustrack({ action: 'previoustrack' }) : press('control-button-skip-back')),
    seek: ({ to }) => {
      if (handlers.seekto) handlers.seekto({ action: 'seekto', seekTime: to });
      else if (place.duration) drag(slider('playback-progressbar'), to / place.duration);
    },
    volume: ({ to }) => drag(slider('volume-bar'), to / 100),
    shuffle: () => press('control-button-shuffle'),
    repeat: () => press('control-button-repeat'),
    // A second press would open Spotify's playlist menu, which nobody could see.
    like: () => { const b = likeButton(); if (b && b.getAttribute('aria-checked') !== 'true') b.click(); },
    hello: () => report(true),
  };

  /* ---------- lists for our own pages ---------- */
  // Read from what the page shows. It is kept very tall while hidden, so lists are complete.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const all = (box, s) => [...(box?.querySelectorAll(s) || [])];
  const words = (e) => (e?.innerText || e?.textContent || '').replace(/\s+/g, ' ').trim();
  const picture = (e) => { const s = e?.querySelector('img')?.src || ''; return s.startsWith('https://') ? s : ''; };
  const main = () => document.querySelector('main');
  const signedIn = () => (find('user-widget-link') ? true : find('login-button') ? false : null);
  function pathOf(uri) {
    if (/:collection/.test(uri)) return '/collection/tracks';
    const m = uri.match(/^spotify:(playlist|album|artist):([A-Za-z0-9]{22})/);
    return m ? `/${m[1]}/${m[2]}` : '';
  }
  function rowOf(el) {
    const link = el.querySelector('a[href*="/track/"]'), id = link?.getAttribute('href').match(/track\/([A-Za-z0-9]{22})/)?.[1];
    if (!id) return null;
    return {
      track: id, index: +el.closest('[aria-rowindex]')?.getAttribute('aria-rowindex') || 0, title: words(link),
      sub: [...new Set(all(el, 'a[href^="/artist/"]').map(words))].join(', '), art: picture(el),
      dur: all(el, '[data-encore-id="text"]').map(words).filter((t) => /^\d+(:\d\d)+$/.test(t)).at(-1) || '',
    };
  }
  const rows = () => all(main(), '[data-testid="tracklist-row"]').map(rowOf).filter(Boolean);
  function shelves() {
    const out = [], seen = new Set();
    for (const el of all(main(), '[data-encore-id="card"]')) {
      const uri = (el.getAttribute('aria-labelledby') || '').match(/spotify:[\w:]+/)?.[0] || '', path = pathOf(uri);
      if (!path) continue;
      const box = el.closest('section,[data-testid="component-shelf"]'), title = words(box?.querySelector('h1,h2')) || box?.getAttribute('aria-label') || '';
      if (seen.has(title + path)) continue;
      seen.add(title + path);
      let shelf = out.find((s) => s.title === title);
      if (!shelf) out.push((shelf = { title, items: [] }));
      shelf.items.push({ path, title: words(el.querySelector('[data-encore-id="cardTitle"]')), sub: words(el.querySelector('[data-encore-id="cardSubtitle"]')), art: picture(el) });
    }
    return out;
  }
  function library() {
    const out = [], seen = new Set();
    for (const el of all(document.getElementById('Desktop_LeftSidebar_Id'), '[id^="listrow-title-spotify:"]')) {
      const uri = el.id.slice('listrow-title-'.length), path = pathOf(uri);
      if (!path || seen.has(path)) continue;
      seen.add(path);
      const sub = document.getElementById('listrow-subtitle-' + uri);
      out.push({ path, title: words(el), sub: words(sub), art: picture(el.closest('[data-encore-id="listRow"],[role="listitem"],[role="row"],li')) });
    }
    return out;
  }
  const head = () => {
    const m = main(), title = words(m?.querySelector('h1'));
    return title && { title, art: picture(m.querySelector('[data-testid="playlist-image"],[data-testid="entity-image"]')?.closest('div')) || m.querySelector('img[data-testid="entity-image"]')?.src || '', play: !!m.querySelector('[data-testid="action-bar-row"] [data-testid="play-button"]') };
  };
  const total = () => Math.max(0, ...all(main(), '[role="grid"]').map((g) => +g.getAttribute('aria-rowcount') - 1 || 0));
  const face = () => words(main()?.querySelector('h1')) + '|' + rows().slice(0, 4).map((r) => r.track) + '|' + all(main(), '[data-encore-id="card"]').slice(0, 4).map((c) => c.getAttribute('aria-labelledby'));
  const here = () => decodeURIComponent(location.pathname).replace(/^\/intl-[a-z-]+/, '') || '/';

  // Changes the page without reloading it, so the music goes on; then waits until it is filled.
  async function visit(path) {
    for (let n = 0; n < 60 && signedIn() === null; n++) await sleep(250);
    const want = decodeURIComponent(path), before = face(), moved = here() !== want;
    if (moved) { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate', { state: {} })); }
    let last = '', calm = 0;
    const start = performance.now(), after = (ms) => performance.now() - start > ms;
    while (!after(9000)) {
      await sleep(80);
      const now = face(), size = rows().length + all(main(), '[data-encore-id="card"]').length;
      // The old page stays until the new one is ready.
      const fresh = !moved || now !== before || after(3000);
      // Grey stand-ins mean that a part is still on its way.
      const part = main()?.querySelector('[data-testid*="skeleton"],[aria-busy="true"]') && !after(5000);
      calm = fresh && !part && size && now + size === last ? calm + 1 : 0; last = now + size;
      // Long lists grow in portions: with songs still missing, wait until the growth has ended.
      if (calm >= (rows().length < total() ? 12 : 3)) return;
    }
  }
  const scroller = () => { let e = main()?.querySelector('[data-testid="tracklist-row"]'); while ((e = e?.parentElement)) if (/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50) return e; };
  const asks = {
    async open({ path }) {
      await visit(path);
      const list = rows();
      return { path, head: head(), rows: list, total: Math.max(total(), list.length), shelves: shelves(), library: path === '/' ? library() : [], logged: signedIn() };
    },
    // The rest of a very long list. Works only while the page is awake.
    async more({ path, from }) {
      if (here() !== decodeURIComponent(path)) await visit(path);
      const box = scroller();
      if (box) box.scrollTop = box.scrollHeight * Math.min(1, from / Math.max(1, total()));
      for (let n = 0; n < 15; n++) { await sleep(200); if (rows().some((r) => r.index > from + 1)) { await sleep(700); break; } }
      return { rows: rows() };
    },
    async play({ path, track, index }) {
      if (here() !== decodeURIComponent(path)) await visit(path);
      const look = () => all(main(), '[data-testid="tracklist-row"]').filter((e) => rowOf(e)?.track === track).sort((a, b) => Math.abs(rowOf(a).index - index) - Math.abs(rowOf(b).index - index))[0];
      // Just woken, the page first has to grow its list again.
      let el = null;
      for (let n = 0; track && n < 10 && !(el = look()); n++) await sleep(100);
      if (track && !el) {
        const box = scroller();
        if (box) box.scrollTop = box.scrollHeight * (index / Math.max(1, total()));
        for (let n = 0; n < 12 && !(el = look()); n++) await sleep(200);
      }
      const button = track ? el?.querySelector('[aria-colindex="1"] button') : main()?.querySelector('[data-testid="action-bar-row"] [data-testid="play-button"]');
      if (!button) throw new Error('no button');
      button.click();
      return true;
    },
  };
  let told;
  const tell = (force) => { const logged = signedIn(); if (logged !== null && (force || logged !== told)) { told = logged; send({ page: true, logged }); } };

  window.__vea = async ({ cmd, req, ...args }) => {
    if (cmd === 'hello') tell(true);
    if (Object.hasOwn(ops, cmd)) { ops[cmd](args); setTimeout(report, 150); return; }
    if (!Object.hasOwn(asks, cmd)) return;
    try { send({ reply: req, data: await asks[cmd](args) }); } catch (e) { send({ reply: req, error: String(e.message || e) }); }
  };
  setInterval(() => { tell(); report(); }, 500);
})();
