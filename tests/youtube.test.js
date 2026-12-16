import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearYouTubeCaches,
  configureYouTubeGuard,
  getYouTubeGuardStatus,
  parseYouTubeId,
  parseYouTubePlaylistId,
  resetYouTubeGuard,
  resolveYouTubeVideo,
  runGuardedScrape,
  searchYouTube,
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
  assert.equal(parseYouTubeId(`เปิดเพลงนี้หน่อย https://youtu.be/${id} ขอบคุณ`), id);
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
    parseYouTubePlaylistId('https://www.youtube.com/playlist?list=WL'),
    null
  );
  assert.equal(
    parseYouTubePlaylistId('https://www.youtube.com/playlist?list=LL1234567890abcdef'),
    null
  );
  assert.equal(parseYouTubePlaylistId('LL1234567890abcdef'), null);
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

test('searchYouTube uses official YOUTUBE_API_KEY when set and caches results (0% scraping)', async () => {
  clearYouTubeCaches();
  const prevKey = process.env.YOUTUBE_API_KEY;
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  process.env.YOUTUBE_API_KEY = 'test-yt-key-123';
  globalThis.fetch = async (url) => {
    fetchCalls += 1;
    assert.ok(String(url).includes('googleapis.com/youtube/v3/search'));
    assert.ok(String(url).includes('key=test-yt-key-123'));
    return new Response(
      JSON.stringify({
        items: [
          {
            id: { videoId: '9bZkp7q19f0' },
            snippet: {
              title: 'Official &amp; Party &#39;Song&#39; &quot;2027&quot;',
              channelTitle: 'Official &amp; Band',
              liveBroadcastContent: 'none',
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const res1 = await searchYouTube('test song', { limit: 5 });
    assert.equal(res1.length, 1);
    assert.equal(res1[0].videoId, '9bZkp7q19f0');
    assert.equal(res1[0].title, 'Official & Party \'Song\' "2027"');
    assert.equal(res1[0].channel, 'Official & Band');
    assert.equal(fetchCalls, 1);

    const res2 = await searchYouTube('test song', { limit: 5 });
    assert.equal(res2.length, 1);
    assert.equal(fetchCalls, 1);

    // Out-of-range numeric HTML entity must not throw RangeError
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              id: { videoId: 'dQw4w9WgXcQ' },
              snippet: {
                title: 'Edge &#99999999; &#xFFFFFF; Song',
                channelTitle: 'Band',
                liveBroadcastContent: 'none',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const resEdge = await searchYouTube('edge entity test', { limit: 5 });
    assert.equal(resEdge.length, 1);
    assert.equal(resEdge[0].title, 'Edge &#99999999; &#xFFFFFF; Song');
  } finally {
    if (prevKey === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = prevKey;
    globalThis.fetch = originalFetch;
    clearYouTubeCaches();
  }
});

test('runGuardedScrape enforces global pacer budget and circuit breaker cooldown', async () => {
  clearYouTubeCaches();
  configureYouTubeGuard({
    minIntervalMs: 5,
    maxPerMinute: 2,
    timeoutMs: 1000,
    baseCooldownMs: 2000,
    maxCooldownMs: 5000,
  });

  try {
    const a = await runGuardedScrape(async () => 'ok1');
    const b = await runGuardedScrape(async () => 'ok2');
    assert.equal(a, 'ok1');
    assert.equal(b, 'ok2');
    assert.equal(getYouTubeGuardStatus().scrapesLastMinute, 2);

    await assert.rejects(
      () => runGuardedScrape(async () => 'ok3'),
      (err) => err?.statusCode === 429 && err?.code === 'YT_PACED'
    );

    resetYouTubeGuard();
    configureYouTubeGuard({
      minIntervalMs: 5,
      maxPerMinute: 10,
      timeoutMs: 1000,
      baseCooldownMs: 2000,
      maxCooldownMs: 5000,
    });

    await assert.rejects(() =>
      runGuardedScrape(async () => {
        throw new Error('Upstream 429');
      })
    );
    assert.ok(getYouTubeGuardStatus().cooldownRemainingSec >= 1);

    await assert.rejects(
      () => runGuardedScrape(async () => 'blocked'),
      (err) => err?.statusCode === 503 && err?.code === 'YT_COOLDOWN'
    );

    // 404 / private playlist errors must NOT trip the global circuit breaker
    resetYouTubeGuard();
    configureYouTubeGuard({
      minIntervalMs: 5,
      maxPerMinute: 10,
      maxPending: 2,
      timeoutMs: 1000,
      baseCooldownMs: 2000,
    });
    await assert.rejects(
      () =>
        runGuardedScrape(async () => {
          throw new Error('Could not find playlist');
        }),
      (err) => err?.statusCode === 404
    );
    assert.equal(getYouTubeGuardStatus().cooldownRemainingSec, 0);

    // maxPending rejects burst overflow immediately with 429 YT_PACED
    let releaseSlow;
    const slowGate = new Promise((resolve) => {
      releaseSlow = resolve;
    });
    const p1 = runGuardedScrape(() => slowGate);
    const p2 = runGuardedScrape(async () => 'queued');
    await assert.rejects(
      () => runGuardedScrape(async () => 'overflow'),
      (err) => err?.statusCode === 429 && err?.code === 'YT_PACED'
    );
    releaseSlow('done');
    assert.equal(await p1, 'done');
    assert.equal(await p2, 'queued');
  } finally {
    clearYouTubeCaches();
  }
});
