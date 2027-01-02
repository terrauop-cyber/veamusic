**English** · [Русский](README.ru.md)

<p align="center"><img src="docs/social.png" alt="VeaMusic: a YouTube Music client for Windows" width="100%"></p>

# VeaMusic

A light YouTube Music client for Windows with its own interface, synced lyrics, an 18-band
equalizer, karaoke and themes that follow your desktop. Made by **69studios**.

**[Download the latest version](https://github.com/terrauop-cyber/veamusic/releases/latest)**:
one file, `veamusic.exe`. Put it anywhere and open it.

![A phonk playlist with lyrics](docs/screenshots/phonk.png)

![Your playlists](docs/screenshots/playlists.png)

![Search and synced lyrics](docs/screenshots/main.png)

## New in 0.12.1

- **Sorting a playlist:** date added, your own, by title, artist or length, reversed. "Save this order" writes it to your account.
- The edit button is now a small pencil; no more glow around it.

## New in 0.12

- **Edit a playlist.** The button inside your own playlist lets you pick several tracks, delete them or move them to another or a new playlist.
- **Your own order.** Drag tracks in your playlist with the mouse; the order is saved to your account.
- **The queue by hand.** Drag tracks inside the queue, drop tracks from search and playlists into it, remove them with the cross.

## New in 0.11

- **Spotify looks like the rest of VeaMusic.** Library, search, playlists, albums and artists are
  drawn by VeaMusic; Spotify's own page works out of sight and appears only to sign in, or with the
  "Spotify page" button. At rest it takes about 200 MB of memory, more for a moment while loading.

## New in 0.10

- **Spotify.** Settings → Spotify → "Connect Spotify", then sign in on Spotify's own page inside the
  window. The bar below, mini player, tray, shortcuts, lyrics and the Discord button work with it,
  and only one player sounds at a time. The equalizer and karaoke do not: Spotify's sound is
  protected. While its page is open it needs about 300 MB more memory.

## New in 0.9

- **Songs to a Discord music bot.** Put the channel's link into Settings → Discord, and songs, albums
  and playlists get a Discord button. It opens the channel in your Discord and sends
  `m!play <link>` in your name. "Send right away" can be switched off: then you press Enter
  yourself. Discord dislikes automatic sending, so do not press it too often. Right-click the button in the player bar for skip, pause, resume
  and queue. The prefix can be changed, and shortcuts can be set on the Keys page.

## New in 0.8

- **Music from osu!.** Settings → osu! → "Songs from osu!". Every song of the installed game gets its
  own section with covers and search, and also shows up in the main search. Both osu!(lazer) and the
  older osu! work, the folder is found by itself or chosen by hand. The game's files are only read.
- Equalizer, lyrics, karaoke, hotkeys, tray and mini player work with these songs too.

## New in 0.7

- **Latin transcription** of lyrics written in other scripts: Japanese, Korean, Chinese, Greek,
  Arabic and more. Made by Google, only while it is on.
- Translation, transcription and **karaoke** are small buttons beside the "Lyrics" tab.

## New in 0.6

- **Long mixes in search.** The new "Mixes" tab finds hour-long compilations, and a few of them
  also appear among all results.
- **Search filters.** Author, genre, length and upload year. The year is when the video was
  uploaded to YouTube, and the genre is added to the search words.
- **The window always drags again.** A quick click on the title bar could leave it stuck until a
  restart. The mini player can also be pulled by its cover.
- **New Year snow** can be switched off in Themes as well as in Settings.
- A new easter egg in search.

## What it does

| | |
| --- | --- |
| **Lyrics** | Line-by-line sync, translation, remixes, sped up and slowed versions, songs inside long mixes |
| **Search** | Long mixes; filters by author, genre, length and upload year (these search YouTube itself, without your account) |
| **Sound** | 18-band equalizer, presets, bass, stereo width, reverb, speed, volume levelling |
| **Karaoke** | Voice removal, microphone with echo, scoring of notes and lines |
| **Window** | Mini player, tray, global shortcuts, full-window "now playing" |
| **Looks** | Own palettes, cover colour, Vealo and Wallpaper Engine themes, New Year snow |
| **Sharing** | Copy a link for a Discord bot, YouTube Music, YouTube, youtu.be or with the title; save the cover |
| **Languages** | English, Українська, Русский, Español, Português, Deutsch, Français, 中文, 日本語 |

| Lyrics on the whole window | Equalizer |
| --- | --- |
| ![Lyrics](docs/screenshots/lyrics.png) | ![Equalizer](docs/screenshots/eq.png) |

| Settings | Themes |
| --- | --- |
| ![Settings](docs/screenshots/settings.png) | ![Themes](docs/screenshots/themes.png) |

| Shortcuts | Version and updates |
| --- | --- |
| ![Shortcuts](docs/screenshots/shortcuts.png) | ![Version](docs/screenshots/settings-version.png) |

## Requirements

- Windows 10 or 11 with the Microsoft Edge WebView2 Runtime (part of Windows 11).
- A Google account for your playlists, likes and history. Search and playback work without it.

The program is not code-signed, so Windows SmartScreen may warn about an unknown publisher.

## Rules of use

1. VeaMusic is an unofficial client. It is **not affiliated with, endorsed by or sponsored by
   Google or YouTube**. "YouTube" and "YouTube Music" are trademarks of Google LLC.
2. Follow the [YouTube Terms of Service](https://www.youtube.com/t/terms). Using an
   unofficial client is at your own risk.
3. Music, covers and lyrics belong to their authors and rights holders. Download or share only
   what you have the right to. The "Download" button opens a third-party website, ytgogo.com,
   which VeaMusic does not control.
4. Do not sell the program or present it as your own. Credit **69studios**.
5. The program comes as is, without warranty.

No open-source licence has been granted: all rights stay with the authors. Ask them before you
reuse code.

## Privacy

VeaMusic has no server of its own and collects no statistics.

| Where | What is sent | When |
| --- | --- | --- |
| Google / YouTube | Everything the YouTube Music site itself sends; the video id of a long mix to read its description; the search words, to find long mixes and apply filters (the last two without your cookies) | While you use it |
| [LRCLIB](https://lrclib.net) | Title, artist and length of a track | Lyrics search; can be turned off |
| Google Translate | Lines of the lyrics | Only while translation or transcription is on |
| GitHub | A request for the latest version number | Only when you press the version in Settings |
| Image hosts of YouTube | A request for the cover | Showing or saving a cover |

Sign-in happens on Google's own page. The session is kept in `%LOCALAPPDATA%\VeaMusic`.

## Reporting a problem

Open an issue with your Windows version, the VeaMusic version (bottom of Settings) and what you
did. For sign-in trouble attach the report from **Settings → Sign-in report**; it holds no email
or password. Never post passwords, cookies or the contents of the data folder.

## Building

Only Rust (`x86_64-pc-windows-gnu`) is needed:

```powershell
.\build.ps1                          # dist\VeaMusic\veamusic.exe
.\release.ps1 -NotesFile notes.md    # publish the version from Cargo.toml
```

## How it is put together

| File | What it does |
| --- | --- |
| `src/main.rs` | Window, two WebView2 views (interface and hidden YT Music), messages between them |
| `src/vealo.rs`, `src/engine.rs` | Vealo theme and Wallpaper Engine wallpaper, read only |
| `src/hotkeys.rs` | Global shortcuts and clipboard |
| `src/cover.rs`, `src/download.rs` | Saving a cover; the "Download" button |
| `src/instance.rs`, `src/mixer.rs`, `src/locale.rs`, `src/loader.rs` | One copy at a time, volume mixer name, Windows country, built-in WebView2 loader |
| `ui/app.js`, `ui/app.css` | Interface, lyrics, themes |
| `ui/extras.js` | Link types, cover, version check, snow, tracklists |
| `ui/bridge.js` | Runs inside the YT Music page: data and player control |
| `ui/i18n.js`, `ui/mini.*` | Languages; the mini player |

`ui/bridge.js` relies on the internals of the YouTube Music site. If something stops working
after the site changes, fix it there; the official page stays available from the menu.
