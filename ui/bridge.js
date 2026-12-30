// Runs inside the official YouTube Music page. Asks the page for data through its own
// network layer (so the user's sign-in applies), drives its player, reports state back.
(() => {
  if (location.hostname !== 'music.youtube.com' || window.top !== window) return;

  const send = (m) => window.ipc.postMessage(JSON.stringify(m));
  const $ = (s) => document.querySelector(s);
  const app = () => $('ytmusic-app');
  const player = () => $('#movie_player');
  const store = () => $('#queue')?.queue?.store?.store;

  /* ---------- turning YouTube's renderers into plain items ---------- */

  const text = (o) => o?.runs?.map((r) => r.text).join('') || o?.simpleText || '';
  const thumb = (o) => {
    const t = o?.musicThumbnailRenderer || o?.croppedSquareThumbnailRenderer || o;
    return (t?.thumbnail?.thumbnails || t?.thumbnails || []).at(-1)?.url || '';
  };
  const page = (ep) => {
    const b = ep?.browseEndpoint;
    if (!b) return null;
    const type = b.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '';
    return { id: b.browseId, params: b.params, type: type.replace('MUSIC_PAGE_TYPE_', '').toLowerCase() };
  };
  const watch = (ep) => {
    const w = ep?.watchEndpoint || ep?.watchPlaylistEndpoint;
    return w && (w.videoId || w.playlistId)
      ? { videoId: w.videoId, playlistId: w.playlistId, params: w.params, index: w.index }
      : null;
  };
  const overlay = (o) =>
    watch(o?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint);
  const links = (cols) =>
    cols.filter((c) => c?.runs).flatMap((c, i) => [
      ...(i ? [{ text: ' • ', page: null }] : []),
      ...c.runs.map((r) => ({ text: r.text, page: page(r.navigationEndpoint) })),
    ]);

  function item(node) {
    let r = node.musicResponsiveListItemRenderer;
    if (r) {
      const cols = (r.flexColumns || []).map((c) => c.musicResponsiveListItemFlexColumnRenderer?.text);
      const rest = cols.slice(1).filter((c) => text(c));
      const play =
        overlay(r.overlay) ||
        watch(cols[0]?.runs?.[0]?.navigationEndpoint) ||
        (r.playlistItemData?.videoId ? { videoId: r.playlistItemData.videoId } : null);
      return {
        title: text(cols[0]),
        sub: rest.map(text).join(' • '),
        links: links(rest),
        dur: text(r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text),
        art: thumb(r.thumbnail),
        play,
        page: page(r.navigationEndpoint),
        row: true,
      };
    }
    if ((r = node.musicTwoRowItemRenderer)) {
      return {
        title: text(r.title),
        sub: text(r.subtitle),
        art: thumb(r.thumbnailRenderer),
        play: watch(r.navigationEndpoint) || overlay(r.thumbnailOverlay),
        page: page(r.navigationEndpoint),
        wide: /16_9/.test(r.aspectRatio || ''),
      };
    }
    if ((r = node.musicMultiRowListItemRenderer)) {
      return {
        title: text(r.title), sub: text(r.subtitle), art: thumb(r.thumbnail),
        play: watch(r.onTap) || overlay(r.overlay), page: page(r.onTap), row: true,
      };
    }
    return null;
  }

  const artists = (l) => l.slice(0, (l.findIndex((x) => x.text === ' • ') + 1 || l.length + 1) - 1);

  const token = (r) =>
    r?.continuations?.[0]?.nextContinuationData?.continuation ||
    (r?.contents || r?.items || r?.continuationItems)?.at(-1)?.continuationItemRenderer?.continuationEndpoint
      ?.continuationCommand?.token;

  const HEADERS = [
    'musicResponsiveHeaderRenderer', 'musicImmersiveHeaderRenderer',
    'musicVisualHeaderRenderer', 'musicDetailHeaderRenderer',
  ];

  function parse(json) {
    const out = { header: null, sections: [], more: null, message: '' };
    const push = (title, contents, extra = {}) => {
      const items = (contents || []).map(item).filter((i) => i?.title);
      if (!items.length) return;
      const last = out.sections.at(-1);
      // Search results arrive as one unnamed section per row: join them.
      if (!title && last && !last.title && !extra.more) last.items.push(...items);
      else out.sections.push({ title, items, ...extra });
    };
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) {
        if (n.some((x) => x && item(x))) push('', n);
        return n.forEach(walk);
      }
      for (const [k, r] of Object.entries(n)) {
        if (HEADERS.includes(k) && !out.header) {
          const buttons = JSON.stringify(r.buttons || r.playButton || r.menu || {});
          const id = buttons.match(/"playlistId":"([^"]+)"/)?.[1];
          out.header = {
            title: text(r.title),
            sub: [text(r.straplineTextOne), text(r.subtitle), text(r.secondSubtitle)].filter(Boolean).join(' • '),
            desc: text(r.description?.musicDescriptionShelfRenderer?.description || r.description),
            art: thumb(r.thumbnail || r.foregroundThumbnail),
            play: watch(r.playButton?.buttonRenderer?.navigationEndpoint) || (id ? { playlistId: id } : null),
            wide: k === 'musicImmersiveHeaderRenderer',
          };
        } else if (k === 'musicCarouselShelfRenderer') {
          const h = r.header?.musicCarouselShelfBasicHeaderRenderer;
          push(text(h?.title), r.contents, { page: page(h?.title?.runs?.[0]?.navigationEndpoint), shelf: true });
        } else if (k === 'musicShelfRenderer' || k === 'musicPlaylistShelfRenderer') {
          push(text(r.title), r.contents, { page: page(r.bottomEndpoint) });
          out.more ||= token(r);
        } else if (k === 'gridRenderer') {
          push(text(r.header?.gridHeaderRenderer?.title), r.items);
          out.more ||= token(r);
        } else if (k === 'musicCardShelfRenderer') {
          const ep = r.onTap || r.title?.runs?.[0]?.navigationEndpoint;
          const top = {
            title: text(r.title), sub: text(r.subtitle), art: thumb(r.thumbnail),
            links: links([r.subtitle]), play: watch(ep), page: page(ep), top: true,
          };
          const more = (r.contents || []).map(item).filter((i) => i?.title);
          out.sections.push({ title: '', top: true, items: [top, ...more] });
        } else if (k === 'messageRenderer') {
          out.message ||= text(r.text);
        } else if (k === 'sectionListRenderer' || k === 'sectionListContinuation') {
          walk(r.contents);
          out.more ||= token(r);
        } else if (/^(musicShelf|musicPlaylistShelf|grid)Continuation$/.test(k)) {
          push('', r.contents || r.items);
          out.more ||= token(r);
        } else if (k === 'appendContinuationItemsAction') {
          push('', r.continuationItems);
          out.more ||= token(r);
        } else if (!/^(responseContext|menu|trackingParams|microformat|background)$/.test(k)) {
          walk(r);
        }
      }
    };
    walk(json);
    return out;
  }

  /* ---------- requests from the UI ---------- */

  // The page's own fetch() may answer from its cache, which would hide a playlist that was
  // just made. The method it wraps always asks the server.
  function fetchApi(path, body) {
    const nm = app().networkManager;
    let own = nm;
    while (own && !Object.hasOwn(own, 'fetch')) own = Object.getPrototypeOf(own);
    let base = own && Object.getPrototypeOf(own);
    while (base && !Object.hasOwn(base, 'fetch')) base = Object.getPrototypeOf(base);
    return base && nm.getRequestParams ? base.fetch.call(nm, path, nm.getRequestParams(body)) : nm.fetch(path, body);
  }
  const reason = (e) => e?.error?.message || e?.message || (typeof e === 'string' ? e : JSON.stringify(e)) || 'Неизвестная ошибка';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const navigate = (endpoint) =>
    document.dispatchEvent(new CustomEvent('yt-navigate', { detail: { endpoint } }));
  const inAd = () => !!store()?.getState().player?.adPlaying || !!player()?.classList.contains('ad-showing');
  const started = () => [1, 2].includes(player()?.getPlayerState?.());
  // Rarely the page loads a track but never starts it. Push it, and if nothing has moved for
  // six seconds load it again. An ad also counts as "not started": those are left to run.
  let nudging = 0;
  function nudge(endpoint) {
    clearInterval(nudging);
    let still = 0, last = -1, lost = 0;
    nudging = setInterval(() => {
      const p = player();
      // Right after startup the page can also drop the whole request.
      if (!p?.getVideoData?.()?.video_id && !inAd()) {
        if (++lost > 5) return clearInterval(nudging);
        return void (lost % 2 === 0 && navigate(endpoint));
      }
      if (started()) return clearInterval(nudging);
      const at = document.querySelector('video')?.currentTime || 0;
      if (inAd() || (last >= 0 && at !== last)) still = 0;
      else if (p) {
        still++;
        const id = p.getVideoData?.()?.video_id;
        if (still < 4) p.playVideo();
        else if (id) { p.loadVideoById(id); clearInterval(nudging); }
      }
      last = at;
    }, 1500);
  }
  // YouTube serves two versions of the player bar; press whichever one is there.
  const press = (name, old) => {
    const b =
      $(`ytmusic-wiz-player-controls [class*="ytmusicPlayerControls${name}"] button`) ||
      $(`ytmusic-player-bar ${old}`);
    b?.click();
    return !!b;
  };
  const step = (by) => {
    const q = store().getState().queue;
    const to = q.selectedItemIndex + by;
    if (to >= 0 && to < q.items.length) store().dispatch({ type: 'SET_INDEX', payload: to });
  };
  const likeButton = () => $('ytmusic-player-bar #button-shape-like button') || $('like-button-view-model button');
  const isLiked = () => {
    const old = $('ytmusic-player-bar ytmusic-like-button-renderer');
    return old
      ? old.getAttribute('like-status') === 'LIKE'
      : $('like-button-view-model button')?.getAttribute('aria-pressed') === 'true';
  };

  const ops = {
    async browse({ id, params }) {
      return parse(await fetchApi('/browse', params ? { browseId: id, params } : { browseId: id }));
    },
    async more({ token: t, search }) {
      return parse(await fetchApi(search ? '/search' : '/browse', { continuation: t }));
    },
    async search({ query, params }) {
      return parse(await fetchApi('/search', params ? { query, params } : { query }));
    },
    // Long mixes and upload dates exist on YouTube itself, not in YouTube Music's search.
    // Asked without cookies, like the description below.
    async videos({ query, params, token: t, hl }) {
      const r = await fetch('/youtubei/v1/search?prettyPrint=false', {
        method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20261220.00.00', hl } }, ...(t ? { continuation: t } : { query, params }) }),
      });
      if (!r.ok) throw new Error('search ' + r.status);
      const items = [];
      let more = null;
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        const v = n.videoRenderer;
        // No length means a live stream.
        if (v?.videoId && v.lengthText) {
          const by = text(v.ownerText);
          items.push({
            title: text(v.title), by, dur: text(v.lengthText), art: thumb(v), play: { videoId: v.videoId }, row: true,
            sub: [by, text(v.publishedTimeText), text(v.shortViewCountText)].filter(Boolean).join(' • '),
          });
          return;
        }
        more ||= n.continuationCommand?.token || null;
        Object.values(n).forEach(walk);
      };
      walk(await r.json());
      return { items, more };
    },
    async suggest({ input }) {
      const j = await fetchApi('/music/get_search_suggestions', { input });
      return (j.contents || [])
        .flatMap((c) => c.searchSuggestionsSectionRenderer?.contents || [])
        .map((c) => text((c.searchSuggestionRenderer || c.historySuggestionRenderer)?.suggestion))
        .filter(Boolean);
    },
    // The text under a video, where long mixes list their songs.
    // YouTube Music does not pass the description on. YouTube itself does, and needs no
    // account for it, so no cookies are sent.
    async description({ videoId }) {
      const r = await fetch('/youtubei/v1/player?prettyPrint=false', {
        method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20261220.00.00' } }, videoId }),
      });
      if (!r.ok) throw new Error('player ' + r.status);
      return (await r.json()).videoDetails?.shortDescription ?? '';
    },
    async lyrics({ videoId }) {
      const j = await fetchApi('/next', { videoId });
      const tabs = j.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer
        ?.watchNextTabbedResultsRenderer?.tabs || [];
      const id = tabs.map((t) => t.tabRenderer?.endpoint?.browseEndpoint?.browseId).find((x) => x?.startsWith('MPLY'));
      if (!id) return null;
      const l = await fetchApi('/browse', { browseId: id });
      const s = l.contents?.sectionListRenderer?.contents?.[0]?.musicDescriptionShelfRenderer;
      return s ? { text: text(s.description), source: text(s.footer) } : null;
    },
    async enqueue({ videoId, next }) {
      const s = store();
      const q = s.getState().queue;
      if (!q.items.length) return ops.play({ videoId });
      const j = await fetchApi('/music/get_queue', { videoIds: [videoId], queueContextParams: q.queueContextParams });
      s.dispatch({
        type: 'ADD_ITEMS',
        payload: {
          nextQueueItemId: q.nextQueueItemId,
          index: next ? q.selectedItemIndex + 1 : q.items.length,
          items: j.queueDatas.map((d) => d.content).filter(Boolean),
          shuffleEnabled: false,
          shouldAssignIds: true,
        },
      });
      return true;
    },
    // The account's own playlists, with a mark on those that already hold the track.
    async playlists({ videoId }) {
      const j = await fetchApi('/playlist/get_add_to_playlist', { videoIds: [videoId] });
      const found = new Map();
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        const o = n.playlistAddToOptionRenderer;
        if (o?.playlistId && !found.has(o.playlistId)) {
          found.set(o.playlistId, {
            id: o.playlistId, title: text(o.title), sub: text(o.shortBylineText), art: thumb(o.thumbnail),
            has: o.containsSelectedVideos === 'ALL',
          });
        }
        Object.values(n).forEach(walk);
      };
      walk(j.contents);
      return [...found.values()];
    },
    async addto({ playlistId, videoId }) {
      const j = await fetchApi('/browse/edit_playlist', {
        playlistId, actions: [{ action: 'ACTION_ADD_VIDEO', addedVideoId: videoId }],
      });
      if (j.status !== 'STATUS_SUCCEEDED') throw new Error('YouTube Music не принял трек');
      return true;
    },
    async create({ title, videoId }) {
      const j = await fetchApi('/playlist/create', {
        title, privacyStatus: 'PRIVATE', ...(videoId ? { videoIds: [videoId] } : {}),
      });
      if (!j.playlistId) throw new Error('YouTube Music не создал плейлист');
      // YouTube needs a moment before a new playlist can be opened.
      for (let n = 0; n < 6; n++) {
        try {
          await fetchApi('/browse', { browseId: 'VL' + j.playlistId });
          return { id: j.playlistId, seen: true };
        } catch { await sleep(900); }
      }
      return { id: j.playlistId, seen: false };
    },
    play({ videoId, playlistId, params }) {
      const endpoint = videoId
        ? { watchEndpoint: { videoId, playlistId: playlistId || 'RDAMVM' + videoId, params } }
        : { watchPlaylistEndpoint: { playlistId, params } };
      navigate(endpoint);
      nudge(endpoint);
    },
    toggle() {
      const p = player();
      const v = document.querySelector('video');
      // The player ignores pauseVideo() during an ad; the video element does not.
      if (inAd() && v) return void (v.paused ? v.play() : v.pause());
      p.getPlayerState() === 1 ? p.pauseVideo() : p.playVideo();
    },
    next: () => { press('Next', '.next-button') || step(1); },
    prev: () => { press('Prev', '.previous-button') || step(-1); },
    shuffle: () => { press('Shuf', '.shuffle'); },
    repeat: () => {
      if (press('Repe', '.repeat')) return;
      const order = { NONE: 'ALL', ALL: 'ONE', ONE: 'NONE' };
      store().dispatch({ type: 'SET_REPEAT', payload: order[store().getState().queue.repeatMode] || 'ALL' });
    },
    like: () => { likeButton()?.click(); },
    seek: ({ to }) => player().seekTo(to, true),
    volume: ({ to }) => {
      const p = player();
      p.setVolume(to);
      to > 0 && p.isMuted?.() && p.unMute?.();
    },
    jump: ({ index }) => store().dispatch({ type: 'SET_INDEX', payload: index }),
    sound: (v) => {
      sound = {
        on: !!v.on, listen: !!v.listen, karaoke: !!v.karaoke, level: !!v.level, pitch: v.pitch !== false,
        pre: num(v.pre, -40, 15), gains: BANDS.map((_, n) => num(v.gains?.[n], -30, 30)),
        bass: num(v.bass, 0, 15), air: num(v.air, 0, 15), width: num(v.width, 0, 2, 1),
        balance: num(v.balance, -1, 1), reverb: num(v.reverb, 0, 1), speed: num(v.speed, 0.5, 2, 1),
      };
      applySound();
    },
    melody: () => send({ type: 'melody', guess: melody() }),
    spectrum: () => send({ type: 'spectrum', bars: spectrum() }),
    shown: ({ on }) => { document.documentElement.toggleAttribute('data-vea-shown', on); },
    hello: () => { sentQueue = sentState = ''; },
  };

  /* ---------- sound processing ---------- */

  // Everything arrives ready to use from the interface; see SOUND there for the meaning.
  const BANDS = [31, 63, 87, 125, 175, 250, 350, 500, 700, 1000, 1400, 2000, 2800, 4000, 5600, 8000, 11200, 16000];
  let sound = { on: false, listen: false, speed: 1, pitch: true };
  let audio = null; // built on first use: a page that never needs it keeps the plain path
  const sources = new WeakMap();
  const linear = (db) => 10 ** (db / 20);
  const num = (v, low, high, otherwise = 0) => (Number.isFinite(+v) ? Math.max(low, Math.min(high, +v)) : otherwise);

  function buildAudio() {
    const ctx = new AudioContext({ latencyHint: 'playback' });
    const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const filter = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    const line = (...nodes) => nodes.reduce((a, b) => (a.connect(b), b));
    const a = { ctx, video: null };

    a.pre = gain();
    a.pre.channelCount = 2; a.pre.channelCountMode = 'explicit'; // a mono track gets two sides too
    a.bands = BANDS.map((f, i) => filter('peaking', f, [1.2, 1.6][i] || 2.1));
    a.bass = filter('lowshelf', 90);
    a.air = filter('highshelf', 7000);
    const toned = line(a.pre, ...a.bands, a.bass, a.air);

    // Stereo width: each side is mixed from both. a.own / a.other hold the two amounts.
    const split = ctx.createChannelSplitter(2), join = ctx.createChannelMerger(2);
    a.own = [gain(1), gain(1)]; a.other = [gain(0), gain(0)];
    toned.connect(split);
    for (const s of [0, 1]) {
      split.connect(a.own[s], s); a.own[s].connect(join, 0, s);
      split.connect(a.other[s], 1 - s); a.other[s].connect(join, 0, s);
    }
    // Karaoke cancels what both sides share, drums' low end included: this brings that back.
    a.lows = gain(0);
    const mono = gain(0.5); mono.channelCount = 1; mono.channelCountMode = 'explicit';
    line(toned, mono, filter('lowpass', 130), a.lows); a.lows.connect(join, 0, 0); a.lows.connect(join, 0, 1);

    // For singing along: the recording itself, as what both sides share and what differs.
    a.tap = gain(); a.tap.channelCount = 2; a.tap.channelCountMode = 'explicit';
    const pair = ctx.createChannelSplitter(2); a.tap.connect(pair);
    const ear = (left, right) => {
      const sum = gain(), l = gain(left), r = gain(right), n = ctx.createAnalyser();
      sum.channelCount = 1; sum.channelCountMode = 'explicit';
      pair.connect(l, 0).connect(sum); pair.connect(r, 1).connect(sum); sum.connect(n);
      n.fftSize = 8192; n.smoothingTimeConstant = 0;
      return n;
    };
    a.middle = ear(0.5, 0.5); a.sides = ear(0.5, -0.5);

    a.pan = ctx.createStereoPanner();
    join.connect(a.pan);

    // Evening out loud and quiet passages, blended with the untouched signal.
    a.even = gain(0); a.plain = gain(1);
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -32; press.knee.value = 18; press.ratio.value = 4; press.attack.value = 0.01; press.release.value = 0.3;
    const mix = gain();
    line(a.pan, press, a.even, mix); line(a.pan, a.plain, mix);

    a.wet = gain(0); a.mix = mix;
    // Whatever is boosted, peaks are caught here instead of crackling.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -3; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.12;
    // The compressor adds 1.7 dB by itself and lets the first instant of a hit through: take
    // the one back and round off the other, so nothing ever leaves the -1..1 range.
    const trim = gain(linear(-1.7) / 4), soft = ctx.createWaveShaper();
    soft.curve = Float32Array.from({ length: 8193 }, (_, i) => {
      const v = (i / 4096 - 1) * 4, m = Math.abs(v);
      return Math.sign(v) * (m <= 0.85 ? m : 0.85 + 0.15 * Math.tanh((m - 0.85) / 0.15));
    });
    a.end = gain(); a.scope = ctx.createAnalyser();
    a.scope.fftSize = 4096; a.scope.smoothingTimeConstant = 0.72;
    line(mix, a.end); line(a.wet, a.end);
    line(a.end, limit, trim, soft, ctx.destination); soft.connect(a.scope);
    return a;
  }

  // A hall made of fading noise, darker towards its end. Only made once somebody wants it.
  function buildHall(a) {
    const { ctx } = a, rate = ctx.sampleRate, n = Math.round(rate * 2.6), hall = ctx.createBuffer(2, n, rate);
    for (let c = 0; c < 2; c++) {
      const d = hall.getChannelData(c);
      let soft = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n, dark = 0.55 - 0.45 * t;
        soft += ((Math.random() * 2 - 1) - soft) * dark;
        d[i] = soft * (1 - t) ** 3.2;
      }
    }
    a.hall = ctx.createConvolver(); a.hall.buffer = hall;
    const later = ctx.createDelay(0.1); later.delayTime.value = 0.018;
    a.mix.connect(later).connect(a.hall).connect(a.wet);
  }

  function applySound() {
    const video = document.querySelector('video');
    if (!video) return;
    applySpeed(video);
    if (!sound.on && !sound.listen && !audio) return;
    audio ||= buildAudio();
    // Rerouting into a stopped context would mute the track, so wait until it runs.
    if (audio.ctx.state !== 'running') return void audio.ctx.resume().then(applySound, () => {});
    let source = sources.get(video);
    if (!source) sources.set(video, (source = audio.ctx.createMediaElementSource(video)));
    if (audio.video !== video || audio.on !== sound.on || audio.listen !== sound.listen) {
      source.disconnect();
      source.connect(sound.on ? audio.pre : audio.ctx.destination);
      if (sound.listen) source.connect(audio.tap);
      audio.video = video; audio.on = sound.on; audio.listen = sound.listen;
    }
    if (!sound.on) return;
    if (sound.reverb > 0 && !audio.hall) buildHall(audio);
    const set = (param, v) => param.setTargetAtTime(v, audio.ctx.currentTime, 0.03);
    set(audio.pre.gain, linear(sound.pre));
    audio.bands.forEach((b, i) => set(b.gain, sound.gains[i]));
    set(audio.bass.gain, sound.bass); set(audio.air.gain, sound.air);
    const own = sound.karaoke ? 0.75 : (1 + sound.width) / 2, other = sound.karaoke ? -0.75 : (1 - sound.width) / 2;
    audio.own.forEach((g) => set(g.gain, own)); audio.other.forEach((g) => set(g.gain, other));
    set(audio.lows.gain, sound.karaoke ? 1.2 : 0);
    set(audio.pan.pan, sound.balance);
    set(audio.even.gain, sound.level ? 1.2 : 0); set(audio.plain.gain, sound.level ? 0.15 : 1);
    set(audio.wet.gain, sound.reverb * 0.9);
  }
  function applySpeed(video) {
    if (inAd()) return; // ads play as they are
    if (Math.abs(video.playbackRate - sound.speed) > 0.001) {
      player()?.setPlaybackRate?.(sound.speed);
      video.playbackRate = sound.speed;
    }
    video.preservesPitch = sound.pitch;
  }
  // Guesses the sung note. Vocals usually stand in the middle, so what the sides carry too is
  // taken away first; then each possible note is rated by how well its overtones are present.
  function melodyFrom(middle, sides, hz) {
    const N = middle.length, voice = new Float32Array(N);
    let total = 0, front = 0, all = 0;
    for (let i = Math.ceil(85 / hz); i < N && i * hz < 5000; i++) {
      const m = 10 ** (middle[i] / 20), s = 10 ** (sides[i] / 20), own = Math.max(0, m - 0.9 * s);
      voice[i] = Math.sqrt(own); total += voice[i];
      // Where voices are strong and basses are not: how much of the sound is in front?
      if (i * hz > 450 && i * hz < 3500) { front += own * own; all += m * m + s * s; }
    }
    if (total < 0.02) return null;
    // Only peaks count: steady noise between them says nothing about the pitch.
    const peak = (f) => {
      const at = f / hz, i = Math.round(at);
      return i > 0 && i < N - 1 ? Math.max(voice[i], voice[i - 1] * 0.8, voice[i + 1] * 0.8) : 0;
    };
    const rate = (note) => {
      const f = 440 * 2 ** ((note - 69) / 12);
      let sum = 0, between = 0;
      for (let h = 1; h <= 9 && f * h < 5000; h++) { sum += peak(f * h) * 0.86 ** (h - 1); between += peak(f * (h - 0.5)) * 0.86 ** (h - 1); }
      return sum - between * 0.75;
    };
    let best = 0, note = 0;
    const rated = [];
    for (let m = 45; m <= 81; m += 0.25) { const r = rate(m); rated.push([m, r]); if (r > best) { best = r; note = m; } }
    if (best <= 0) return null;
    // A second candidate nearly as good, other than an octave or a fifth, means guessing.
    const rival = Math.max(0, ...rated.filter(([m]) => { const d = Math.abs(m - note) % 12; return Math.min(d, 12 - d) > 1 && Math.abs(d - 7) > 0.6 && Math.abs(d - 5) > 0.6; }).map(([, r]) => r));
    const present = Math.min(1, Math.max(0, (front / (all + 1e-20) - 0.12) / 0.3)), clear = Math.min(1, Math.max(0, (1 - rival / best - 0.12) / 0.25));
    // Other notes that are nearly as likely; singing one of those is not counted as a mistake.
    const also = [];
    for (const [m, r] of [...rated].sort((x, y) => y[1] - x[1])) {
      if (r < best * 0.62 || also.length > 2) break;
      if ([note, ...also].every((o) => { const d = Math.abs(m - o) % 12; return Math.min(d, 12 - d) > 1; })) also.push(m);
    }
    return { note, also, sure: Math.round(present * clear * 100) / 100 };
  }
  function melody() {
    if (!audio?.listen || audio.ctx.state !== 'running') return null;
    const { middle, sides, ctx } = audio, a = new Float32Array(middle.frequencyBinCount), b = new Float32Array(a.length);
    middle.getFloatFrequencyData(a); sides.getFloatFrequencyData(b);
    return melodyFrom(a, b, ctx.sampleRate / middle.fftSize);
  }
  // 72 bars from 25 Hz to 18 kHz, evenly spread by ear, as dB rounded to save traffic.
  function spectrum() {
    if (!audio?.on || audio.ctx.state !== 'running') return [];
    const s = audio.scope, bins = new Float32Array(s.frequencyBinCount), hz = audio.ctx.sampleRate / s.fftSize;
    s.getFloatFrequencyData(bins);
    return Array.from({ length: 72 }, (_, i) => {
      const f = (k) => 25 * 720 ** (k / 72), from = Math.floor(f(i) / hz), to = Math.max(from + 1, Math.ceil(f(i + 1) / hz));
      let top = -120;
      for (let b = from; b < to && b < bins.length; b++) top = Math.max(top, bins[b]);
      return Math.round(top);
    });
  }

  /* ---------- state reports ---------- */

  // While nobody sees this page it only has to play: no layout, no covers, no large video.
  const lean = new CSSStyleSheet();
  lean.replaceSync('html:not([data-vea-shown]) ytmusic-app{display:none!important}');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, lean];
  let smallFor = '';
  function smallVideo(p, id) {
    if (!id || id === smallFor) return;
    smallFor = id;
    p.setPlaybackQualityRange?.('tiny', 'tiny');
  }

  let ready = false, sentState = '', sentQueue = '';

  const panel = (n) =>
    n.playlistPanelVideoRenderer ||
    n.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;

  // The queue entry can lack a picture for a while; the player itself always knows one.
  const cover = (id) => {
    if (!id) return '';
    const v = player()?.getPlayerResponse?.()?.videoDetails;
    return (v?.videoId === id && thumb(v)) || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  };

  function report() {
    const p = player();
    const s = store()?.getState();
    if (!s) return;
    // Once the queue runs out, the selection moves on into the autoplay suggestions.
    const list = [...(s.queue?.items || []), ...(s.queue?.automixItems || [])].map((i) => panel(i) || {});
    const at = s.queue?.selectedItemIndex ?? -1;
    const video = document.querySelector('video');
    if (video && ((sound.on || sound.listen) && audio?.video !== video || !inAd() && (Math.abs(video.playbackRate - sound.speed) > 0.001 || video.preservesPitch !== sound.pitch))) applySound();
    const data = p?.getVideoData?.() || {};
    smallVideo(p, data.video_id);
    // While the queue is being reshuffled the selection points at the wrong entry for a moment.
    const cur = list[at]?.videoId === data.video_id ? list[at] : list.find((i) => i.videoId === data.video_id) || list[at];
    const ad = inAd();
    const playing = p?.getPlayerState?.() === 1 || (ad && !!video && !video.paused && video.readyState > 2);

    const queueKey = list.map((i) => i.videoId).join() + '|' + at;
    if (queueKey !== sentQueue) {
      sentQueue = queueKey;
      send({
        type: 'queue', at,
        items: list.filter((i) => i.videoId).map((i) => ({
          videoId: i.videoId, title: text(i.title), sub: text(i.shortBylineText), dur: text(i.lengthText), art: thumb(i),
        })),
      });
    }
    const state = {
      type: 'state',
      logged: !!window.ytcfg?.get('LOGGED_IN'),
      id: cur?.videoId || data.video_id || '',
      title: text(cur?.title) || data.title || '',
      sub: text(cur?.shortBylineText) || data.author || '',
      // The long byline goes on with album, year or view counts: keep the artists only.
      links: artists(links([cur?.longBylineText])),
      art: thumb(cur) || cover(cur?.videoId || data.video_id),
      ad,
      playing,
      buffering: p?.getPlayerState?.() === 3,
      t: Math.round((p?.getCurrentTime?.() || 0) * 10) / 10,
      dur: p?.getDuration?.() || 0,
      rate: ad ? 1 : video?.playbackRate || 1,
      volume: p?.getVolume?.() ?? 100,
      liked: isLiked(),
      shuffle: !!s.queue?.shuffleEnabled,
      repeat: s.queue?.repeatMode || 'NONE',
    };
    const key = JSON.stringify(state);
    if (key !== sentState) {
      sentState = key;
      send(state);
    }
  }

  window.__vea = async ({ cmd, req, ...args }) => {
    try {
      if (!ready && cmd !== 'hello' && cmd !== 'shown') throw new Error('YouTube Music ещё загружается');
      const data = await ops[cmd](args);
      if (req) send({ type: 'reply', req, data: data ?? null });
    } catch (e) {
      if (req) send({ type: 'reply', req, error: reason(e) });
    }
    if (ready && cmd !== 'spectrum' && cmd !== 'melody') {
      if (cmd === 'hello') send({ type: 'ready', logged: !!window.ytcfg?.get('LOGGED_IN') });
      report();
      setTimeout(report, 250);
    }
  };

  const boot = setInterval(() => {
    // Playing before the page has finished loading leaves the track stuck at 0:00.
    if (document.readyState !== 'complete' || !app()?.networkManager || !store() || !window.ytcfg) return;
    clearInterval(boot);
    ready = true;
    send({ type: 'ready', fresh: true, logged: !!window.ytcfg.get('LOGGED_IN') });
    store().subscribe(() => queueMicrotask(report));
    setInterval(report, 500);
  }, 200);
})();
