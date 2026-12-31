'use strict';
/* ---------- commands for a music bot in Discord ---------- */
// The app opens the channel, pastes the command and, unless switched off, sends it.
const DISCORD_LINK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(?:@me|\d{15,21})\/\d{15,21}(?:[/?#].*)?$/;
const discordOn = () => DISCORD_LINK.test(prefs.discord || '');
const botPrefix = () => prefs.botPrefix ?? 'm!';
function toDiscord(text) {
  if (!discordOn()) { toast(tx('Сначала укажи канал Discord в настройках')); return go({ settings: true }); }
  post({ op: 'discord', link: prefs.discord, text: botPrefix() + text, send: prefs.botSend !== false });
}
const trackToDiscord = (id) => toDiscord('play ' + WATCH + id);
function playingToDiscord() {
  if (state.local) return toast(tx('Песни из osu! боту не отправить: у них нет ссылки'));
  if (state.spotify) return state.track ? toDiscord('play ' + spotifyLink()) : toast(tx('У этого трека нет ссылки'));
  if (!state.id || state.ad) return toast(tx('Сначала включи трек'));
  trackToDiscord(state.id);
}
// Mixes that YouTube makes for one listener open for nobody else, and neither do likes.
const sharedList = (id) => !!id && !/^(RD|LM$|LL$|SE$)/.test(id);
const discordButton = (name, act) => h('button', { class: 'icon', title: name, 'aria-label': name, onclick: (e) => { e.stopPropagation(); act(); } }, icon('discord'));

const BOT = [['skip', 'next', tx('Пропустить трек у бота')], ['pause', 'pause', tx('Пауза у бота')], ['resume', 'play', tx('Продолжить у бота')], ['queue', 'library', tx('Показать очередь бота')]];
function botMenu(anchor) {
  const again = picker?.anchor === anchor;
  closePicker();
  if (again) return;
  const line = (pic, name, act) => h('button', { onclick: () => { closePicker(); act(); } }, h('div', { class: 'art' }, icon(pic)), h('span', {}, name));
  const box = h('div', { class: 'picker', role: 'dialog', 'aria-label': 'Discord' }, h('div', { class: 't' }, 'Discord'),
    h('div', { class: 'plist' }, line('discord', tx('Играющий трек в очередь бота'), playingToDiscord), ...BOT.map(([cmd, pic, name]) => line(pic, name, () => toDiscord(cmd)))));
  picker = { box, anchor }; placeSpotify();
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePicker(); anchor.focus(); } });
  document.body.append(box);
  const a = anchor.getBoundingClientRect(), b = box.getBoundingClientRect();
  box.style.left = Math.max(10, Math.min(a.left, innerWidth - b.width - 10)) + 'px';
  box.style.top = Math.max(10, a.top - b.height - 6) + 'px';
}
function paintDiscord() { const b = $('#todiscord'); b.hidden = !discordOn(); b.disabled = !state.id || !!state.ad || !!state.local; }
function discordSettings() {
  const note = h('small', {});
  const say = () => {
    const typed = (prefs.discord || '').trim();
    note.textContent = !typed ? tx('В Discord: правый клик по каналу, «Копировать ссылку»') : discordOn() ? tx('Канал указан. Кнопка Discord появилась у треков') : tx('Это не похоже на ссылку на канал');
    note.classList.toggle('bad', !!typed && !discordOn());
  };
  const field = (key, value, name, wide) => h('input', { class: 'dc' + (wide ? ' wide' : ''), type: 'text', value, maxlength: wide ? 200 : 12, autocomplete: 'off', spellcheck: 'false', 'aria-label': name, placeholder: wide ? 'https://discord.com/channels/…' : 'm!', oninput: (e) => { prefs[key] = e.target.value.trim(); save(); say(); paintDiscord(); } });
  say();
  return [h('h2', {}, 'Discord'),
    h('label', { class: 'opt' }, h('span', {}, tx('Канал с музыкальным ботом'), note), field('discord', prefs.discord || '', tx('Канал с музыкальным ботом'), true)),
    h('label', { class: 'opt' }, h('span', {}, tx('Префикс команд бота'), h('small', {}, tx('Например, {0}play и ссылка на трек', botPrefix()))), field('botPrefix', botPrefix(), tx('Префикс команд бота'))),
    h('label', { class: 'opt' }, h('span', {}, tx('Отправлять сразу'), h('small', {}, tx('Сообщение уйдёт от твоего имени. Discord не любит автоматическую отправку, поэтому не жми часто. Если выключить, Enter нажимаешь ты'))), h('input', { type: 'checkbox', checked: prefs.botSend !== false, onchange: (e) => { prefs.botSend = e.target.checked; save(); } }))];
}
function onDiscord(how) {
  toast({ sent: tx('Отправлено боту в Discord'), pasted: tx('Команда вставлена, нажми Enter в Discord'), copied: tx('Discord не открылся вовремя. Команда скопирована: вставь её через Ctrl+V'),
    noapp: tx('Приложение Discord не найдено. Команда скопирована'), link: tx('Это не похоже на ссылку на канал') }[how] || tx('Не удалось скопировать'));
}
