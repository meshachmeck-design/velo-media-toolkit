import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdtemp, stat, rm } from 'node:fs/promises';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { videoTitle } from './metadata.mjs';
import { fetchPhotos, fetchImage, pageUrl } from './photos.mjs';
import { convertMedia, mediaTargets } from './convert.mjs';
import { tools } from './catalog.mjs';
import { createLimiter } from './limits.mjs';
import { sources as allowed } from './sources.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const python = process.env.VELO_PYTHON || path.join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const port = Number(process.env.PORT || 8765);
const publicMode = process.env.VELO_PUBLIC === '1' || !!process.env.RENDER_EXTERNAL_HOSTNAME;
const publicHost = process.env.RENDER_EXTERNAL_HOSTNAME || process.env.VELO_PUBLIC_HOST || '';
const password = process.env.VELO_ACCESS_PASSWORD || '';
const anonymous = publicMode && process.env.VELO_ALLOW_ANONYMOUS === '1';
if (publicMode && (!publicHost || (!anonymous && password.length < 12))) {
  throw Error('Public mode requires VELO_ACCESS_PASSWORD (at least 12 characters) and a public hostname.');
}
const allowRequest = createLimiter();
const photoSessions = new Map();
const sessions = new Map();
const pendingInfo = new Map();
const CACHE_MS = 10 * 60_000;
const iconNames = ['instagram-mono.svg', 'youtube-mono.svg', 'facebook-mono.svg', 'tiktok.svg', 'x.svg', 'vimeo.svg', 'pinterest.svg',
  'reddit.svg', 'twitch.svg', 'dailymotion.svg', 'internetarchive.svg', 'bluesky.svg', 'bilibili.svg'];
// Read the small static files once. Conditional requests can then be answered without disk I/O.
const assets = new Map();
for (const [url, file, type] of [
  ['/', 'index.html', 'text/html; charset=utf-8'], ['/favicon.svg', 'favicon.svg', 'image/svg+xml'],
  ['/tools.js', 'tools.js', 'text/javascript; charset=utf-8'],
  ['/catalog.mjs', 'catalog.mjs', 'text/javascript; charset=utf-8'],
  ['/text-tools.mjs', 'text-tools.mjs', 'text/javascript; charset=utf-8'],
  ['/style.css', 'style.css', 'text/css'],
  ['/app.js', 'app.js', 'text/javascript'], ['/extension.zip', 'extension.zip', 'application/zip'],
  ...iconNames.map(name => ['/icons/' + name, 'icons/' + name, 'image/svg+xml'])
]) {
  const data = readFileSync(path.join(root, file));
  const etag = '"' + createHash('sha256').update(data).digest('hex').slice(0, 20) + '"';
  assets.set(url, { data, type, etag });
}
let active = 0;
function sourceUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) throw Error('Enter a valid video URL.');
  let u;
  try { u = new URL(value); } catch { throw Error('Enter a full video URL.'); }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.port || !Object.hasOwn(allowed, u.hostname))
    throw Error('Use a supported platform’s video link.');
  const h = u.hostname, p = u.pathname;
  if (allowed[h] === 'YouTube' && !(h === 'youtu.be' ? /^\/[\w-]{11}\/?$/.test(p) :
      (p === '/watch' && /^[\w-]{11}$/.test(u.searchParams.get('v') || '')) || /^\/(shorts|live|embed)\/[\w-]{11}\/?$/.test(p)))
    throw Error('Use a link to an individual YouTube video.');
  if (allowed[h] === 'Internet Archive' && !/^\/(details|embed)\/[^/]+/.test(p))
    throw Error('Use an Internet Archive video item link.');
  if (p === '/') throw Error('Use a link to an individual video.');
  u.protocol = 'https:';
  u.hash = '';
  return { url: u.href, platform: allowed[h] };
}
function run(args, timeout = 120000) {
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-m', 'yt_dlp', '--no-config', '--no-playlist', '--no-progress', '--no-warnings',
      '--socket-timeout', '12', '--extractor-retries', '1', '--retries', '2',
      '--js-runtimes', 'node', ...args], { windowsHide: true, cwd: root });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill(); reject(Error('The source took too long to respond.')); }, timeout);
    child.stdout.on('data', b => {
      out += b.toString();
      if (out.length > 20_000_000) { child.kill(); reject(Error('Source response is too large.')); }
    });
    child.stderr.on('data', b => { err = (err + b.toString()).slice(-6000); });
    child.on('error', e => { clearTimeout(timer); reject(Error(e.code === 'ENOENT' ? 'Run setup.ps1 first to install the downloader.' : e.message)); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(Error(err.replace(/\x1b\[[0-9;]*m/g, '').trim().split('\n').filter(Boolean).at(-1)?.replace(/^ERROR:\s*/, '') || 'The source could not be downloaded.'));
    });
  });
}
function dailymotionInfo(url) {
  const u = new URL(url);
  const id = u.hostname === 'dai.ly' ? u.pathname.split('/')[1] : u.pathname.match(/\/video\/([A-Za-z0-9]+)/)?.[1];
  if (!id || !/^[A-Za-z0-9]{5,30}$/.test(id)) throw Error('Use a Dailymotion video link.');
  return new Promise((resolve, reject) => {
    const child = spawn(python, [path.join(root, 'dailymotion.py'), id], { windowsHide: true, cwd: root });
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(Error('Dailymotion took too long to respond.')); }, 45000);
    child.stdout.on('data', b => {
      out += b.toString();
      if (out.length > 2_000_000) { child.kill(); reject(Error('Source response is too large.')); }
    });
    child.stderr.resume();
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) return reject(Error('Dailymotion is unavailable.'));
      try {
        const info = JSON.parse(out);
        if (info.error) return reject(Error(info.error));
        resolve(out);
      } catch { reject(Error('Dailymotion returned an invalid response.')); }
    });
  });
}
let ffmpegPromise;
function ffmpegLocation() {
  if (process.env.VELO_FFMPEG) return process.env.VELO_FFMPEG;
  if (ffmpegPromise) return ffmpegPromise;
  ffmpegPromise = new Promise((resolve, reject) => {
    const p = spawn(python, ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], { windowsHide: true });
    let out = '';
    p.stdout.on('data', b => out += b.toString());
    p.on('error', reject);
    p.on('close', c => c === 0 && out.trim() ? resolve(out.trim()) : reject(Error('FFmpeg is missing. Run setup.ps1.')));
  }).catch(error => { ffmpegPromise = null; throw error; });
  return ffmpegPromise;
}
function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function body(req) {
  let s = '';
  for await (const b of req) { s += b; if (s.length > 4096) throw Error('Request is too large.'); }
  try { return JSON.parse(s); } catch { throw Error('Invalid JSON request.'); }
}
function prune() { for (const [id, s] of sessions) if (Date.now() - s.time > 15 * 60_000) sessions.delete(id); }
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 * 1024 ? 0 : 1) + ' GB';
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(bytes >= 100 * 1024 * 1024 ? 0 : 1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}
async function getInfo(url, platform) {
  prune();
  for (const session of sessions.values()) {
    if (session.url === url && Date.now() - session.time < CACHE_MS) return session.result;
  }
  if (pendingInfo.has(url)) return pendingInfo.get(url);
  if (active >= 2) throw Error('Another request is running. Try again shortly.');
  active++;
  const promise = (async () => {
    try {
      let raw;
      try {
        raw = await run(['--no-check-formats', '--dump-single-json', '--skip-download', '--', url], 45000);
      } catch (error) {
        if (platform !== 'Dailymotion' || !/No video formats found/i.test(error.message)) throw error;
        raw = await dailymotionInfo(url);
      }
      const info = JSON.parse(raw);
      if (info._type === 'playlist' || !Array.isArray(info.formats) || info.extractor_key === 'Generic')
        throw Error('This link does not resolve to a supported single video.');
      if (anonymous && (!Number.isFinite(info.duration) || info.duration > 600 || info.is_live))
        throw Error('Public downloads are limited to videos up to 10 minutes long.');
      // Some archives omit codec names even for valid video files.
      const videoFormats = info.formats.filter(f => f.vcodec && f.vcodec !== 'none' && Number.isFinite(f.height) && f.height > 0);
      const heights = [...new Set(videoFormats.map(f => f.height))].sort((a,b) => b-a);
      const audioFormats = info.formats.filter(f => f.acodec && f.acodec !== 'none');
      const audioSize = audioFormats.reduce((best, f) => {
        const size = f.filesize || f.filesize_approx || 0;
        return size > best ? size : best;
      }, 0);
      const formats = heights.map(height => {
        const candidates = videoFormats.filter(f => f.height === height);
        const preferred = candidates.find(f => f.ext === 'mp4') || candidates[0];
        const videoSize = preferred?.filesize || preferred?.filesize_approx ||
          (Number.isFinite(preferred?.tbr) && Number.isFinite(info.duration) ? preferred.tbr * 1000 * info.duration / 8 : 0);
        const size = videoSize + audioSize;
        const label = height + 'p MP4' + (size > 0 ? ' · ' + formatBytes(size) : '');
        return { format: String(height), label };
      });
      const audio = audioFormats.length > 0;
      if (audio) {
        const preferredAudio = audioFormats.reduce((best, f) => {
          const currentRate = f.tbr || 0;
          return currentRate > (best?.tbr || 0) ? f : best;
        }, audioFormats[0]);
        const estimatedAudioSize = audioSize ||
          (Number.isFinite(preferredAudio?.tbr) && Number.isFinite(info.duration)
            ? preferredAudio.tbr * 1000 * info.duration / 8
            : Number.isFinite(info.duration) ? 192_000 * info.duration / 8 : 0);
        formats.push({ format: 'mp3', label: 'MP3 audio' + (estimatedAudioSize > 0 ? ' · ' + formatBytes(estimatedAudioSize) : '') });
      }
      if (!heights.length) throw Error('No downloadable video streams found.');
      if (sessions.size >= 40) sessions.delete(sessions.keys().next().value);
      const id = randomUUID();
      const thumbSource = thumbnailUrl(info.thumbnail);
      const author = info.channel || info.uploader || '';
      const result = { id, ...videoTitle({ ...info, platform }), author: /@/.test(author) ? '' : author, platform,
        thumbnail: thumbSource ? '/api/thumb/' + id : null, duration: info.duration || null, heights, formats, audio };
      sessions.set(id, { url, platform, heights, audio, thumbnail: thumbSource, time: Date.now(), result,
        raw: Buffer.byteLength(raw) <= 3_000_000 ? raw : null });
      return result;
    } finally { active--; pendingInfo.delete(url); }
  })();
  pendingInfo.set(url, promise);
  return promise;
}
function thumbnailUrl(value) {
  try {
    const u = new URL(value);
    const domains = ['ytimg.com', 'googleusercontent.com', 'fbcdn.net', 'cdninstagram.com', 'fbsbx.com',
      'vimeocdn.com', 'twimg.com', 'pinimg.com', 'tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com',
      'archive.org', 'dmcdn.net', 'redditmedia.com', 'redd.it', 'jtvnw.net', 'hdslb.com', 'biliimg.com', 'bsky.app', 'bsky.network'];
    return u.protocol === 'https:' && !u.port && !u.username && !u.password &&
      domains.some(d => u.hostname === d || u.hostname.endsWith('.' + d)) ? u.href : null;
  } catch { return null; }
}
async function sendThumbnail(res, id) {
  prune();
  let url = sessions.get(id)?.thumbnail;
  if (!url) return json(res, 404, { error: 'Thumbnail unavailable.' });
  try {
    for (let i = 0; i < 4; i++) {
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
      if (response.status >= 300 && response.status < 400) {
        url = thumbnailUrl(new URL(response.headers.get('location'), url).href);
        if (!url) break;
        continue;
      }
      const type = response.headers.get('content-type')?.split(';')[0];
      if (!response.ok || !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(type)) break;
      const chunks = [];
      let length = 0;
      for await (const chunk of response.body) {
        length += chunk.length;
        if (length > 4_000_000) throw Error('Thumbnail too large.');
        chunks.push(chunk);
      }
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=300' });
      return res.end(Buffer.concat(chunks));
    }
  } catch {}
  return json(res, 404, { error: 'Thumbnail unavailable.' });
}
const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host;
    const localHosts = ['127.0.0.1:' + port, 'localhost:' + port];
    if (!(publicMode ? host === publicHost : localHosts.includes(host))) return json(res, 403, { error: 'Invalid host.' });
    if (publicMode && !anonymous) {
      const expected = Buffer.from('velo:' + password);
      let supplied = Buffer.alloc(0);
      if (req.headers.authorization?.startsWith('Basic ')) supplied = Buffer.from(req.headers.authorization.slice(6), 'base64');
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Velo", charset="UTF-8"', 'Cache-Control': 'no-store' });
        return res.end('Sign in to Velo.');
      }
    }
    if (req.headers.origin && req.headers.origin !== (publicMode ? 'https://' : 'http://') + host) return json(res, 403, { error: 'Invalid origin.' });
    const pathname = new URL(req.url, 'http://' + host).pathname;
    if (anonymous && pathname.startsWith('/api/') && pathname !== '/api/health') {
      // Render appends the client address to X-Forwarded-For. Global limits
      // still apply if a different proxy permits spoofed addresses.
      const client = (process.env.RENDER_EXTERNAL_HOSTNAME
        ? String(req.headers['x-forwarded-for'] || '').split(',').at(-1)?.trim()
        : '') || req.socket.remoteAddress || 'unknown';
      const light = req.method === 'GET' && /^\/api\/(photo|thumb)\//.test(pathname);
      if (!allowRequest(client.slice(0, 100), light)) {
        res.setHeader('Retry-After', '60');
        return json(res, 429, { error: 'The free service is busy. Please try again later.' });
      }
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    if (req.method === 'GET') {
      if (pathname === '/download/photos') {
        res.writeHead(302, { Location: '/?mode=images', 'Cache-Control': 'no-store' });
        return res.end();
      }
      if (pathname === '/api/health') return json(res, 200, { ok: true });
      const photo = pathname.match(/^\/api\/photo\/([a-f0-9-]{36})\/(\d{1,2})$/);
      if (photo) {
        const session = photoSessions.get(photo[1]);
        if (!session || Date.now() - session.time > CACHE_MS || !session.urls[Number(photo[2])])
          return json(res, 404, { error: 'Photo result expired.' });
        if (active >= 2) return json(res, 429, { error: 'Another request is running. Try again shortly.' });
        active++;
        try {
          const { data, type } = await fetchImage(session.urls[Number(photo[2])]);
          const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' }[type];
          const headers = { 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': 'no-store' };
          if (new URL(req.url, 'http://' + host).searchParams.has('download'))
            headers['Content-Disposition'] = 'attachment; filename="velo-photo-' + (Number(photo[2]) + 1) + '.' + ext + '"';
          res.writeHead(200, headers); return res.end(data);
        } finally { active--; }
      }
      if (/^\/api\/thumb\/[a-f0-9-]{36}$/.test(pathname)) {
        if (active >= 2) return json(res, 429, { error: 'Another request is running. Try again shortly.' });
        active++;
        try { return await sendThumbnail(res, pathname.split('/').at(-1)); }
        finally { active--; }
      }
      const page = pathname === '/tools' || tools.some(tool => tool.path === pathname) ? '/' : pathname;
      const asset = assets.get(page);
      if (!asset) return json(res, 404, { error: 'Not found.' });
      const headers = { 'Content-Type': asset.type, ETag: asset.etag, 'Cache-Control': 'no-cache' };
      if (req.headers['if-none-match'] === asset.etag) { res.writeHead(304, headers); return res.end(); }
      res.writeHead(200, headers); return res.end(asset.data);
    }
    if (req.method === 'POST' && pathname === '/api/convert') {
      if (active >= 2) return json(res, 429, { error: 'Another request is running. Try again shortly.' });
      if (!req.headers['content-type']?.startsWith('application/octet-stream')) return json(res, 415, { error: 'File upload required.' });
      const target = new URL(req.url, 'http://' + host).searchParams.get('target');
      if (!Object.hasOwn(mediaTargets, target)) return json(res, 400, { error: 'Unsupported output format.' });
      active++;
      try { return await convertMedia(req, res, target, await ffmpegLocation()); }
      finally { active--; }
    }
    if (req.method !== 'POST' || !['/api/info', '/api/download', '/api/photos'].includes(pathname)) return json(res, 404, { error: 'Not found.' });
    if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'JSON required.' });
    const input = await body(req);
    if (pathname === '/api/photos') {
      const url = pageUrl(input.url);
      if (active >= 2) return json(res, 429, { error: 'Another request is running. Try again shortly.' });
      active++;
      try {
        const urls = await fetchPhotos(url);
        for (const [id, s] of photoSessions) if (Date.now() - s.time > CACHE_MS) photoSessions.delete(id);
        if (photoSessions.size >= 40) photoSessions.delete(photoSessions.keys().next().value);
        const id = randomUUID();
        photoSessions.set(id, { urls, time: Date.now() });
        return json(res, 200, { photos: urls.map((_, i) => '/api/photo/' + id + '/' + i) });
      } finally { active--; }
    }
    if (pathname === '/api/info') {
      const { url, platform } = sourceUrl(input.url);
      return json(res, 200, await getInfo(url, platform));
    }
    if (active >= 2) return json(res, 429, { error: 'Another request is running. Try again shortly.' });
    prune();
    const session = sessions.get(input.id);
    if (!session) return json(res, 400, { error: 'This result expired. Check the link again.' });
    const isAudio = input.format === 'mp3';
    const height = Number(input.format);
    if (isAudio ? !session.audio : !session.heights.includes(height)) return json(res, 400, { error: 'Format unavailable.' });
    active++;
    let dir;
    try {
      dir = await mkdtemp(path.join(tmpdir(), 'velo-'));
      const ffmpeg = await ffmpegLocation();
      const options = ['--ffmpeg-location', ffmpeg, '-o', path.join(dir, 'video.%(ext)s')];
      if (anonymous) options.push('--max-filesize', '100M');
      if (isAudio) options.push('-f', 'bestaudio/best', '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '0');
      else options.push('-f', `bestvideo[height=${height}][ext=mp4]+bestaudio[ext=m4a]/best[height=${height}][ext=mp4]/bestvideo[height=${height}]+bestaudio/best[height=${height}]`, '--merge-output-format', 'mp4', '--remux-video', 'mp4');
      let usedCache = false;
      if (session.raw && Date.now() - session.time < CACHE_MS) {
        const infoFile = path.join(dir, 'info.json');
        await writeFile(infoFile, session.raw, 'utf8');
        try {
          await run([...options, '--no-simulate', '--load-info-json', infoFile], 15 * 60_000);
          usedCache = true;
        } catch {
          // Stream URLs may have expired. Refresh them from the source.
        }
      }
      if (!usedCache && session.platform === 'Dailymotion') {
        const infoFile = path.join(dir, 'refreshed.json');
        await writeFile(infoFile, await dailymotionInfo(session.url), 'utf8');
        await run([...options, '--no-simulate', '--load-info-json', infoFile], 15 * 60_000);
        usedCache = true;
      }
      if (!usedCache) await run([...options, '--', session.url], 15 * 60_000);
      const ext = isAudio ? 'mp3' : 'mp4';
      const file = path.join(dir, 'video.' + ext);
      if (!existsSync(file)) throw Error('The requested file could not be converted.');
      const size = (await stat(file)).size;
      if (anonymous && size > 100 * 1024 * 1024) throw Error('Public downloads are limited to 100 MB.');
      const baseName = Array.from(session.result.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim()).slice(0, 140).join('').replace(/[. ]+$/, '') || 'video';
      const name = baseName + '.' + ext;
      const encoded = encodeURIComponent(name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
      res.writeHead(200, { 'Content-Type': isAudio ? 'audio/mpeg' : 'video/mp4', 'Content-Length': size,
        'Content-Disposition': 'attachment; filename="velo.' + ext + '"; filename*=UTF-8' + String.fromCharCode(39,39) + encoded, 'Cache-Control': 'no-store' });
      await new Promise((resolve, reject) => {
        const stream = createReadStream(file);
        stream.on('error', reject); res.on('close', () => { stream.destroy(); resolve(); }); stream.pipe(res);
      });
    } finally { active--; if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {}); }
  } catch (e) {
    if (!res.headersSent) json(res, 400, { error: String(e.message || e).slice(0, 500) });
    else res.destroy();
  }
});
server.listen(port, publicMode ? '0.0.0.0' : '127.0.0.1', () => console.log(publicMode ? 'Velo is listening for public requests.' : `Velo is running at http://127.0.0.1:${port}`));
