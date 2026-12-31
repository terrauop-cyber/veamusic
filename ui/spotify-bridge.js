// Runs inside the official Spotify web player. The song's name comes from what the page tells
// Windows (navigator.mediaSession); whether it plays and where it stands, only from its bar:
// the page never reports those. No account data and no access tokens are touched.
(() => {
  if (location.hostname !== 'open.spotify.com' || window.top !== window) return;
  const send = (m) => window.ipc.postMessage(JSON.stringify(m));
  const session = navigator.mediaSession;
  const handlers = {};
  let sent = '', expected = 0, sentAt = 0, metaAt = 0, meta = '';

  const setHandler = session.setActionHandler.bind(session);
  session.setActionHandler = (name, run) => { handlers[name] = run; return setHandler(name, run); };
  // The page's players are never part of the document, so they are caught when they start.
  const media = new Set(), start = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) { media.add(this); return start.apply(this, a); };
  // Does the sound come from this page? Spotify can also be told to play on a phone.
  // Muted loops are the moving covers.
  const sounding = () => [...media].some((m) => !m.paused && !m.ended && !(m.muted && m.loop));

  const find = (id) => document.querySelector(`[data-testid="${id}"]`);
  // The button shows two bars while something plays, and a triangle otherwise.
  function playing() {
    const b = find('control-button-playpause');
    if (!b) return sounding();
    return !b.disabled && b.getAttribute('aria-disabled') !== 'true' && (b.querySelector('path')?.getAttribute('d').match(/z/gi) || []).length > 1;
  }
  const slider = (id) => find(id)?.querySelector('input[type=range]');
  // React only notices a value that was set the way a user's drag sets it.
  function drag(input, part) {
    if (!input || input.disabled) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(part * (+input.max || 1)));
    for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }));
    return true;
  }
  // In milliseconds on the page.
  const length = () => (+slider('playback-progressbar')?.max || 0) / 1000;
  const time = () => Math.min(length() || Infinity, (+(slider('playback-progressbar')?.value || find('playback-duration')?.dataset.testPosition) || 0) / 1000);
  // A press on the bar itself: that is what the page seeks by.
  function pressAt(id, part) {
    const el = find(id)?.querySelector('[data-testid="progress-bar"]'), r = el?.getBoundingClientRect();
    if (!r?.width) return drag(slider(id), part);
    const o = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, isPrimary: true, pointerType: 'mouse', clientX: r.left + r.width * Math.max(0, Math.min(1, part)), clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...o, buttons: 1 }));
    el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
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

  // The same from the bar, should the page not have told Windows.
  function shown() {
    const w = find('now-playing-widget-v2') || find('now-playing-widget');
    const text = (e) => (e?.innerText || e?.textContent || '').trim();
    const src = w?.querySelector('img')?.src || '';
    return w && {
      title: text(w.querySelector('[data-testid="context-item-link"],[data-testid="context-item-info-title"]')),
      artist: [...new Set([...w.querySelectorAll('a[href^="/artist/"]')].map(text))].join(', '),
      artwork: src.startsWith('https://') ? [{ src, sizes: '300x300' }] : [],
    };
  }
  function report(force) {
    const m = session.metadata?.title ? session.metadata : shown();
    if (!m?.title) return;
    const on = playing();
    // The link to a new song appears a moment after its name.
    const name = m.title + '\n' + m.artist;
    if (name !== meta) { meta = name; metaAt = performance.now(); }
    if (performance.now() - metaAt < 500 && !force) return;
    const kind = find('now-playing-bar')?.dataset.testadtype, repeat = find('control-button-repeat')?.getAttribute('aria-checked');
    const volume = slider('volume-bar');
    const state = {
      track: track(), title: m.title, artist: m.artist,
      art: [...(m.artwork || [])].sort((a, b) => parseInt(b.sizes) - parseInt(a.sizes))[0]?.src || '',
      playing: on, here: sounding(), ad: !!kind && kind !== 'ad-type-none', dur: length(),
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
      else if (length()) pressAt('playback-progressbar', to / length());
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
      // Long lists grow in portions with pauses between them, and only when nudged after a rest.
      // Rows still to come are marked: one such mark at either end is always there.
      const missing = rows().length < total(), coming = all(main(), '[data-testid="tracklist-row-placeholder"]').length > 2;
      if (missing && calm % 5 === 4) nudge();
      if (calm >= (!missing ? 3 : coming && !after(7000) ? 1e3 : 12)) return;
    }
  }
  const scroller = () => { let e = main()?.querySelector('[data-testid="tracklist-row"]'); while ((e = e?.parentElement)) if (/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50) return e; };
  function nudge() {
    const e = scroller();
    if (!e) return;
    for (const y of [1, 0]) { e.scrollTop = y; e.dispatchEvent(new Event('scroll')); }
  }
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
