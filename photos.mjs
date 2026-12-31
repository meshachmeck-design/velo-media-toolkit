// Only public pages and platform-owned image CDNs are accepted.
const pageHosts = new Set(['instagram.com','www.instagram.com','tiktok.com','www.tiktok.com',
  'm.tiktok.com','vm.tiktok.com','vt.tiktok.com','facebook.com','www.facebook.com',
  'm.facebook.com','fb.watch','web.facebook.com']);
const cdns = ['cdninstagram.com','fbcdn.net','fbsbx.com','tiktokcdn.com','tiktokcdn-us.com',
  'tiktokcdn-eu.com','tiktokv.com','ibytedtos.com','byteimg.com','muscdn.com','pstatp.com'];
export function pageUrl(value) {
  let u;
  try { u = new URL(value); } catch { throw Error('Enter a full social post URL.'); }
  if (!['http:','https:'].includes(u.protocol) || u.username || u.password || u.port ||
      !pageHosts.has(u.hostname) || u.pathname === '/') throw Error('Use an Instagram, TikTok or Facebook post link.');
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
export function extractPhotos(html) {
  const found = [];
  const add = v => { const url = imageUrl(typeof v === 'string' ? decodeHtml(v) : ''); if (url && !found.includes(url)) found.push(url); };
  // Collect only post image structures, avoiding profile avatars and unrelated recommendations.
  function walk(o, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 18) return;
    if (o.imagePost && Array.isArray(o.imagePost.images)) {
      for (const image of o.imagePost.images) add(image?.imageURL?.urlList?.[0]);
    }
    if (Array.isArray(o.carousel_media)) {
      for (const item of o.carousel_media) if (!item.video_versions) add(item.image_versions2?.candidates?.[0]?.url || item.display_url);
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
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
      const attrs = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m => [m[1].toLowerCase(), m[2] ?? m[3]]));
      if (['og:image','og:image:secure_url','twitter:image'].includes(attrs.property || attrs.name)) { add(attrs.content); if (found.length) break; }
    }
  }
  return found.slice(0, 20);
}
export async function fetchPhotos(value) {
  let url = pageUrl(value);
  for (let i = 0; i < 6; i++) {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Velo/1.0)', Accept: 'text/html' } });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      url = pageUrl(new URL(location, url).href);
      continue;
    }
    if (!response.ok) throw Error('The platform blocked access to this post.');
    const chunks = []; let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 5_000_000) throw Error('The post response is too large.');
      chunks.push(chunk);
    }
    const photos = extractPhotos(Buffer.concat(chunks).toString('utf8'));
    if (!photos.length) throw Error('No public photos were found. The post may require sign-in or block access.');
    return photos;
  }
  throw Error('The post redirected too many times.');
}
export async function fetchImage(value) {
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
