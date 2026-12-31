import test from 'node:test';
import assert from 'node:assert/strict';
import { videoTitle } from './metadata.mjs';

test('uses the full video title instead of the webpage title', () => {
  assert.deepEqual(videoTitle({ fulltitle: 'A complete film title', title: 'A complete film...', webpage_title: 'Video website' }),
    { title: 'A complete film title', titleSource: 'video title' });
});
test('preserves the complete TikTok caption', () => {
  const caption = 'A long caption with the complete text from the original video post';
  assert.deepEqual(videoTitle({ platform: 'TikTok', title: 'A long caption...', description: caption }),
    { title: caption, titleSource: 'source caption' });
});
test('does not present a generic title or website title as a video title', () => {
  assert.deepEqual(videoTitle({ title: 'TikTok video #7059698374567611694', webpage_title: 'TikTok' }),
    { title: 'Untitled video', titleSource: 'unavailable' });
});
test('uses a caption when a post has no title', () => {
  assert.deepEqual(videoTitle({ title: 'Video by creator', description: 'Sunset over the coast\nMore details' }),
    { title: 'Sunset over the coast', titleSource: 'source caption' });
});
