import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearYouTubeCaches,
  parseYouTubeId,
  parseYouTubePlaylistId,
  resolveYouTubeVideo,
} from '../server/youtube.js';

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

test('parseYouTubePlaylistId extracts valid playlist IDs and ignores RD radio mixes', () => {
  assert.equal(
    parseYouTubePlaylistId('https://www.youtube.com/playlist?list=PL1234567890abcdef'),
    'PL1234567890abcdef'
  );
  assert.equal(
    parseYouTubePlaylistId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=OLAK5uy_n123456789'),
    'OLAK5uy_n123456789'
  );
  assert.equal(
    parseYouTubePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ'),
    null
  );
  assert.equal(
    parseYouTubePlaylistId('https://example.com/playlist?list=PL1234567890abcdef'),
    null
  );
});

test('resolveYouTubeVideo prefers oEmbed, deduplicates/caches lookups, and clearYouTubeCaches resets cache', async () => {
  clearYouTubeCaches();
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = async (url) => {
    fetchCalls += 1;
    assert.ok(String(url).includes('youtube.com/oembed'));
    return new Response(
      JSON.stringify({
        title: 'Cached Party Song',
        author_name: 'Stage Band',
        thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const [r1, r2] = await Promise.all([
      resolveYouTubeVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      resolveYouTubeVideo('dQw4w9WgXcQ'),
    ]);
    assert.equal(r1.title, 'Cached Party Song');
    assert.equal(r2.title, 'Cached Party Song');
    assert.equal(fetchCalls, 1);

    const r3 = await resolveYouTubeVideo('https://youtu.be/dQw4w9WgXcQ');
    assert.equal(r3.title, 'Cached Party Song');
    assert.equal(fetchCalls, 1);

    clearYouTubeCaches();
    await resolveYouTubeVideo('dQw4w9WgXcQ');
    assert.equal(fetchCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    clearYouTubeCaches();
  }
});
