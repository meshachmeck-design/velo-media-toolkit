import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, csvToJson, jsonToCsv, transformText } from './text-tools.mjs';
import { pageUrl, imageUrl, extractPhotos } from './photos.mjs';
import { tools } from './catalog.mjs';
import { mediaTargets } from './convert.mjs';

test('CSV handles commas, quotes and multiline fields', () => {
  const rows = [{ name: 'A, B', note: 'one\n"two"' }, { name: 'C', note: '' }];
  assert.deepEqual(JSON.parse(csvToJson(jsonToCsv(JSON.stringify(rows)))), rows);
  assert.throws(() => parseCsv('"unfinished'));
  assert.throws(() => csvToJson('a,a\n1,2'));
});
test('Unicode text round trips through Base64 and URL encoding', () => {
  for (const op of ['base64','url']) {
    const input = 'Habari 🌍 & zaidi';
    assert.equal(transformText(op, transformText(op, input, 'encode'), 'decode'), input);
  }
});
test('photo links and CDN URLs are restricted', () => {
  assert.equal(pageUrl('https://www.instagram.com/p/abc/#x'), 'https://www.instagram.com/p/abc/');
  for (const url of ['http://127.0.0.1/', 'https://instagram.com.evil.test/p/a', 'https://user@instagram.com/p/a'])
    assert.throws(() => pageUrl(url));
  assert.equal(imageUrl('https://scontent.cdninstagram.com/a.jpg'), 'https://scontent.cdninstagram.com/a.jpg');
  assert.equal(imageUrl('https://cdninstagram.com.evil.test/a.jpg'), null);
});
test('extracts post images and decodes HTML metadata', () => {
  assert.deepEqual(extractPhotos('<meta property="og:image" content="https://a.fbcdn.net/p.jpg?a=1&amp;b=2">'),
    ['https://a.fbcdn.net/p.jpg?a=1&b=2']);
  const json = { imagePost: { images: [{ imageURL: { urlList: ['https://a.tiktokcdn.com/1.jpg'] } }] } };
  assert.deepEqual(extractPhotos('<script type="application/json">' + JSON.stringify(json) + '</script>'),
    ['https://a.tiktokcdn.com/1.jpg']);
});
test('catalog routes are unique and media outputs exist', () => {
  assert.equal(new Set(tools.map(t => t.path)).size, tools.length);
  for (const tool of tools.filter(t => t.kind === 'media' && t.to)) assert.ok(Object.hasOwn(mediaTargets, tool.to));
});
