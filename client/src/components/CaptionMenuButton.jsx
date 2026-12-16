import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Subtitles } from 'lucide-react';

const DEFAULT_LANG_PRESETS = [
  { languageCode: 'th', displayName: 'ไทย' },
  { languageCode: 'en', displayName: 'English' },
  { languageCode: 'ja', displayName: '日本語' },
  { languageCode: 'ko', displayName: '한국어' },
];

function getShortLangLabel(lang, tracks) {
  const code = String(lang || 'th').trim();
  const lower = code.toLowerCase();
  if (lower === 'th') return 'ไทย';
  if (lower === 'en' || lower.startsWith('en-')) return 'EN';
  if (lower === 'ja') return 'JP';
  if (lower === 'ko') return 'KR';
  const found = tracks.find((t) => String(t.languageCode || '').toLowerCase() === lower);
  if (found?.displayName && found.displayName.length <= 6) return found.displayName;
  return code.slice(0, 2).toUpperCase();
}

export function CaptionMenuButton({
  enabled = false,
  lang = 'th',
  videoTracks = [],
  openUp = true,
  onChange,
  style = {},
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const hasVideoTracks = Array.isArray(videoTracks) && videoTracks.length > 0;
  const options = hasVideoTracks ? [...videoTracks] : [...DEFAULT_LANG_PRESETS];
  const lowerLang = String(lang || 'th').toLowerCase();

  if (
    enabled &&
    !options.some((t) => String(t.languageCode || '').toLowerCase() === lowerLang)
  ) {
    options.unshift({
      languageCode: lang,
      displayName: getShortLangLabel(lang, options),
    });
  }

  const selectOff = () => {
    onChange?.({ enabled: false, lang });
    setOpen(false);
  };

  const selectLang = (nextLang) => {
    onChange?.({ enabled: true, lang: nextLang });
    setOpen(false);
  };

  return (
    <div ref={anchorRef} className="caption-menu-anchor" style={style}>
      <button
        type="button"
        className={enabled ? 'btn-primary' : 'btn-secondary'}
        style={{
          width: '100%',
          minHeight: 40,
          padding: '6px 10px',
          fontSize: 'var(--text-sm)',
          justifyContent: 'center',
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Subtitles size={15} />
        <span>{enabled ? `ซับ: ${getShortLangLabel(lang, options)}` : 'ซับ: ปิด'}</span>
        <ChevronDown size={14} style={{ opacity: 0.75 }} />
      </button>

      {open && (
        <div
          className={`caption-popover ${openUp ? 'open-up' : 'open-down'}`}
          role="menu"
          aria-label="เลือกซับไตเติล"
        >
          <div className="caption-popover-list">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!enabled}
              className={`caption-popover-item ${!enabled ? 'active' : ''}`}
              onClick={selectOff}
            >
              <span style={{ width: 18, display: 'inline-flex', justifyContent: 'center' }}>
                {!enabled && <Check size={16} />}
              </span>
              <span>ปิดซับ</span>
            </button>

            <div style={{ borderTop: '1px solid var(--border-subtle)', margin: '4px 6px' }} />

            {hasVideoTracks && (
              <div
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--text-mist)',
                  padding: '2px 12px 4px',
                }}
              >
                ภาษาซับในคลิปนี้
              </div>
            )}

            {options.map((track) => {
              const isSelected =
                enabled &&
                (String(track.languageCode).toLowerCase() === lowerLang ||
                  String(track.languageCode).toLowerCase().startsWith(`${lowerLang}-`));
              return (
                <button
                  key={track.languageCode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  className={`caption-popover-item ${isSelected ? 'active' : ''}`}
                  onClick={() => selectLang(track.languageCode)}
                >
                  <span style={{ width: 18, display: 'inline-flex', justifyContent: 'center' }}>
                    {isSelected && <Check size={16} />}
                  </span>
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {track.displayName}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            style={{
              borderTop: '1px solid var(--border-subtle)',
              marginTop: 4,
              padding: '6px 10px 2px',
              fontSize: '0.7rem',
              color: 'var(--text-mist)',
              textAlign: 'center',
            }}
          >
            ใช้ได้กับคลิปที่มีซับ (CC) บน YouTube
          </div>
        </div>
      )}
    </div>
  );
}
