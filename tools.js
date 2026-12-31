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
function icon(name) {
  const paths = {
    download: 'M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3',
    image: 'M4 4h16v16H4z M4 16l5-5 4 4 3-3 4 4 M9 8h.01',
    media: 'M4 10v4m4-8v12m4-15v18m4-15v12m4-8v4',
    text: 'M4 6h16M4 12h16M4 18h10',
    convert: 'M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4',
    arrow: 'M7 17 17 7M8 7h9v9'
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(svg.namespaceURI, 'path');
  p.setAttribute('d', paths[name] || paths.arrow); svg.append(p); return svg;
}
function fileDrop(form, label, accept, hint) {
  const wrap = el('div', '', 'field'), title = el('span', label);
  const zone = el('label', '', 'drop-zone'), file = el('input', '', 'file-input');
  file.type = 'file'; file.accept = accept; file.required = true;
  const prompt = el('strong', 'Click to upload or drag and drop'), detail = el('span', hint);
  zone.append(file, icon('image'), prompt, detail);
  file.addEventListener('change', () => {
    prompt.textContent = file.files[0]?.name || 'Click to upload or drag and drop';
    detail.textContent = file.files[0] ? 'Click to choose another file' : hint;
  });
  for (const event of ['dragenter','dragover']) zone.addEventListener(event, e => {
    e.preventDefault(); zone.classList.add('dragging');
  });
  for (const event of ['dragleave','drop']) zone.addEventListener(event, e => {
    e.preventDefault(); zone.classList.remove('dragging');
  });
  zone.addEventListener('drop', e => {
    if (e.dataTransfer.files.length) {
      file.files = e.dataTransfer.files; file.dispatchEvent(new Event('change'));
    }
  });
  wrap.append(title, zone); form.append(wrap); return file;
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
  const toolbar = el('div', '', 'catalog-toolbar'), filters = el('div', '', 'catalog-filters');
  toolbar.append(search, filters); content.append(toolbar);
  const grid = el('div', '', 'tool-grid'); content.append(grid);
  const entries = [{ path: '/', title: 'Media downloader', category: 'Download', description: 'Save public videos and images from supported platforms.' }, ...tools];
  let category = 'All';
  for (const name of ['All','Download','Images','Media','Text']) {
    const b = el('button', name, 'filter-chip'); b.type = 'button';
    b.setAttribute('aria-pressed', String(name === category));
    b.addEventListener('click', () => {
      category = name;
      for (const chip of filters.children) chip.setAttribute('aria-pressed', String(chip === b));
      show();
    });
    filters.append(b);
  }
  function show() {
    grid.replaceChildren();
    const q = search.value.toLowerCase().trim();
    for (const item of entries.filter(t => (category === 'All' || t.category === category) &&
      (t.title + ' ' + t.category + ' ' + t.description).toLowerCase().includes(q))) {
      const card = el('a', '', 'tool-card'); card.href = item.path;
      const top = el('div', '', 'card-top');
      top.append(el('span', item.category.toUpperCase(), 'category-badge'),
        icon(({ Download: 'download', Images: 'image', Media: 'media', Text: 'text' })[item.category]));
      card.append(top, el('strong', item.title), el('span', item.description));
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
  const form = el('form', '', 'tool-form');
  const file = fileDrop(form, 'Image file', tool.from ? '.' + tool.from : 'image/*',
    (tool.from ? tool.from.toUpperCase() : 'Image') + ' files supported (up to 20 MB)');
  const formats = select([['png','PNG'],['jpg','JPG'],['webp','WebP']], tool.to || 'png');
  const go = button('Convert image', 'submit');
  form.append(field('Output format', formats), go); content.append(form);
  const report = message(content);
  content.append(el('p', 'Conversion happens in your browser. Animated images use the first frame. JPG uses a white background.', 'help'));
  form.addEventListener('submit', async e => {
    e.preventDefault(); const f = file.files[0]; if (!f) return;
    if (f.size > 20 * 1024 * 1024) return report('Image exceeds the 20 MB limit.', true);
    if (tool.from && !f.name.toLowerCase().endsWith('.' + tool.from)) return report('Choose a ' + tool.from.toUpperCase() + ' file.', true);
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
  const form = el('form', '', 'tool-form');
  const file = fileDrop(form, 'Audio or video file', tool.from ? '.' + tool.from : 'audio/*,video/*',
    (tool.from ? tool.from.toUpperCase() : 'Audio or video') + ' files supported (up to 32 MB)');
  const format = select(['mp3','wav','flac','ogg','m4a','aac','mp4','webm','mkv','mov','gif'].map(x => [x,x.toUpperCase()]), tool.to || 'mp3');
  const go = button('Convert file', 'submit');
  form.append(field('Output format', format), go); content.append(form);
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
  input.placeholder = 'Enter text here…'; input.rows = 6; output.rows = 6; output.readOnly = true;
  output.placeholder = 'Transformed output will appear here…';
  let direction;
  if (['base64','url'].includes(tool.operation)) {
    const group = el('fieldset', '', 'direction-field'), legend = el('legend', 'Direction');
    const segments = el('div', '', 'direction-segments');
    direction = { value: 'decode' };
    for (const value of ['decode','encode']) {
      const label = el('label'), radio = el('input'); radio.type = 'radio'; radio.name = 'direction'; radio.value = value;
      radio.checked = value === direction.value;
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        direction.value = value;
        input.placeholder = 'Enter text to ' + value + '…';
      });
      label.append(radio, el('span', value[0].toUpperCase() + value.slice(1))); segments.append(label);
    }
    input.placeholder = 'Enter text to decode…';
    group.append(legend, segments); form.append(group);
  }
  const go = button('Transform', 'submit'), copy = el('button', 'Copy output', 'outline'); copy.type = 'button';
  const actions = el('div', '', 'tool-actions'); actions.append(go, copy);
  const inputField = el('div', '', 'field'), inputHead = el('div', '', 'field-heading'), controls = el('div', '', 'field-controls');
  const paste = el('button', 'Paste'), clear = el('button', 'Clear'); paste.type = clear.type = 'button';
  paste.addEventListener('click', async () => {
    try { input.value = await navigator.clipboard.readText(); input.focus(); }
    catch { report('Clipboard access is unavailable. Use Ctrl+V to paste.', true); input.focus(); }
  });
  clear.addEventListener('click', () => { input.value = output.value = ''; report(''); input.focus(); });
  controls.append(paste, clear); inputHead.append(el('span', 'Input'), controls);
  input.setAttribute('aria-label', 'Input'); output.setAttribute('aria-label', 'Output');
  inputField.append(inputHead, input);
  form.append(inputField, actions, field('Output', output)); content.append(form);
  const report = message(content);
  form.addEventListener('submit', e => {
    e.preventDefault();
    try { output.value = transformText(tool.operation, input.value, direction?.value); report('Done. All transformations run locally in your browser.'); }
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
    $('back-tools').hidden = false;
    $('tool-category').textContent = tool.category.toUpperCase();
    $('tool-title').textContent = tool.title; $('tool-description').textContent = tool.description;
    ({ photos, image: imageTool, media: mediaTool, text: textTool })[tool.kind]();
  }
  document.title = (tool?.title || 'All tools') + ' · Velo';
}
for (const a of document.querySelectorAll('nav a')) if (a.getAttribute('href') === path) a.setAttribute('aria-current', 'page');
