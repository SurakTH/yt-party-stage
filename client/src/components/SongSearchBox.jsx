import { useEffect, useState } from 'react';
import { Link2, MessageSquareText, Plus, Search } from 'lucide-react';

function looksLikeYouTubeUrl(val) {
  const s = val.trim();
  return /(youtube\.com|youtu\.be)\//i.test(s);
}

export function SongSearchBox({
  onAddSong,
  placeholder = 'พิมพ์ชื่อเพลง / MV หรือวางลิงก์ YouTube...',
  compact = false,
  targetLabel = '',
}) {
  const [query, setQuery] = useState('');
  const [siriMessage, setSiriMessage] = useState('');
  const [showSiriInput, setShowSiriInput] = useState(false);
  const [karaokeOnly, setKaraokeOnly] = useState(false);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [resolvedVideo, setResolvedVideo] = useState(null);
  const [addedIds, setAddedIds] = useState({});
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || !looksLikeYouTubeUrl(trimmed)) {
      setResolvedVideo(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    setErrorMsg('');
    fetch('/api/resolve-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: trimmed }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (!cancelled && data?.video) {
          setResolvedVideo(data.video);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedVideo(null);
          setErrorMsg('ไม่พบวิดีโอจากลิงก์นี้');
        }
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  const runSearch = async (e, overrideKaraoke) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q || looksLikeYouTubeUrl(q)) return;

    const useKaraoke =
      typeof overrideKaraoke === 'boolean' ? overrideKaraoke : karaokeOnly;
    setSearching(true);
    setErrorMsg('');
    setResolvedVideo(null);
    try {
      const resp = await fetch(
        `/api/search?q=${encodeURIComponent(q)}&karaoke=${useKaraoke ? '1' : '0'}`
      );
      const data = await resp.json();
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch {
      setErrorMsg('ค้นหา YouTube ไม่สำเร็จ');
    } finally {
      setSearching(false);
    }
  };

  const handleAdd = async (video) => {
    const res = await onAddSong(video, siriMessage.trim());
    if (res?.ok !== false) {
      setSiriMessage('');
      setAddedIds((prev) => ({ ...prev, [video.videoId]: true }));
      setTimeout(() => {
        setAddedIds((prev) => ({ ...prev, [video.videoId]: false }));
      }, 1800);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {targetLabel && (
        <div style={{ fontSize: 'var(--text-sm)', color: 'var(--champagne)' }}>
          กำลังเพิ่มเข้าคิว: <strong>{targetLabel}</strong>
        </div>
      )}

      <form onSubmit={runSearch} style={{ display: 'flex', gap: 8 }}>
        <input
          className="field-input"
          placeholder={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="ค้นหาเพลงหรือวางลิงก์ YouTube"
        />
        <button type="submit" className="btn-primary" style={{ flexShrink: 0 }}>
          <Search size={18} />
          {compact ? '' : 'ค้นหา'}
        </button>
      </form>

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
              if (query.trim() && !looksLikeYouTubeUrl(query)) {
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
              if (query.trim() && !looksLikeYouTubeUrl(query)) {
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
          style={{ minHeight: 40, fontSize: 'var(--text-sm)' }}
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
        <p style={{ color: 'var(--crimson)', fontSize: 'var(--text-sm)', margin: 0 }}>
          {errorMsg}
        </p>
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
