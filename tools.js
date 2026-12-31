import { tools } from '/catalog.mjs';
import { transformText } from '/text-tools.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text = '', cls = '') => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const path = location.pathname.replace(/\/$/, '') || '/';
const tool = tools.find(t => t.path === path);
const content = $('tool-content');
const button = (text, type = 'button') => {
  const b = el('button', text, 'primary'); b.type = type; return b;
};
function field(label, input) {
  const wrap = el('label', '', 'field'); wrap.append(el('span', label), input); return wrap;
}
function message(parent) {
  const p = el('p', '', 'tool-status'); p.setAttribute('role', 'status'); parent.append(p);
  return (text, error = false) => { p.textContent = text; p.classList.toggle('error', error); };
}
function select(values, initial) {
  const s = el('select');
  for (const [value, label] of values) { const o = el('option', label); o.value = value; s.append(o); }
  if (initial) s.value = initial;
  return s;
}
function save(blob, name) {
  const href = URL.createObjectURL(blob), a = el('a');
  a.href = href; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}
async function request(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw Error(data.error || 'The request could not be completed.');
  }
  return res;
}
function catalog() {
  $('tool-category').textContent = 'VELO TOOLKIT';
  $('tool-title').textContent = 'All tools';
  $('tool-description').textContent = 'Choose a downloader or converter to get started.';
  const search = el('input'); search.type = 'search'; search.placeholder = 'Search tools…'; search.setAttribute('aria-label', 'Search tools');
  content.append(search);
  const grid = el('div', '', 'tool-grid'); content.append(grid);
  const entries = [{ path: '/', title: 'Media downloader', category: 'Download', description: 'Save public videos and images from supported platforms.' }, ...tools];
  function show() {
    grid.replaceChildren();
    const q = search.value.toLowerCase().trim();
    for (const item of entries.filter(t => (t.title + ' ' + t.category + ' ' + t.description).toLowerCase().includes(q))) {
      const card = el('a', '', 'tool-card'); card.href = item.path;
      card.append(el('span', item.category, 'eyebrow'), el('strong', item.title), el('span', item.description));
      grid.append(card);
    }
    if (!grid.children.length) grid.append(el('p', 'No matching tools.'));
  }
  search.addEventListener('input', show); show();
}
function photos() {
  const form = el('form', '', 'tool-form'), input = el('input');
  input.type = 'url'; input.required = true; input.placeholder = 'Paste a public post URL';
  const submit = button('Find photos', 'submit');
  form.append(field('Post link', input), submit); content.append(form);
  const report = message(content), gallery = el('div', '', 'photo-grid'); content.append(gallery);
  form.addEventListener('submit', async e => {
    e.preventDefault(); submit.disabled = true; gallery.replaceChildren(); report('Checking the post…');
    try {
      const res = await request('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: input.value.trim() }) });
      const { photos: urls } = await res.json();
      let loaded = 0;
      for (const url of urls) {
        try {
          const image = await request(url), blob = await image.blob();
          const href = URL.createObjectURL(blob), card = el('div', '', 'photo-card');
          const img = el('img'); img.src = href; img.alt = 'Post photo ' + (loaded + 1);
          const a = el('a', 'Download photo', 'outline'); a.href = href;
          a.download = 'velo-photo-' + (loaded + 1) + '.' + ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' }[blob.type] || 'jpg');
          card.append(img, a); gallery.append(card); loaded++;
          report('Loaded ' + loaded + ' of ' + urls.length + ' photos…');
        } catch { /* Some CDN links may expire. */ }
      }
      report(loaded ? loaded + ' photo(s) ready. Some posts may expose only a preview.' : 'Photos could not be retrieved. The platform may require sign-in.', !loaded);
    } catch (err) { report(err.message, true); }
    finally { submit.disabled = false; }
  });
  content.append(el('p', 'Public access varies by platform. Private posts and sign-in restrictions are unsupported.', 'help'));
}
function imageTool() {
  const form = el('form', '', 'tool-form'), file = el('input');
  file.type = 'file'; file.accept = 'image/*'; file.required = true;
  const formats = select([['png','PNG'],['jpg','JPG'],['webp','WebP']], tool.to || 'png');
  const go = button('Convert image', 'submit');
  form.append(field('Image file', file), field('Output format', formats), go); content.append(form);
  const report = message(content);
  content.append(el('p', 'Conversion happens in your browser. Animated images use the first frame. JPG uses a white background.', 'help'));
  form.addEventListener('submit', async e => {
    e.preventDefault(); const f = file.files[0]; if (!f) return;
    const href = URL.createObjectURL(f), image = new Image(); go.disabled = true; report('Converting…');
    try {
      image.src = href; await image.decode();
      if (image.width * image.height > 30_000_000) throw Error('Image exceeds the 30 megapixel limit.');
      const canvas = el('canvas'); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d'); if (!ctx) throw Error('Canvas is unavailable.');
      if (formats.value === 'jpg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      ctx.drawImage(image, 0, 0);
      const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[formats.value];
      const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, .92));
      if (!blob || blob.type !== mime) throw Error('This browser cannot encode that format.');
      save(blob, f.name.replace(/\.[^.]*$/, '') + '.' + formats.value); report('Download started.');
    } catch (err) { report(err.message || 'Could not read this image.', true); }
    finally { URL.revokeObjectURL(href); go.disabled = false; }
  });
}
function mediaTool() {
  const form = el('form', '', 'tool-form'), file = el('input'); file.type = 'file'; file.required = true;
  if (tool.from) file.accept = '.' + tool.from;
  const format = select(['mp3','wav','flac','ogg','m4a','aac','mp4','webm','mkv','mov','gif'].map(x => [x,x.toUpperCase()]), tool.to || 'mp3');
  const go = button('Convert file', 'submit');
  form.append(field('Audio or video file', file), field('Output format', format), go); content.append(form);
  const report = message(content);
  content.append(el('p', 'Files are sent to the server for conversion. Limit 32 MB and 10 minutes of output. Video formats require a video stream.', 'help'));
  form.addEventListener('submit', async e => {
    e.preventDefault(); const f = file.files[0]; if (!f) return;
    if (f.size > 32 * 1024 * 1024) return report('File exceeds the 32 MB limit.', true);
    go.disabled = true; report('Uploading and converting…');
    const target = format.value;
    try {
      const res = await request('/api/convert?target=' + target, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
      save(await res.blob(), f.name.replace(/\.[^.]*$/, '') + '.' + target); report('Download started.');
    } catch (err) { report(err.message, true); }
    finally { go.disabled = false; }
  });
}
function textTool() {
  const form = el('form', '', 'tool-form'), input = el('textarea'), output = el('textarea');
  input.placeholder = 'Paste your text here'; input.rows = 9; output.rows = 9; output.readOnly = true;
  let direction;
  if (['base64','url'].includes(tool.operation)) {
    direction = select([['encode','Encode'],['decode','Decode']]); form.append(field('Direction', direction));
  }
  const go = button('Transform', 'submit'), copy = el('button', 'Copy output', 'outline'); copy.type = 'button';
  const actions = el('div', '', 'tool-actions'); actions.append(go, copy);
  form.append(field('Input', input), actions, field('Output', output)); content.append(form);
  const report = message(content);
  form.addEventListener('submit', e => {
    e.preventDefault();
    try { output.value = transformText(tool.operation, input.value, direction?.value); report('Done.'); }
    catch (err) { output.value = ''; report(err.message || 'Invalid input.', true); }
  });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(output.value); report('Copied.'); }
    catch { output.select(); report('Select and copy the output manually.', true); }
  });
}
if (path !== '/') {
  $('video-page').hidden = true; $('tool-page').hidden = false;
  if (path === '/tools') catalog();
  else if (tool) {
    $('tool-category').textContent = tool.category.toUpperCase();
    $('tool-title').textContent = tool.title; $('tool-description').textContent = tool.description;
    ({ photos, image: imageTool, media: mediaTool, text: textTool })[tool.kind]();
  }
  document.title = (tool?.title || 'All tools') + ' · Velo';
}
for (const a of document.querySelectorAll('nav a')) if (a.getAttribute('href') === path) a.setAttribute('aria-current', 'page');
