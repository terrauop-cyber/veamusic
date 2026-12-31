'use strict';
/* ---------- Spotify: its own web player inside our window ---------- */
// The page is shown over the middle panel; the bar below, the mini player, shortcuts and lyrics
// drive it like any other player. Its sound is protected, so the equalizer cannot reach it.
const spot = (() => {
  const OPS = ['toggle', 'next', 'prev', 'seek', 'volume', 'shuffle', 'repeat', 'like', 'jump', 'sound', 'spectrum', 'melody'];
  let on = false, quiet = 0, shownId = '';
  const cmd = (msg) => post({ op: 'spotify', do: 'cmd', msg });
  return {
    get on() { return on; },
    takes: (name) => on && OPS.includes(name),
    run(name, args) {
      if (!['jump', 'sound', 'spectrum', 'melody'].includes(name)) cmd({ ...args, cmd: name });
    },
    tell: () => cmd({ cmd: 'hello' }),
    // What the page reports. It takes over when something starts to play there.
    heard(m) {
      if (!prefs.spotify) return;
      if (!on) {
        if (!m.playing || performance.now() < quiet) return;
        local.stop(true); on = true; shownId = '';
        if (ready) forward({ cmd: 'hold' });
        if (prefs.volume != null) cmd({ cmd: 'volume', to: prefs.volume });
      }
      const now = {
        type: 'state', spotify: true, track: m.track, logged, id: 'spotify:' + (m.track || m.title + '/' + m.artist), title: m.title, sub: m.artist,
        links: [], art: /^https:\/\//.test(m.art) ? m.art : '', ad: m.ad, playing: m.playing, buffering: false, t: m.t, dur: m.dur, rate: 1,
        volume: m.volume, liked: m.liked, shuffle: m.shuffle, repeat: m.repeat,
      };
      if (now.id !== shownId) {
        shownId = now.id;
        queue = { type: 'queue', at: 0, items: [{ videoId: now.id, title: now.title, sub: now.sub, dur: now.dur ? time(now.dur) : '', art: now.art }] };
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
  const show = !!prefs.spotify && !!route?.spotify && !staged && !picker && !document.body.classList.contains('site') && b.width > 50;
  document.body.classList.toggle('spot', show);
  const at = show ? { x: b.left + 7, y: b.top + 7, w: b.width - 14, h: b.height - 14 } : null, key = JSON.stringify(at);
  if (key === spotPlace) return;
  spotPlace = key;
  post(show ? { op: 'spotify', do: 'show', ...at } : { op: 'spotify', do: 'hide' });
}
function spotifySettings() {
  const flip = (e) => {
    prefs.spotify = e.target.checked; save();
    if (!prefs.spotify) { spot.stop(); post({ op: 'spotify', do: 'off' }); }
    drawRail(); const y = $('#view').scrollTop; show(); $('#view').scrollTop = y;
  };
  return [h('h2', {}, 'Spotify'),
    h('label', { class: 'opt' }, h('span', {}, tx('Подключить Spotify'), h('small', {}, tx('Слева появится Spotify, вход в аккаунт на его странице. Эквалайзер и караоке с ним не работают: его звук защищён. Памяти уходит больше'))), h('input', { type: 'checkbox', checked: prefs.spotify, onchange: flip })),
    prefs.spotify && h('button', { class: 'pill main', style: 'margin-top:14px', onclick: () => go({ spotify: true }) }, icon('spotify'), tx('Открыть'))];
}
