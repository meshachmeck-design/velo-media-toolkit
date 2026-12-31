'use strict';
const $ = id => document.getElementById(id);
let media = null, selected = null, busy = false, requestId = 0;
function status(message = '', error = false, loading = false) {
  $('status-text').textContent = message;
  $('status').hidden = !message;
  $('status').classList.toggle('error', error);
  $('status').classList.toggle('loading', loading && !error);
}
function setBusy(value) {
  busy = value;
  for (const id of ['submit', 'selected', 'url', 'paste']) $(id).disabled = value;
}
async function post(path, data) {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw Error(result.error || 'The local server could not complete the request.');
  }
  return response;
}
function duration(seconds) {
  const n = Math.floor(seconds);
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}
function render(data) {
  media = data;
  selected = data.formats[0]?.format || null;
  $('title').textContent = data.title;
  const iconFiles = {
    Instagram: 'instagram-mono.svg', YouTube: 'youtube-mono.svg', Facebook: 'facebook-mono.svg',
    TikTok: 'tiktok.svg', 'X / Twitter': 'x.svg', Vimeo: 'vimeo.svg', Pinterest: 'pinterest.svg',
    Reddit: 'reddit.svg', Twitch: 'twitch.svg', Dailymotion: 'dailymotion.svg',
    'Internet Archive': 'internetarchive.svg', Bluesky: 'bluesky.svg', Bilibili: 'bilibili.svg'
  };
  const sub = $('sub');
  sub.replaceChildren();
  if (data.titleSource === 'source caption') sub.append(document.createTextNode('Source caption · '));
  if (data.author) sub.append(document.createTextNode(data.author + ' · '));
  if (iconFiles[data.platform]) {
    const icon = document.createElement('img');
    icon.src = '/icons/' + iconFiles[data.platform];
    icon.alt = '';
    icon.className = 'source-icon';
    sub.append(icon);
  }
  sub.append(document.createTextNode(data.platform || ''));
  const img = $('thumb');
  img.hidden = true;
  img.onload = () => { img.hidden = false; };
  img.onerror = () => { img.hidden = true; };
  if (data.thumbnail) img.src = data.thumbnail;
  else img.removeAttribute('src');
  $('duration').hidden = !data.duration;
  $('duration').textContent = data.duration ? duration(data.duration) : '';
  const formats = $('formats');
  formats.replaceChildren();
  for (const choice of data.formats) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chip' + (choice.format === selected ? ' active' : '');
    button.textContent = choice.label;
    button.setAttribute('aria-pressed', String(choice.format === selected));
    button.addEventListener('click', () => {
      selected = choice.format;
      $('selected-label').textContent = choice.format === 'mp3' ? 'Download MP3' : 'Download MP4';
      for (const chip of formats.children) {
        chip.classList.toggle('active', chip === button);
        chip.setAttribute('aria-pressed', String(chip === button));
      }
    });
    formats.append(button);
  }
  $('selected-label').textContent = selected === 'mp3' ? 'Download MP3' : 'Download MP4';
  $('result').hidden = false;
}
$('form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  media = null; selected = null; $('result').hidden = true;
  const id = ++requestId;
  setBusy(true); status('Checking video and available formats…', false, true);
  try {
    const response = await post('/api/info', { url: $('url').value.trim() });
    const data = await response.json();
    if (id === requestId) { render(data); status(); }
  } catch (e) { status(e.message, true); }
  finally { setBusy(false); }
});
$('url').addEventListener('input', () => {
  if (!busy) { media = null; selected = null; $('result').hidden = true; status(); }
});
$('paste').addEventListener('click', async () => {
  try {
    const value = await navigator.clipboard.readText();
    if (value) { $('url').value = value.trim(); $('url').dispatchEvent(new Event('input')); $('url').focus(); }
  } catch { status('Clipboard access is unavailable. Paste with Ctrl+V.', true); $('url').focus(); }
});
async function download(format) {
  if (!media || !format || busy) return;
  setBusy(true); status('Preparing your file. Large videos may take several minutes…', false, true);
  try {
    const ext = format === 'mp3' ? 'mp3' : 'mp4';
    let base = Array.from(media.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim()).slice(0, 140).join('').replace(/[. ]+$/, '') || 'video';
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(base)) base = '_' + base;
    const filename = base + '.' + ext;
    const response = await post('/api/download', { id: media.id, format });
    const blob = await response.blob();
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
    status('Download started.');
  } catch (e) { status(e.message, true); }
  finally { setBusy(false); }
}
$('selected').addEventListener('click', () => download(selected));
$('extension').addEventListener('click', () => $('extension-dialog').showModal());
$('close').addEventListener('click', () => $('extension-dialog').close());
const initial = new URLSearchParams(location.search).get('url');
if (initial) { $('url').value = initial; history.replaceState(null, '', '/'); }
