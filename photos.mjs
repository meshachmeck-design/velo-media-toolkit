import { sources } from './sources.mjs';

// Only public pages and platform-owned image CDNs are accepted.
const cdns = ['cdninstagram.com','fbcdn.net','fbsbx.com','tiktokcdn.com','tiktokcdn-us.com',
  'tiktokcdn-eu.com','tiktokv.com','ibytedtos.com','byteimg.com','muscdn.com','pstatp.com',
  'pinimg.com','twimg.com','redd.it','redditmedia.com','bsky.app','bsky.network',
  'vimeocdn.com','dmcdn.net','biliimg.com','hdslb.com','archive.org','jtvnw.net'];
export function pageUrl(value) {
  let u;
  try { u = new URL(value); } catch { throw Error('Enter a full social post URL.'); }
  if (!['http:','https:'].includes(u.protocol) || u.username || u.password || u.port ||
      !Object.hasOwn(sources, u.hostname) || u.pathname === '/') throw Error('Use a supported platform’s public post link.');
  u.protocol = 'https:'; u.hash = '';
  return u.href;
}
export function imageUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password &&
      cdns.some(d => u.hostname === d || u.hostname.endsWith('.' + d)) ? u.href : null;
  } catch { return null; }
}
function decodeHtml(s) {
  return s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'")
    .replace(/&#(\d+);/g, (_,n) => Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : '');
}
export function extractPhotos(html, videoPage = false) {
  const found = [];
  const add = v => { const url = imageUrl(typeof v === 'string' ? decodeHtml(v) : ''); if (url && !found.includes(url)) found.push(url); };
  // Collect only post image structures, avoiding profile avatars and unrelated recommendations.
  function walk(o, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 18) return;
    if (o.imagePost && Array.isArray(o.imagePost.images)) {
      for (const image of o.imagePost.images) add(image?.imageURL?.urlList?.[0]);
    }
    if (Array.isArray(o.carousel_media)) {
      for (const item of o.carousel_media) if (!item.video_versions) {
        const candidates = item.image_versions2?.candidates || [];
        const best = candidates.reduce((a, b) => (b.width || 0) > (a?.width || 0) ? b : a, null);
        add(best?.url || item.display_url);
      }
    }
    if (Array.isArray(o.mediaDetails)) {
      for (const item of o.mediaDetails) if (item.type === 'photo') add(item.media_url_https);
    }
    if (Array.isArray(o.images)) {
      for (const item of o.images) if (item?.fullsize && item?.thumb) add(item.fullsize);
    }
    if (o.gallery_data?.items && o.media_metadata) {
      for (const item of o.gallery_data.items) {
        const media = o.media_metadata[item.media_id];
        if (media?.e === 'Image') add(media.s?.u);
      }
    }
    if (o.__typename === 'GraphImage') add(o.display_url);
    if (o.edge_sidecar_to_children?.edges) {
      for (const edge of o.edge_sidecar_to_children.edges) if (edge.node?.__typename === 'GraphImage') add(edge.node.display_url);
    }
    for (const value of Object.values(o)) if (value && typeof value === 'object') walk(value, depth + 1);
  }
  for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const content = match[1].trim();
    if (content.startsWith('{') || content.startsWith('[')) {
      try { walk(JSON.parse(content)); } catch {}
    }
  }
  if (!found.length) {
    const meta = {};
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
      const attrs = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1].toLowerCase(), m[2] ?? m[3]]));
      if (attrs.property || attrs.name) meta[attrs.property || attrs.name] = attrs.content;
    }
    // A video poster is not a photo. Use social previews only for image posts.
    const video = Object.keys(meta).some(k => k.startsWith('og:video') || k === 'twitter:player') ||
      /video|movie/i.test(meta['og:type'] || '') || /player|video/i.test(meta['twitter:card'] || '');
    if (!video && !videoPage) for (const key of ['og:image:secure_url','og:image','twitter:image']) {
      add(meta[key]); if (found.length) break;
    }
  }
  return found.slice(0, 20);
}
export async function fetchPhotos(value) {
  let url = pageUrl(value);
  const platform = sources[new URL(url).hostname];
  if (platform === 'YouTube' || platform === 'Twitch' || platform === 'Dailymotion' || platform === 'Vimeo')
    throw Error('This source supports video downloads in Velo. No photo posts are available here.');
  for (let i = 0; i < 6; i++) {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Velo/1.0)', Accept: 'text/html' } });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      url = pageUrl(new URL(location, url).href);
      if (sources[new URL(url).hostname] !== platform) throw Error('The post redirected outside its platform.');
      continue;
    }
    if (!response.ok) throw Error('The platform blocked access to this post.');
    const chunks = []; let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 5_000_000) throw Error('The post response is too large.');
      chunks.push(chunk);
    }
    const html = Buffer.concat(chunks).toString('utf8');
    const photos = extractPhotos(html, /\/(?:reels?|videos?|shorts)\//i.test(new URL(url).pathname));
    if (!photos.length) throw Error('No public photos were found. The post may require sign-in or block access.');
    return photos;
  }
  throw Error('The post redirected too many times.');
}
async function fetchImageUrl(value) {
  let url = imageUrl(value);
  for (let i = 0; url && i < 4; i++) {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    if (response.status >= 300 && response.status < 400) {
      url = imageUrl(new URL(response.headers.get('location'), url).href); continue;
    }
    const type = response.headers.get('content-type')?.split(';')[0];
    if (!response.ok || !['image/jpeg','image/png','image/webp','image/avif'].includes(type)) break;
    const chunks = []; let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 20_000_000) throw Error('Image exceeds the 20 MB limit.');
      chunks.push(chunk);
    }
    return { data: Buffer.concat(chunks), type };
  }
  throw Error('The image is unavailable.');
}
export async function fetchImage(value) {
  const checked = imageUrl(value);
  if (!checked) throw Error('The image is unavailable.');
  const u = new URL(checked);
  // Pinterest often supplies a resized preview. Prefer the original when served.
  if ((u.hostname === 'pinimg.com' || u.hostname.endsWith('.pinimg.com')) &&
      /^\/(?:\d+x|\d+x\d+|originals)\//.test(u.pathname) && !u.pathname.startsWith('/originals/')) {
    u.pathname = u.pathname.replace(/^\/[^/]+\//, '/originals/');
    try { return await fetchImageUrl(u.href); } catch {}
  }
  return fetchImageUrl(checked);
}
