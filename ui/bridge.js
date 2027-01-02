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
        // The entry's own number in a playlist: the same track may be there twice.
        set: r.playlistItemData?.playlistSetVideoId,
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
        // Only the account's own playlists come with this one.
        if (k === 'musicEditablePlaylistDetailHeaderRenderer') out.editable = true;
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
  let held = false;
  function quiet() {
    if (inAd()) document.querySelector('video')?.pause(); else player()?.pauseVideo?.();
  }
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
  // MOVE_ITEM and REMOVE_ITEM leave the selected number as it was, so it would point at another
  // track. Selecting the same entry at its new place does not restart it.
  const keepCurrent = (action) => {
    const { items, selectedItemIndex: at } = store().getState().queue, cur = items[at];
    store().dispatch(action);
    const now = cur ? store().getState().queue.items.indexOf(cur) : -1;
    if (now >= 0 && now !== at) store().dispatch({ type: 'SET_INDEX', payload: now });
  };
  async function editList(playlistId, actions) {
    const j = await fetchApi('/browse/edit_playlist', { playlistId, actions });
    if (j.status !== 'STATUS_SUCCEEDED') throw new Error('YouTube Music не принял изменение');
    return true;
  }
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
    async enqueue({ videoId, next, at }) {
      const s = store();
      const q = s.getState().queue;
      if (!q.items.length) return ops.play({ videoId });
      const j = await fetchApi('/music/get_queue', { videoIds: [videoId], queueContextParams: q.queueContextParams });
      s.dispatch({
        type: 'ADD_ITEMS',
        payload: {
          nextQueueItemId: q.nextQueueItemId,
          index: at != null ? Math.min(at, q.items.length) : next ? q.selectedItemIndex + 1 : q.items.length,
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
    // Puts an entry before another one, or at the very end. Saved in the account.
    async reorder({ playlistId, set, before }) {
      const j = await fetchApi('/browse/edit_playlist', {
        playlistId, actions: [{ action: 'ACTION_MOVE_VIDEO_BEFORE', setVideoId: set, ...(before ? { movedSetVideoIdSuccessor: before } : {}) }],
      });
      if (j.status !== 'STATUS_SUCCEEDED') throw new Error('YouTube Music не принял новый порядок');
      return true;
    },
    // What a playlist holds, all pages. Only its own entries carry `set`: suggestions do not.
    async entries({ playlistId }) {
      const out = [];
      let page = parse(await fetchApi('/browse', { browseId: 'VL' + playlistId }));
      for (let n = 0; page && n < 60; n++) {
        out.push(...page.sections.flatMap((s) => s.items).filter((i) => i.set && i.play?.videoId));
        page = page.more ? parse(await fetchApi('/browse', { continuation: page.more })) : null;
      }
      return out;
    },
    async tracks({ playlistId }) { return (await ops.entries({ playlistId })).map((i) => i.play.videoId); },
    // A whole new order, saved in the account: from the end, each entry goes before the next one.
    async arrange({ playlistId, sets }) {
      const actions = sets.slice(0, -1).map((set, n) => ({ action: 'ACTION_MOVE_VIDEO_BEFORE', setVideoId: set, movedSetVideoIdSuccessor: sets[n + 1] })).reverse();
      for (let n = 0; n < actions.length; n += 100) await editList(playlistId, actions.slice(n, n + 100));
      return true;
    },
    // Several at once, for the edit mode of a playlist. The caller leaves out what is already
    // there: YouTube refuses the whole request over one duplicate.
    async addmany({ playlistId, videoIds }) {
      return editList(playlistId, videoIds.map((v) => ({ action: 'ACTION_ADD_VIDEO', addedVideoId: v })));
    },
    async removefrom({ playlistId, items }) {
      return editList(playlistId, items.map((i) => ({ action: 'ACTION_REMOVE_VIDEO', setVideoId: i.set, removedVideoId: i.videoId })));
    },
    async create({ title, videoId, videoIds = videoId ? [videoId] : null }) {
      const j = await fetchApi('/playlist/create', {
        title, privacyStatus: 'PRIVATE', ...(videoIds ? { videoIds } : {}),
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
    // Drag and drop in our queue panel. Only the queue proper: autoplay suggestions are not in `items`.
    move: ({ from, to }) => {
      const n = store().getState().queue.items.length;
      if (from >= 0 && from < n && to >= 0 && to < n && from !== to) keepCurrent({ type: 'MOVE_ITEM', payload: { fromIndex: from, toIndex: to } });
    },
    remove: ({ index }) => {
      if (index >= 0 && index < store().getState().queue.items.length) keepCurrent({ type: 'REMOVE_ITEM', payload: index });
    },
    sound: (v) => sound.set(v),
    melody: () => send({ type: 'melody', guess: sound.melody() }),
    spectrum: () => send({ type: 'spectrum', bars: sound.spectrum() }),
    shown: ({ on }) => { document.documentElement.toggleAttribute('data-vea-shown', on); },
    hello: () => { sentQueue = sentState = ''; },
    // The app plays a song of its own: this page stays quiet until it is needed again.
    hold: () => { held = true; clearInterval(nudging); quiet(); },
    release: () => { held = false; sentQueue = sentState = ''; },
  };

  // The equalizer and the rest come from sound.js, which is placed before this code.
  const sound = veaSound({
    find: () => document.querySelector('video'),
    skip: inAd, // ads play as they are
    rate: (v) => player()?.setPlaybackRate?.(v),
  });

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
    sound.check(video);
    const data = p?.getVideoData?.() || {};
    smallVideo(p, data.video_id);
    // While the queue is being reshuffled the selection points at the wrong entry for a moment.
    const cur = list[at]?.videoId === data.video_id ? list[at] : list.find((i) => i.videoId === data.video_id) || list[at];
    const ad = inAd();
    const playing = p?.getPlayerState?.() === 1 || (ad && !!video && !video.paused && video.readyState > 2);

    // Unless the user is on this page and pressed play here.
    if (held && playing && !document.documentElement.hasAttribute('data-vea-shown')) quiet();

    const own = s.queue?.items?.length || 0;
    const queueKey = list.map((i) => i.videoId).join() + '|' + at + '|' + own;
    if (queueKey !== sentQueue) {
      sentQueue = queueKey;
      send({
        type: 'queue', at, own,
        // n: the entry's place in YouTube's queue.
        items: list.map((i, n) => ({ ...i, n })).filter((i) => i.videoId).map((i) => ({
          n: i.n,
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
