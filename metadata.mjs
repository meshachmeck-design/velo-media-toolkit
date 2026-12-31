// Extract the video's own metadata without using the surrounding page title.
export function videoTitle(info) {
  const clean = value => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').trim() : '';
  const generic = value => !value ||
    /^(?:video(?: by .+| #\d+)?|untitled(?: video)?|(?:instagram|tiktok|youtube|facebook|reddit|vimeo|dailymotion)(?: video(?: #\d+)?)?)$/i.test(value);
  const caption = clean(info.description);
  const title = [clean(info.fulltitle), clean(info.title)].find(value => !generic(value));
  // TikTok extractors can shorten titles to 72 characters. Preserve the full caption.
  if (caption && (/^TikTok$/i.test(info.platform || '') ||
      (title && /(?:\.{3}|…)$/.test(title) && caption.startsWith(title.replace(/(?:\.{3}|…)$/, '').trim()))))
    return { title: caption, titleSource: 'source caption' };
  if (title) return { title, titleSource: 'video title' };
  const firstLine = caption.split(/\r?\n/).find(line => line.trim())?.trim();
  return firstLine ? { title: firstLine, titleSource: 'source caption' } :
    { title: 'Untitled video', titleSource: 'unavailable' };
}
