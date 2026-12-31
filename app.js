'use strict';
const $ = id => document.getElementById(id);
let media = null, selected = null, busy = false, requestId = 0;
const modes = [...document.querySelectorAll('input[name="mode"]')];
const mode = () => modes.find(input => input.checked)?.value || 'both';
function status(message = '', error = false, loading = false) {
  $('status-text').textContent = message;
  $('status').hidden = !message;
  $('status').classList.toggle('error', error);
  $('status').classList.toggle('loading', loading && !error);
}
function setBusy(value) {
  busy = value;
  for (const id of ['submit', 'selected', 'url', 'paste']) $(id).disabled = value;
  for (const input of modes) input.disabled = value;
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
const imageUrls = new Set();
function clearResults() {
  media = null; selected = null; $('result').hidden = true; $('image-results').hidden = true;
  $('image-gallery').replaceChildren(); $('image-status').textContent = '';
  for (const url of imageUrls) URL.revokeObjectURL(url);
  imageUrls.clear();
}
async function findVideo(url) {
  const response = await post('/api/info', { url });
  return response.json();
}
async function findImages(url) {
  const response = await post('/api/photos', { url });
  return response.json();
}
async function showImages(urls) {
  const gallery = $('image-gallery'), report = $('image-status');
  let loaded = 0;
  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const blob = await response.blob(), href = URL.createObjectURL(blob);
      imageUrls.add(href);
      const card = document.createElement('div'), img = document.createElement('img'), link = document.createElement('a');
      card.className = 'photo-card'; img.src = href; img.alt = 'Post image ' + (loaded + 1);
      link.className = 'outline'; link.href = href;
      link.download = 'velo-image-' + (loaded + 1) + '.' + ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' }[blob.type] || 'jpg');
      link.textContent = 'Download image'; card.append(img, link); gallery.append(card); loaded++;
      report.textContent = 'Loaded ' + loaded + ' of ' + urls.length + ' images…';
    } catch { /* A source CDN may expire or block a request. */ }
  }
  report.textContent = loaded ? loaded + ' image(s) ready' + (loaded < urls.length ? '. Some images were unavailable.' : '.') :
    'Images could not be retrieved. The source may require sign-in.';
}
$('form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  clearResults();
  const id = ++requestId;
  const url = $('url').value.trim(), type = mode();
  setBusy(true); status('Checking the source…', false, true);
  try {
    const [video, images] = await Promise.allSettled([
      type !== 'images' ? findVideo(url) : Promise.resolve(null),
      type !== 'video' ? findImages(url) : Promise.resolve(null)
    ]);
    if (id !== requestId) return;
    const messages = [];
    if (type !== 'images') {
      if (video.status === 'fulfilled' && video.value) render(video.value);
      else messages.push('Video unavailable. ' + (video.reason?.message || 'No video was found.'));
    }
    if (type !== 'video') {
      $('image-results').hidden = false;
      if (images.status === 'fulfilled' && images.value?.photos?.length) {
        $('image-status').textContent = 'Loading images…';
        await showImages(images.value.photos);
      } else {
        $('image-status').textContent = images.reason?.message || 'No public images were found.';
      }
    }
    status(messages.join(' '), !!messages.length);
  } catch (e) { status(e.message, true); }
  finally { setBusy(false); }
});
$('url').addEventListener('input', () => {
  if (!busy) { clearResults(); status(); }
});
function syncNavigation() {
  for (const link of document.querySelectorAll('[data-mode]')) {
    if (location.pathname === '/' && link.dataset.mode === mode()) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}
for (const input of modes) input.addEventListener('change', () => { clearResults(); status(); syncNavigation(); });
for (const link of document.querySelectorAll('[data-mode]')) link.addEventListener('click', event => {
  if (location.pathname !== '/' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const input = modes.find(item => item.value === link.dataset.mode);
  if (input && !busy) { input.checked = true; input.dispatchEvent(new Event('change')); }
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
const params = new URLSearchParams(location.search), initial = params.get('url');
if (initial) $('url').value = initial;
const initialMode = params.get('mode');
if (initialMode) for (const input of modes) if (input.value === initialMode) input.checked = true;
if (initial) history.replaceState(null, '', initialMode ? '/?mode=' + encodeURIComponent(initialMode) : '/');
syncNavigation();
