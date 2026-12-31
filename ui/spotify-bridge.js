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
  window.__vea = ({ cmd, ...args }) => {
    if (!Object.hasOwn(ops, cmd)) return;
    ops[cmd](args);
    setTimeout(report, 150);
  };
  setInterval(report, 500);
})();
