import assert from 'node:assert/strict';
import test from 'node:test';
import { parseYouTubeId } from '../server/youtube.js';

test('parseYouTubeId extracts valid 11-char IDs from all YouTube URL formats', () => {
  const id = 'dQw4w9WgXcQ';
  assert.equal(parseYouTubeId(id), id);
  assert.equal(parseYouTubeId(`https://www.youtube.com/watch?v=${id}`), id);
  assert.equal(parseYouTubeId(`https://m.youtube.com/watch?v=${id}&t=42s`), id);
  assert.equal(parseYouTubeId(`https://music.youtube.com/watch?v=${id}`), id);
  assert.equal(parseYouTubeId(`https://youtu.be/${id}?si=xyz`), id);
  assert.equal(parseYouTubeId(`youtu.be/${id}`), id);
  assert.equal(parseYouTubeId(`https://www.youtube.com/live/${id}?feature=share`), id);
  assert.equal(parseYouTubeId(`https://www.youtube.com/shorts/${id}`), id);
  assert.equal(parseYouTubeId(`https://www.youtube.com/embed/${id}`), id);
});

test('parseYouTubeId rejects invalid inputs and non-YouTube URLs', () => {
  assert.equal(parseYouTubeId(''), null);
  assert.equal(parseYouTubeId('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parseYouTubeId('too-short'), null);
  assert.equal(parseYouTubeId('https://youtube.com/watch?v=invalid!123'), null);
});
