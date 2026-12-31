'use strict';
/* ---------- what kind of link "share" copies ---------- */
const WATCH = 'https://www.youtube.com/watch?v=';
const LINKS = {
  discord: [tx('Для Discord-бота: m!play'), (id) => `m!play ${WATCH}${id}`],
  music: ['YouTube Music', (id) => `https://music.youtube.com/watch?v=${id}`],
  youtube: ['YouTube', (id) => WATCH + id],
  short: [tx('Короткая: youtu.be'), (id) => `https://youtu.be/${id}`],
  titled: [tx('Название и ссылка'), (id, title, sub) => `${[sub.split(' • ')[0], title].filter(Boolean).join(' — ')}\n${WATCH}${id}`],
};
function shareLink() {
  if (!state.id) return;
  const [, make] = LINKS[prefs.linkType] || LINKS.discord;
  copiedText = tx('Ссылка скопирована');
  if (state.spotify) {
    const link = spotifyLink(), kind = prefs.linkType || 'discord';
    return link && post({ op: 'copy', text: kind === 'discord' ? 'm!play ' + link : kind === 'titled' ? `${state.sub} — ${state.title}\n${link}` : link });
  }
  post({ op: 'copy', text: make(state.id, state.title || '', state.sub || '') });
}

/* ---------- the cover as a picture file ---------- */
// The largest picture first: not every video has each size.
function coverUrls(url) {
  if (state.local) return ['/osu/art/' + state.id.slice(4), url];
  const video = url.match(/i\.ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\//)?.[1];
  if (!video) return [sized(url, 1200), url];
  return [...['maxresdefault', 'sddefault'].map((n) => `https://i.ytimg.com/vi/${video}/${n}.jpg`), url];
}
async function saveCover() {
  const url = state.art, name = [(state.sub || '').split(' • ')[0], state.title].filter(Boolean).join(' - ');
  if (!url || state.ad) return toast(tx('Сейчас нечего скачивать'));
  for (const at of coverUrls(url)) {
    try {
      const r = await fetch(at);
      if (!r.ok) continue;
      const picture = await createImageBitmap(await r.blob());
      const c = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
      c.getContext('2d').drawImage(picture, 0, 0); picture.close();
      return post({ op: 'cover', name, data: c.toDataURL('image/jpeg', 0.95).split(',')[1] });
    } catch { /* try the next size */ }
  }
  toast(tx('Не удалось скачать обложку'));
}

/* ---------- version ---------- */
const LATEST = 'https://api.github.com/repos/terrauop-cyber/veamusic/releases/latest';
let update = { step: 'idle' };
// Compared as numbers: 0.10.0 is newer than 0.9.0.
const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.replace(/^v/, '').split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
async function checkUpdate() {
  if (update.step === 'checking' || !about.version) return;
  const tell = (next) => { update = next; const row = $('#version'); if (row) row.replaceWith(versionRow()); };
  tell({ step: 'checking' });
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(LATEST, { signal: stop.signal });
    // 404 while the repository is private: that says nothing about the version.
    if (!r.ok) throw new Error('releases ' + r.status);
    const tag = String((await r.json()).tag_name || '');
    if (!/^v?\d+\.\d+/.test(tag)) throw new Error('releases: tag');
    tell(newer(tag, about.version) ? { step: 'new', tag } : { step: 'latest' });
  } catch { tell({ step: 'failed' }); }
  clearTimeout(timer);
}
function versionRow() {
  const note = {
    idle: tx('Нажми, чтобы проверить обновления'),
    checking: tx('Проверяю…'),
    latest: tx('Установлена актуальная версия'),
    new: tx('Есть новая версия {0}', update.tag),
    failed: tx('Не удалось проверить обновления'),
  }[update.step];
  return h('div', { id: 'version' },
    h('button', { class: 'version', onclick: checkUpdate }, h('b', {}, tx('Версия {0}', about.version || '?')), h('small', {}, note)),
    update.step === 'new' && h('button', { class: 'pill main', onclick: () => post({ op: 'releases' }) }, icon('download'), tx('Открыть страницу загрузки')));
}

/* ---------- New Year snow ---------- */
// Without the graphics card every repaint costs processor time, so this is deliberately
// modest: a few flakes on a half-size canvas, ten steps a second, and nothing at all while
// the window is not in front.
const snow = (() => {
  const canvas = document.getElementById('snow'), x = canvas.getContext('2d');
  let flakes = [], timer = 0;
  // Either the window or the page inside it has the keyboard while VeaMusic is in front.
  let frame = false, page = true;
  // Unless chosen by hand, it falls from the middle of December to the middle of January.
  const season = () => { const d = new Date(); return (d.getMonth() === 11 && d.getDate() >= 15) || (d.getMonth() === 0 && d.getDate() <= 14); };
  const wanted = () => prefs.snow ?? season();
  const fit = () => { canvas.width = Math.ceil(innerWidth / 2); canvas.height = Math.ceil(innerHeight / 2); };
  const flake = (y) => ({ x: Math.random() * canvas.width, y: y ?? Math.random() * canvas.height, r: 0.6 + Math.random() * 1.1, a: Math.random() * 6.3 });
  function step() {
    x.clearRect(0, 0, canvas.width, canvas.height);
    x.beginPath();
    for (const f of flakes) {
      f.a += 0.12; f.y += f.r * 1.7; f.x += Math.sin(f.a) * 0.5;
      if (f.y > canvas.height + 2) Object.assign(f, flake(-2));
      x.moveTo(f.x + f.r, f.y); x.arc(f.x, f.y, f.r, 0, 6.3);
    }
    x.fill();
  }
  function sync() {
    const on = wanted() && (frame || page) && !document.hidden && !document.body.classList.contains('site') && !matchMedia('(prefers-reduced-motion:reduce)').matches;
    canvas.hidden = !wanted();
    if (on && !timer) {
      fit(); if (!flakes.length) flakes = Array.from({ length: 45 }, () => flake());
      // White flakes would vanish on a light theme.
      x.fillStyle = document.documentElement.style.colorScheme === 'light' ? '#7d93c9' : '#fff';
      step(); timer = setInterval(step, 100);
    }
    if (!on && timer) { clearInterval(timer); timer = 0; }
  }
  addEventListener('resize', () => { if (timer) { fit(); x.fillStyle = document.documentElement.style.colorScheme === 'light' ? '#7d93c9' : '#fff'; } });
  document.addEventListener('visibilitychange', sync);
  // The page's own focus: the window's says "lost" while the keyboard is inside the page.
  addEventListener('blur', () => { page = false; sync(); });
  addEventListener('focus', () => { page = true; sync(); });
  return { wanted, sync, window(on) { frame = on; sync(); }, running: () => !!timer, restart() { clearInterval(timer); timer = 0; sync(); } };
})();

/* ---------- long mixes: which song is playing ---------- */
const STAMP = /[[(]?\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b[\])]?/;
const tidy = (t) => t.replace(/https?:\/\/\S+/g, '').replace(/^[\s\-–—|:.•►▶➤]+|[\s\-–—|:•]+$/g, '').replace(/^\d{1,3}\s*[.)]\s*/, '').trim();
// A tracklist from a description: with times when it has them, otherwise numbered
// "Artist - Song" lines, among which the listener picks by hand.
function tracklist(description, length) {
  const lines = String(description || '').split('\n');
  const timed = [];
  for (const line of lines) {
    const m = line.match(STAMP);
    if (!m) continue;
    const start = (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3];
    // "0:00 - 3:15 Song" gives both ends of a song: keep the first.
    const name = tidy(line.replace(new RegExp(STAMP, 'g'), ' '));
    if (name && start < length && (!timed.length || start > timed.at(-1).start)) timed.push({ start, name });
  }
  if (timed.length >= 3) return timed.map((t, i) => ({ ...t, dur: (timed[i + 1]?.start ?? length) - t.start }));
  const numbered = lines.flatMap((line) => {
    const m = line.match(/^\s*\d{1,3}\s*[.)]\s*(.+?\s[-–—]\s.+)$/);
    return m ? [{ start: null, name: tidy(m[1]), dur: 0 }] : [];
  });
  return numbered.length >= 3 ? numbered : [];
}
