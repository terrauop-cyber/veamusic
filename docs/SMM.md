# Материалы для продвижения

Готовить к моменту, когда репозиторий станет публичным. Настройки репозитория меняет только
его владелец (terrauop-cyber).

## Настройки репозитория

**Description** (About):

> Lightweight YouTube Music client for Windows: synced lyrics, 18-band equalizer, karaoke, mini player, themes. Built with Rust + WebView2.

**Topics:** `youtube-music`, `youtube-music-client`, `music-player`, `windows`, `rust`, `webview2`,
`lyrics`, `synced-lyrics`, `equalizer`, `karaoke`, `mini-player`, `desktop-app`, `wallpaper-engine`

**Social preview** (Settings → General): загрузить `docs/social.png` (1280×640).

Из командной строки, под аккаунтом владельца:

```powershell
gh repo edit terrauop-cyber/veamusic --description "Lightweight YouTube Music client for Windows: synced lyrics, 18-band equalizer, karaoke, mini player, themes. Built with Rust + WebView2." --add-topic youtube-music,youtube-music-client,music-player,windows,rust,webview2,lyrics,synced-lyrics,equalizer,karaoke,mini-player,desktop-app,wallpaper-engine
```

## Посты

**Discord / Telegram (RU):**

> 🎵 VeaMusic 0.5.0 — лёгкий клиент YouTube Music для Windows.
> Тексты с подсветкой (даже для ремиксов и треков внутри часовых миксов), эквалайзер на 18 полос,
> караоке, мини-плеер, темы под твои обои. И новогодний снег ❄️
> Один exe: https://github.com/terrauop-cyber/veamusic/releases/latest

**Reddit / X (EN):**

> VeaMusic 0.5.0: a small YouTube Music client for Windows, written in Rust. Synced lyrics (also
> for remixes and songs inside hour-long mixes), 18-band EQ, karaoke, mini player, themes. One
> exe, no telemetry. Unofficial, not affiliated with Google.
> https://github.com/terrauop-cyber/veamusic

**TikTok / Reels (15 секунд):** 1) поиск фонка; 2) включить часовой микс, текст сам меняется на
следующем треке; 3) эквалайзер «Мощный бас»; 4) мини-плеер поверх игры; 5) снег и название.

Хэштеги: #youtubemusic #phonk #brazilianphonk #windows #musicplayer #opensource не ставить, пока
нет открытой лицензии.

## Перед открытием репозитория

- В `ui/app.js` (`EGGS`) есть пасхалки с именами и грубыми словами: их увидят все.
- `CLAUDE.md` содержит внутренние заметки команды.
- Выбрать лицензию (или явно оставить «все права защищены»).
