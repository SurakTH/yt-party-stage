import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Link2, ListPlus, MessageSquareText, Plus, Search, Shuffle, X } from 'lucide-react';

function looksLikeYouTubeUrl(val) {
  const s = val.trim();
  return /(youtube\.com|youtu\.be)\//i.test(s);
}

function hasYouTubePlaylistParam(val) {
  const s = val.trim();
  if (!looksLikeYouTubeUrl(s)) return false;
  const match = /[?&]list=([A-Za-z0-9_-]{10,64})/i.exec(s);
  return Boolean(match && !/^(RD|WL|LL)/i.test(match[1]));
}

function extractYouTubeVideoId(val) {
  const s = val.trim();
  const vMatch = /[?&]v=([A-Za-z0-9_-]{11})/i.exec(s);
  if (vMatch) return vMatch[1];
  const shortMatch = /youtu\.be\/([A-Za-z0-9_-]{11})/i.exec(s);
  if (shortMatch) return shortMatch[1];
  const pathMatch = /\/(?:live|shorts|embed|v)\/([A-Za-z0-9_-]{11})/i.exec(s);
  if (pathMatch) return pathMatch[1];
  return null;
}

export function SongSearchBox({
  onAddSong,
  onAddBatch,
  placeholder = 'พิมพ์ชื่อเพลง / MV หรือวางลิงก์ YouTube...',
  compact = false,
  targetLabel = '',
  siriResetNonce = 0,
}) {
  const [query, setQuery] = useState('');
  const [siriMessage, setSiriMessage] = useState('');
  const [showSiriInput, setShowSiriInput] = useState(false);
  const [karaokeOnly, setKaraokeOnly] = useState(false);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [resolvedVideo, setResolvedVideo] = useState(null);
  const [resolvedPlaylist, setResolvedPlaylist] = useState(null);
  const [pendingPlaylistUrl, setPendingPlaylistUrl] = useState('');
  const [loadingPlaylist, setLoadingPlaylist] = useState(false);
  const [addingPlaylist, setAddingPlaylist] = useState(false);
  const [addedIds, setAddedIds] = useState({});
  const [errorMsg, setErrorMsg] = useState('');
  const [showYoutubeFallbackLink, setShowYoutubeFallbackLink] = useState(false);

  const onAddBatchRef = useRef(onAddBatch);
  onAddBatchRef.current = onAddBatch;
  const canAddBatch = Boolean(onAddBatch);
  const searchInputRef = useRef(null);
  const lastResolvedQueryRef = useRef('');
  const lastSearchKeyRef = useRef('');
  const addedTimersRef = useRef(new Set());

  useEffect(() => {
    const timers = addedTimersRef.current;
    return () => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (siriResetNonce > 0) {
      setSiriMessage('');
    }
  }, [siriResetNonce]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || !looksLikeYouTubeUrl(trimmed)) {
      lastResolvedQueryRef.current = '';
      setResolvedVideo(null);
      setResolvedPlaylist(null);
      setPendingPlaylistUrl('');
      return;
    }
    if (trimmed === lastResolvedQueryRef.current) {
      return;
    }

    setResults([]);
    lastSearchKeyRef.current = '';
    setShowYoutubeFallbackLink(false);

    let cancelled = false;
    const controller = new AbortController();
    const debounceTimer = setTimeout(() => {
      lastResolvedQueryRef.current = trimmed;
      setSearching(true);
      setErrorMsg('');

      const isPlaylist = hasYouTubePlaylistParam(trimmed);
      const fallbackVideoId = extractYouTubeVideoId(trimmed);
      const hasVideo = Boolean(fallbackVideoId);

      const tasks = [];
      // Only auto-scrape playlist when URL is a pure playlist link without a single video ID
      if (isPlaylist && !hasVideo && onAddBatchRef.current) {
        setPendingPlaylistUrl('');
        tasks.push(
          fetch('/api/resolve-playlist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: trimmed, limit: 25 }),
            signal: controller.signal,
          })
            .then((r) => (r.ok ? r.json() : r.json().then((d) => Promise.reject(d))))
            .then((data) => {
              if (!cancelled) setResolvedPlaylist(data?.playlist || null);
            })
            .catch((err) => {
              if (!cancelled && err?.name !== 'AbortError') {
                setResolvedPlaylist(null);
                setErrorMsg(err?.error || 'โหลดเพลย์ลิสต์ YouTube ไม่สำเร็จ');
              }
            })
        );
      } else {
        setResolvedPlaylist(null);
        setPendingPlaylistUrl(isPlaylist && hasVideo && onAddBatchRef.current ? trimmed : '');
      }

      if (hasVideo || !isPlaylist) {
        tasks.push(
          fetch('/api/resolve-url', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: trimmed }),
            signal: controller.signal,
          })
            .then((r) => (r.ok ? r.json() : r.json().then((d) => Promise.reject(d))))
            .then((data) => {
              if (!cancelled && data?.video) {
                setResolvedVideo(data.video);
              }
            })
            .catch((err) => {
              if (!cancelled && err?.name !== 'AbortError') {
                if (fallbackVideoId) {
                  setResolvedVideo({
                    videoId: fallbackVideoId,
                    title: `วิดีโอ YouTube (${fallbackVideoId})`,
                    channel: 'YouTube',
                    durationText: '',
                    durationSeconds: 0,
                    thumbnail: `https://i.ytimg.com/vi/${fallbackVideoId}/hqdefault.jpg`,
                    url: trimmed,
                  });
                  setErrorMsg('');
                } else {
                  setResolvedVideo(null);
                  if (!isPlaylist) setErrorMsg(err?.error || 'ไม่พบวิดีโอจากลิงก์นี้');
                }
              }
            })
        );
      } else {
        setResolvedVideo(null);
      }

      Promise.all(tasks).finally(() => {
        if (!cancelled) setSearching(false);
      });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(debounceTimer);
      controller.abort();
    };
  }, [query, canAddBatch]);

  const loadPendingPlaylist = async () => {
    if (!pendingPlaylistUrl || loadingPlaylist) return;
    setLoadingPlaylist(true);
    setErrorMsg('');
    try {
      const resp = await fetch('/api/resolve-playlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: pendingPlaylistUrl, limit: 25 }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data?.error || 'โหลดเพลย์ลิสต์ YouTube ไม่สำเร็จ');
        return;
      }
      setResolvedPlaylist(data?.playlist || null);
      setPendingPlaylistUrl('');
    } catch {
      setErrorMsg('โหลดเพลย์ลิสต์ YouTube ไม่สำเร็จ');
    } finally {
      setLoadingPlaylist(false);
    }
  };

  const clearQuery = () => {
    setQuery('');
    setErrorMsg('');
    setShowYoutubeFallbackLink(false);
    setResolvedVideo(null);
    setResolvedPlaylist(null);
    setPendingPlaylistUrl('');
    lastResolvedQueryRef.current = '';
    lastSearchKeyRef.current = '';
    searchInputRef.current?.focus();
  };

  const runSearch = async (e, overrideKaraoke) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q || looksLikeYouTubeUrl(q)) {
      if (q && looksLikeYouTubeUrl(q)) searchInputRef.current?.blur();
      return;
    }
    if (q.length < 2) {
      setErrorMsg('กรุณาพิมพ์อย่างน้อย 2 ตัวอักษร');
      setShowYoutubeFallbackLink(false);
      return;
    }

    searchInputRef.current?.blur();

    const useKaraoke =
      typeof overrideKaraoke === 'boolean' ? overrideKaraoke : karaokeOnly;
    const searchKey = `${q.toLowerCase()}|${useKaraoke ? 1 : 0}`;
    if (searchKey === lastSearchKeyRef.current && results.length > 0 && !errorMsg) {
      return;
    }

    setSearching(true);
    setErrorMsg('');
    setShowYoutubeFallbackLink(false);
    setResolvedVideo(null);
    try {
      const resp = await fetch(
        `/api/search?q=${encodeURIComponent(q)}&karaoke=${useKaraoke ? '1' : '0'}`
      );
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data?.error || 'ค้นหา YouTube ไม่สำเร็จ');
        setShowYoutubeFallbackLink(true);
        return;
      }
      lastSearchKeyRef.current = searchKey;
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch {
      setErrorMsg('ค้นหา YouTube ไม่สำเร็จ');
      setShowYoutubeFallbackLink(true);
    } finally {
      setSearching(false);
    }
  };

  const handleAdd = async (video) => {
    const res = await onAddSong(video, siriMessage.trim());
    if (res?.ok !== false) {
      setSiriMessage('');
      setAddedIds((prev) => ({ ...prev, [video.videoId]: true }));
      const t = setTimeout(() => {
        addedTimersRef.current.delete(t);
        setAddedIds((prev) => ({ ...prev, [video.videoId]: false }));
      }, 1800);
      addedTimersRef.current.add(t);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {targetLabel && (
        <div style={{ fontSize: 'var(--text-sm)', color: 'var(--champagne)' }}>
          กำลังเพิ่มเข้าคิว: <strong>{targetLabel}</strong>
        </div>
      )}

      <div className={compact ? undefined : 'song-search-dock'}>
        <form onSubmit={runSearch} style={{ display: 'flex', gap: 8 }}>
          <div className="search-input-wrap">
            <input
              ref={searchInputRef}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className={`field-input ${query ? 'has-clear' : ''}`}
              placeholder={placeholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="ค้นหาเพลงหรือวางลิงก์ YouTube"
            />
            {query && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={clearQuery}
                aria-label="ล้างคำค้นหา"
              >
                <X size={18} />
              </button>
            )}
          </div>
          <button type="submit" className="btn-primary" style={{ flexShrink: 0 }} disabled={searching}>
            <Search size={18} />
            {compact ? '' : 'ค้นหา'}
          </button>
        </form>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div className="segmented" role="group" aria-label="ตัวกรองการค้นหา">
          <button
            type="button"
            className={`segmented-btn ${!karaokeOnly ? 'active-gold' : ''}`}
            style={{ padding: '6px 11px' }}
            onClick={() => {
              setKaraokeOnly(false);
              if (results.length > 0 && query.trim() && !looksLikeYouTubeUrl(query)) {
                runSearch(null, false);
              }
            }}
          >
            ทั้งหมด (MV / เพลง)
          </button>
          <button
            type="button"
            className={`segmented-btn ${karaokeOnly ? 'active-gold' : ''}`}
            style={{ padding: '6px 11px' }}
            onClick={() => {
              setKaraokeOnly(true);
              if (results.length > 0 && query.trim() && !looksLikeYouTubeUrl(query)) {
                runSearch(null, true);
              }
            }}
          >
            + คาราโอเกะ
          </button>
        </div>

        <button
          type="button"
          className={showSiriInput || siriMessage.trim() ? 'btn-primary' : 'btn-secondary'}
          style={{ minHeight: 36, padding: '6px 11px', fontSize: 'var(--text-sm)' }}
          onClick={() => setShowSiriInput((v) => !v)}
        >
          <MessageSquareText size={15} />
          {siriMessage.trim() ? 'มีข้อความสิริ' : 'ฝากสิริพูด'}
        </button>
      </div>

      {(showSiriInput || siriMessage.trim()) && (
        <input
          className="field-input"
          style={{ minHeight: 42 }}
          enterKeyHint="done"
          placeholder="ฝากข้อความให้สิริพูดตอนขึ้นเพลง (เว้นว่างได้)"
          value={siriMessage}
          onChange={(e) => setSiriMessage(e.target.value)}
          maxLength={200}
          aria-label="ฝากข้อความให้สิริพูดตอนขึ้นเพลง"
        />
      )}

      {searching && (
        <p style={{ color: 'var(--text-mist)', textAlign: 'center', margin: '8px 0' }}>
          กำลังค้นหาจาก YouTube...
        </p>
      )}
      {errorMsg && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={{ color: 'var(--crimson)', fontSize: 'var(--text-sm)', margin: 0 }}>
            {errorMsg}
          </p>
          {showYoutubeFallbackLink && query.trim() && !looksLikeYouTubeUrl(query) && (
            <a
              href={`https://m.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary"
              style={{ minHeight: 38, fontSize: 'var(--text-sm)', textDecoration: 'none' }}
            >
              <ExternalLink size={15} />
              เปิด YouTube หาลิงก์มาวาง
            </a>
          )}
        </div>
      )}

      {pendingPlaylistUrl && !resolvedPlaylist && onAddBatch && (
        <button
          type="button"
          className="btn-secondary"
          style={{ minHeight: 40, fontSize: 'var(--text-sm)' }}
          disabled={loadingPlaylist}
          onClick={loadPendingPlaylist}
        >
          <ListPlus size={16} color="var(--champagne)" />
          {loadingPlaylist
            ? 'กำลังโหลดรายการเพลงในเพลย์ลิสต์...'
            : 'ลิงก์นี้มีเพลย์ลิสต์ — กดเพื่อโหลดรายการเพลงทั้งหมด'}
        </button>
      )}

      {resolvedPlaylist && onAddBatch && (
        <div className="surface-panel" style={{ padding: 14, borderColor: 'var(--border-gold)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--champagne)', fontSize: 'var(--text-sm)', fontWeight: 700, marginBottom: 4 }}>
            <ListPlus size={16} />
            YouTube Playlist ({resolvedPlaylist.videos.length} เพลง)
          </div>
          <div style={{ fontWeight: 600, marginBottom: 2 }}>{resolvedPlaylist.title}</div>
          <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginBottom: 10 }}>
            {resolvedPlaylist.author} • เพิ่มเข้าคิวได้สูงสุด 25 เพลงต่อครั้ง
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className="btn-primary"
              style={{ minHeight: 42, fontSize: 'var(--text-sm)' }}
              disabled={addingPlaylist}
              onClick={async () => {
                setAddingPlaylist(true);
                const res = await onAddBatchRef.current?.(resolvedPlaylist.videos, false);
                setAddingPlaylist(false);
                if (res?.ok) {
                  setResolvedPlaylist(null);
                  setResolvedVideo(null);
                  setQuery('');
                  lastResolvedQueryRef.current = '';
                }
              }}
            >
              <Plus size={16} />
              เพิ่มทั้งหมด ({resolvedPlaylist.videos.length})
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 42, fontSize: 'var(--text-sm)' }}
              disabled={addingPlaylist}
              onClick={async () => {
                setAddingPlaylist(true);
                const res = await onAddBatchRef.current?.(resolvedPlaylist.videos, true);
                setAddingPlaylist(false);
                if (res?.ok) {
                  setResolvedPlaylist(null);
                  setResolvedVideo(null);
                  setQuery('');
                  lastResolvedQueryRef.current = '';
                }
              }}
            >
              <Shuffle size={15} />
              สุ่มแล้วเพิ่ม
            </button>
          </div>
        </div>
      )}

      {resolvedVideo && (
        <div className="surface-panel" style={{ padding: 12 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              color: 'var(--champagne)',
              fontSize: 'var(--text-sm)',
              fontWeight: 600,
              marginBottom: 8,
            }}
          >
            <Link2 size={15} />
            ลิงก์ YouTube พร้อมเพิ่มลงคิว
          </div>
          <SearchVideoRow
            video={resolvedVideo}
            added={Boolean(addedIds[resolvedVideo.videoId])}
            onAdd={() => handleAdd(resolvedVideo)}
          />
        </div>
      )}

      {!searching && results.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            maxHeight: compact ? 280 : undefined,
            overflowY: compact ? 'auto' : undefined,
          }}
        >
          {results.map((video) => (
            <div key={video.videoId} className="surface-panel" style={{ padding: 12 }}>
              <SearchVideoRow
                video={video}
                added={Boolean(addedIds[video.videoId])}
                onAdd={() => handleAdd(video)}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SearchVideoRow({ video, added, onAdd }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <img
        src={video.thumbnail}
        alt=""
        width={92}
        height={56}
        loading="lazy"
        referrerPolicy="no-referrer"
        style={{ borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
      />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          style={{
            fontWeight: 600,
            fontSize: 'var(--text-body)',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {video.title}
        </div>
        <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginTop: 2 }}>
          {video.channel}
          {video.durationText ? ` • ${video.durationText}` : ''}
        </div>
      </div>
      <button
        type="button"
        className={added ? 'btn-secondary' : 'btn-primary'}
        style={{ minHeight: 42, padding: '8px 14px', flexShrink: 0 }}
        onClick={onAdd}
      >
        <Plus size={16} />
        {added ? 'แล้ว' : 'เพิ่ม'}
      </button>
    </div>
  );
}
