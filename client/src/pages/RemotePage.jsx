import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Dices,
  Flame,
  History,
  ListMusic,
  Lock,
  Megaphone,
  Pause,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  Unlock,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ActivitySelector } from '../components/ActivitySelector.jsx';
import { AnnounceModal } from '../components/AnnounceModal.jsx';
import { CaptionMenuButton } from '../components/CaptionMenuButton.jsx';
import { CheerSheet } from '../components/CheerSheet.jsx';
import { PlaybackSeekControls } from '../components/PlaybackSeekControls.jsx';
import { SchedulePanel } from '../components/SchedulePanel.jsx';
import { SettingsPanel } from '../components/SettingsPanel.jsx';
import { SongSearchBox } from '../components/SongSearchBox.jsx';
import { SpinWheelPanel } from '../components/SpinWheelPanel.jsx';
import { useKaraokeSocket } from '../hooks/useKaraokeSocket.js';
import { isSlotPassedInPartyDay } from '../utils/partyTime.js';
import { computePartyWrapped } from '../utils/partyStats.js';
import { useBodyScrollLock } from '../utils/bodyScrollLock.js';

function formatTimer(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined) return '';
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

export function RemotePage({ defaultTab = 'search' }) {
  const {
    connected,
    state,
    scheduleState,
    toast,
    showToast,
    clientId,
    singerName,
    setSingerName,
    hostPin,
    isHostUnlocked,
    verifyPin,
    logoutHost,
    addSong,
    removeSong,
    reorderQueue,
    playNext,
    moveToBottom,
    sendPlayerCmd,
    saveSchedule,
    toggleScheduleEnabled,
    extendSchedule,
    overrideSchedule,
    clearOverride,
    loadPreset,
    updateSettings,
    triggerTestCountdown,
    tvVoices,
    serverVoices,
    refreshVoices,
    triggerTestVoice,
    playerProgress,
    captionTracks,
    sendAnnouncement,
    sendReaction,
    clearHistory,
    addSongBatch,
    triggerSpinWheel,
    closeSpinWheel,
    triggerShowWrapped,
    sendPartyPhoto,
  } = useKaraokeSocket({ isTv: false });

  const [tab, setTab] = useState(defaultTab);
  const [queueSubTab, setQueueSubTab] = useState('queue');
  const [hostSubTab, setHostSubTab] = useState('player');
  const [selectedQueueKey, setSelectedQueueKey] = useState('freeplay');
  const prevActiveKeyRef = useRef(null);
  const [showWelcomeName, setShowWelcomeName] = useState(
    () => localStorage.getItem('karaoke_name_onboarded') !== '1'
  );
  const [draftWelcomeName, setDraftWelcomeName] = useState(singerName);
  const [showNameModal, setShowNameModal] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [showCheer, setShowCheer] = useState(false);
  const [showAnnounce, setShowAnnounce] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [duplicateConfirm, setDuplicateConfirm] = useState(null);
  const [siriResetNonce, setSiriResetNonce] = useState(0);
  const [draftVolume, setDraftVolume] = useState(null);
  const volumeThrottleRef = useRef(0);
  const volumeCommitTimerRef = useRef(null);

  useBodyScrollLock(
    showWelcomeName || showCheer || showAnnounce || Boolean(duplicateConfirm)
  );

  useEffect(() => {
    return () => {
      if (volumeCommitTimerRef.current) clearTimeout(volumeCommitTimerRef.current);
    };
  }, []);

  const handleVolumeSlide = (val) => {
    setDraftVolume(val);
    const now = Date.now();
    if (now - volumeThrottleRef.current >= 120) {
      volumeThrottleRef.current = now;
      sendPlayerCmd('volume', val);
    }
    if (volumeCommitTimerRef.current) clearTimeout(volumeCommitTimerRef.current);
    volumeCommitTimerRef.current = setTimeout(() => {
      volumeCommitTimerRef.current = null;
      volumeThrottleRef.current = Date.now();
      sendPlayerCmd('volume', val);
      setDraftVolume(null);
    }, 160);
  };

  const commitVolumeImmediate = (val) => {
    if (volumeCommitTimerRef.current) {
      clearTimeout(volumeCommitTimerRef.current);
      volumeCommitTimerRef.current = null;
    }
    volumeThrottleRef.current = Date.now();
    setDraftVolume(null);
    sendPlayerCmd('volume', val);
  };

  const activeQueueKey = state?.activeQueueKey || 'freeplay';
  const queues = state?.queues || { freeplay: [] };
  const selectedQueue = queues[selectedQueueKey] || [];
  const history = state?.history || [];
  const partyCfg = state?.settings?.party || {
    reactionsEnabled: true,
    soundboardEnabled: true,
    reactionCooldownEnabled: true,
    photosEnabled: true,
    autoDjEnabled: false,
  };
  const cheerAvailable =
    partyCfg.reactionsEnabled !== false ||
    partyCfg.soundboardEnabled !== false ||
    partyCfg.photosEnabled !== false;
  const wrappedStats = computePartyWrapped(history);
  const nowPlaying = state?.nowPlaying || null;
  const activeSlot = scheduleState?.activeSlot || null;
  const effectiveMode = scheduleState?.effectiveMode || 'karaoke';
  const captionsEnabled = Boolean(state?.playerState?.captionsEnabled);
  const captionLang = state?.playerState?.captionLang || 'th';
  const activeControlMedia =
    effectiveMode === 'youtube_live' && activeSlot?.youtubeVideoId
      ? {
          id: activeSlot.id,
          videoId: activeSlot.youtubeVideoId,
          title: activeSlot.title,
          subtitle: 'ไลฟ์สด / คลิปจากลิงก์',
          thumbnail: `https://i.ytimg.com/vi/${activeSlot.youtubeVideoId}/hqdefault.jpg`,
          isLiveSlot: true,
        }
      : effectiveMode === 'karaoke' && nowPlaying
        ? {
            id: nowPlaying.id,
            videoId: nowPlaying.videoId,
            title: nowPlaying.title,
            subtitle: nowPlaying.isAutoDj
              ? '🤖 Auto-DJ • เพิ่มเพลงแทรกได้ทันที'
              : `ขอโดย: ${nowPlaying.singerName}`,
            thumbnail: nowPlaying.thumbnail,
            isLiveSlot: false,
          }
        : null;

  useEffect(() => {
    const validKeys = new Set(
      (state?.schedule || [])
        .filter(
          (s) =>
            s.enabled !== false &&
            s.mode === 'karaoke' &&
            !isSlotPassedInPartyDay(s, scheduleState?.nowClock, activeQueueKey)
        )
        .map((s) => s.id)
    );
    if (activeQueueKey === 'freeplay') validKeys.add('freeplay');

    if (prevActiveKeyRef.current !== activeQueueKey || !validKeys.has(selectedQueueKey)) {
      prevActiveKeyRef.current = activeQueueKey;
      setSelectedQueueKey(activeQueueKey);
    }
  }, [activeQueueKey, state?.schedule, scheduleState?.nowClock, selectedQueueKey]);

  useEffect(() => {
    if (tab === 'host' && !isHostUnlocked) {
      setTab('search');
    }
  }, [tab, isHostUnlocked]);

  const finishOnboarding = (nameToSave) => {
    setSingerName(nameToSave.trim());
    localStorage.setItem('karaoke_name_onboarded', '1');
    setShowWelcomeName(false);
  };

  const commitAdd = async (video, siriMessage = '') => {
    const res = await addSong(video, selectedQueueKey, siriMessage);
    if (res?.ok) {
      const targetName =
        selectedQueueKey === activeQueueKey
          ? 'คิวตอนนี้'
          : state?.schedule?.find((s) => s.id === selectedQueueKey)?.title || 'กิจกรรม';
      showToast(`เพิ่ม "${video.title.slice(0, 24)}..." ลงใน ${targetName} แล้ว`);
    }
    return res;
  };

  const handleAdd = async (video, siriMessage = '') => {
    const inQueue = selectedQueue.some((s) => s.videoId === video.videoId);
    const isPlayingSame =
      selectedQueueKey === activeQueueKey &&
      nowPlaying?.videoId === video.videoId &&
      !nowPlaying?.isAutoDj;
    if (inQueue || isPlayingSame) {
      setDuplicateConfirm({ video, siriMessage });
      return { ok: false, duplicatePrompt: true };
    }
    return commitAdd(video, siriMessage);
  };

  const handleAddBatch = async (videos, shuffle = false) => {
    const res = await addSongBatch(videos, selectedQueueKey, shuffle);
    if (res?.ok) {
      const targetName =
        selectedQueueKey === activeQueueKey
          ? 'คิวตอนนี้'
          : state?.schedule?.find((s) => s.id === selectedQueueKey)?.title || 'กิจกรรม';
      showToast(`เพิ่ม ${res.addedCount} เพลงลงใน ${targetName} แล้ว!`);
    }
    return res;
  };

  const handlePinSubmit = async (e) => {
    e.preventDefault();
    setPinError('');
    const res = await verifyPin(pinInput);
    if (res.ok) {
      setPinInput('');
      setShowPinModal(false);
      showToast('ปลดล็อกแท็บ "คุมงาน Host" แล้ว');
    } else {
      setPinError(res.error);
    }
  };

  const selectedSlotLabel =
    selectedQueueKey === 'freeplay'
      ? 'ตอนนี้ (เล่นอิสระ)'
      : state?.schedule?.find((s) => s.id === selectedQueueKey)?.title || 'กิจกรรม';

  const currentVolume = state?.playerState?.volume ?? 85;
  const prevVolumeRef = useRef(currentVolume > 0 ? currentVolume : 85);
  useEffect(() => {
    if (currentVolume > 0) {
      prevVolumeRef.current = currentVolume;
    }
  }, [currentVolume]);

  return (
    <>
      {toast && <div className="toast-banner">{toast}</div>}

      {/* First-Visit Welcome Name Pop-up */}
      {showWelcomeName && (
        <div className="welcome-modal-backdrop" role="dialog" aria-modal="true" aria-label="ตั้งชื่อเล่น">
          <form
            className="welcome-modal-card"
            onSubmit={(e) => {
              e.preventDefault();
              finishOnboarding(draftWelcomeName);
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--champagne-bright)', marginBottom: 8 }}>
              <Sparkles size={20} />
              <span style={{ fontWeight: 700 }}>ยินดีต้อนรับเข้าสู่วงปาร์ตี้!</span>
            </div>
            <h2 className="font-display" style={{ fontSize: '1.35rem', margin: '0 0 8px' }}>
              คุณชื่ออะไรดี?
            </h2>
            <p style={{ color: 'var(--text-mist)', fontSize: 'var(--text-sm)', margin: '0 0 16px' }}>
              ใส่ชื่อเล่นไว้โชว์บนจอทีวีตอนขึ้นเพลงของคุณ (หรือกดข้ามเพื่อใช้ "ไม่ระบุตัวตน")
            </p>
            <input
              className="field-input"
              enterKeyHint="done"
              placeholder="ใส่ชื่อเล่นของคุณ..."
              value={draftWelcomeName}
              onChange={(e) => setDraftWelcomeName(e.target.value)}
              maxLength={40}
              autoFocus
              style={{ marginBottom: 14 }}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="submit" className="btn-primary" style={{ width: '100%' }}>
                เริ่มเลือกเพลงเลย
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ width: '100%' }}
                onClick={() => finishOnboarding('')}
              >
                ข้าม (ไม่ระบุตัวตน)
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="remote-shell">
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12,
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h1
              className="font-display"
              style={{
                fontSize: '1.15rem',
                fontWeight: 700,
                margin: 0,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {state?.settings?.roomTitle || 'Happy New Year 2027'}
            </h1>
            <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
              {!connected
                ? 'กำลังเชื่อมต่อ...'
                : scheduleState?.isOverridden && activeSlot
                  ? `${activeSlot.title} • กำลังลองแสดง`
                  : scheduleState?.waitingForSongEnd
                    ? `${activeSlot?.title || 'กำลังเปลี่ยนช่วง'} • รอเพลงนี้จบก่อน`
                    : scheduleState?.enabled && activeSlot
                      ? `${activeSlot.title} • เหลือ ${formatTimer(scheduleState.remainingSeconds)}`
                      : 'พร้อมรับคิวเพลง'}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {!activeControlMedia && cheerAvailable && (
              <button
                type="button"
                className="btn-icon"
                style={{ width: 38, height: 38 }}
                title="เชียร์สดขึ้นจอทีวี"
                onClick={() => setShowCheer(true)}
              >
                <Flame size={16} color="var(--champagne)" />
              </button>
            )}
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 38, padding: '6px 12px', fontSize: 'var(--text-sm)' }}
              onClick={() => {
                setShowPinModal(false);
                setShowNameModal((v) => !v);
              }}
            >
              <User size={14} color="var(--champagne)" />
              {singerName.trim() || 'ไม่ระบุตัวตน'}
            </button>

            <button
              type="button"
              className="btn-icon"
              style={{ width: 38, height: 38 }}
              title={isHostUnlocked ? 'โหมด Host เปิดอยู่' : 'ปลดล็อกโหมด Host'}
              onClick={() => {
                if (isHostUnlocked && state?.settings?.pinEnabled) {
                  logoutHost();
                  showToast('ล็อกโหมด Host แล้ว');
                } else {
                  setShowNameModal(false);
                  setShowPinModal((v) => !v);
                }
              }}
            >
              {isHostUnlocked ? (
                <Unlock size={16} color="var(--mint)" />
              ) : (
                <Lock size={16} />
              )}
            </button>
          </div>
        </header>

        {showNameModal && (
          <form
            className="surface-panel"
            style={{ padding: 12, marginBottom: 14 }}
            onSubmit={(e) => {
              e.preventDefault();
              setShowNameModal(false);
            }}
          >
            <label
              style={{
                display: 'block',
                fontSize: 'var(--text-sm)',
                color: 'var(--text-mist)',
                marginBottom: 6,
              }}
            >
              ชื่อคนขอเพลง (เว้นว่างไว้ = ไม่ระบุตัวตน)
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="field-input"
                enterKeyHint="done"
                placeholder="ใส่ชื่อเล่น..."
                value={singerName}
                onChange={(e) => setSingerName(e.target.value)}
                maxLength={40}
              />
              <button type="submit" className="btn-primary">
                ตกลง
              </button>
            </div>
          </form>
        )}

        {showPinModal && !isHostUnlocked && (
          <form
            onSubmit={handlePinSubmit}
            className="surface-panel"
            style={{ padding: 14, marginBottom: 14 }}
          >
            <div style={{ fontWeight: 700, marginBottom: 8 }}>ปลดล็อกแท็บคุมงาน Host</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="password"
                inputMode="numeric"
                enterKeyHint="go"
                className="field-input"
                placeholder="กรอกรหัส PIN (ค่าเริ่มต้น 1234)"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
              />
              <button type="submit" className="btn-primary" style={{ flexShrink: 0 }}>
                ปลดล็อก
              </button>
            </div>
            {pinError && (
              <p style={{ color: 'var(--crimson)', fontSize: 'var(--text-sm)', margin: '6px 0 0' }}>
                {pinError}
              </p>
            )}
          </form>
        )}

        {/* Activity Selector (hidden on Host tab and Tonight's Schedule overview) */}
        {tab !== 'host' && !(tab === 'queue' && queueSubTab === 'schedule') && state && (
          <div style={{ marginBottom: 14 }}>
            <ActivitySelector
              state={state}
              scheduleState={scheduleState}
              selectedKey={selectedQueueKey}
              onSelectKey={setSelectedQueueKey}
            />
          </div>
        )}

        {/* Tab 1: Search & Add */}
        {tab === 'search' && (
          <SongSearchBox
            onAddSong={handleAdd}
            onAddBatch={handleAddBatch}
            targetLabel={selectedQueueKey !== activeQueueKey ? selectedSlotLabel : ''}
            siriResetNonce={siriResetNonce}
          />
        )}

        {/* Tab 2: Queue, History & Tonight's Schedule (Clean 3-Pill Switch) */}
        {tab === 'queue' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              className="segmented"
              role="tablist"
              aria-label="มุมมองคิวเพลง"
              style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={queueSubTab === 'queue'}
                className={`segmented-btn ${queueSubTab === 'queue' ? 'active-gold' : ''}`}
                style={{ padding: '7px 6px' }}
                onClick={() => setQueueSubTab('queue')}
              >
                คิวถัดไป ({selectedQueue.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={queueSubTab === 'history'}
                className={`segmented-btn ${queueSubTab === 'history' ? 'active-gold' : ''}`}
                style={{ padding: '7px 6px' }}
                onClick={() => setQueueSubTab('history')}
              >
                ประวัติ ({history.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={queueSubTab === 'schedule'}
                className={`segmented-btn ${queueSubTab === 'schedule' ? 'active-gold' : ''}`}
                style={{ padding: '7px 6px' }}
                onClick={() => setQueueSubTab('schedule')}
              >
                ตารางคืนนี้
              </button>
            </div>

            {queueSubTab === 'queue' && (
              <section className="surface-panel" style={{ padding: 14 }}>
                <h2 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: '0 0 10px' }}>
                  คิว: {selectedSlotLabel} ({selectedQueue.length})
                </h2>
                {selectedQueue.length === 0 ? (
                  <p style={{ margin: 0, color: 'var(--text-mist)' }}>
                    ยังไม่มีเพลงในคิวนี้ — เลือกเพิ่มเพลงจากแท็บ "เลือกเพลง" ได้เลย
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {selectedQueue.map((song, idx) => {
                      const canDelete = isHostUnlocked || song.clientId === clientId;
                      return (
                        <div
                          key={song.id}
                          className={idx > 0 ? 'divider-row' : ''}
                          style={{ padding: '12px 0' }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span
                              className="tabular"
                              style={{ width: 24, color: 'var(--champagne)', fontWeight: 700, flexShrink: 0 }}
                            >
                              {idx + 1}
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div
                                style={{
                                  fontWeight: 600,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {song.title}
                              </div>
                              <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
                                {song.singerName}
                                {song.durationText ? ` • ${song.durationText}` : ''}
                              </div>
                              {song.siriMessage && (
                                <div
                                  style={{
                                    fontSize: '0.75rem',
                                    color: 'var(--champagne)',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    marginTop: 2,
                                  }}
                                >
                                  ฝากสิริ: "{song.siriMessage}"
                                </div>
                              )}
                            </div>
                            {canDelete && (
                              <button
                                className="btn-icon"
                                style={{ width: 36, height: 36, flexShrink: 0 }}
                                title="ลบเพลง"
                                onClick={() => removeSong(song.id, selectedQueueKey)}
                              >
                                <Trash2 size={15} color="var(--crimson)" />
                              </button>
                            )}
                          </div>

                          {/* 4-Way Queue Controls for EVERYONE (No PIN required) */}
                          <div
                            className="queue-actions-row"
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(4, 1fr)',
                              gap: 6,
                            }}
                          >
                            <button
                              type="button"
                              className="queue-action-btn"
                              style={{ justifyContent: 'center' }}
                              disabled={idx === 0}
                              onClick={() => playNext(song.id, selectedQueueKey)}
                            >
                              ลัดคิว
                            </button>
                            <button
                              type="button"
                              className="queue-action-btn"
                              style={{ justifyContent: 'center' }}
                              disabled={idx === 0}
                              onClick={() => reorderQueue(idx, idx - 1, selectedQueueKey)}
                            >
                              <ArrowUp size={13} />
                              ขึ้น
                            </button>
                            <button
                              type="button"
                              className="queue-action-btn"
                              style={{ justifyContent: 'center' }}
                              disabled={idx === selectedQueue.length - 1}
                              onClick={() => reorderQueue(idx, idx + 1, selectedQueueKey)}
                            >
                              <ArrowDown size={13} />
                              ลง
                            </button>
                            <button
                              type="button"
                              className="queue-action-btn"
                              style={{ justifyContent: 'center' }}
                              disabled={idx === selectedQueue.length - 1}
                              onClick={() => moveToBottom(song.id, selectedQueueKey)}
                            >
                              ท้ายคิว
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {queueSubTab === 'history' && (
              <section className="surface-panel" style={{ padding: 14 }}>
                {wrappedStats.totalSongs > 0 && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gap: 8,
                      padding: '10px 12px',
                      marginBottom: 12,
                      borderRadius: 12,
                      background: 'var(--accent-soft)',
                      border: '1px solid var(--border-gold)',
                      textAlign: 'center',
                    }}
                  >
                    <div>
                      <div className="tabular font-display" style={{ fontWeight: 700, color: 'var(--champagne-bright)' }}>
                        {wrappedStats.totalSongs}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-mist)' }}>เพลงคืนนี้</div>
                    </div>
                    <div>
                      <div className="tabular font-display" style={{ fontWeight: 700, color: 'var(--champagne-bright)' }}>
                        {wrappedStats.uniqueSingers}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-mist)' }}>นักร้อง</div>
                    </div>
                    <div>
                      <div
                        className="font-display"
                        style={{
                          fontWeight: 700,
                          color: 'var(--champagne-bright)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {wrappedStats.topSingers[0]?.name || '-'}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-mist)' }}>ดาวเด่น</div>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <h2 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <History size={18} color="var(--champagne)" />
                    เพลงที่ร้องไปแล้ว ({history.length})
                  </h2>
                  {isHostUnlocked && history.length > 0 && (
                    <button
                      type="button"
                      className="btn-danger"
                      style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.8rem' }}
                      onClick={() => clearHistory()}
                    >
                      ล้างประวัติ
                    </button>
                  )}
                </div>

                {history.length === 0 ? (
                  <p style={{ margin: 0, color: 'var(--text-mist)' }}>
                    ยังไม่มีประวัติเพลงที่เล่นในคืนนี้
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {history.map((item, idx) => (
                      <div
                        key={`${item.id}-${idx}`}
                        className={idx > 0 ? 'divider-row' : ''}
                        style={{ padding: '10px 0', display: 'flex', alignItems: 'center', gap: 10 }}
                      >
                        <img
                          src={item.thumbnail}
                          alt=""
                          width={60}
                          height={40}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontWeight: 600,
                              fontSize: 'var(--text-sm)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {item.title}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-mist)' }}>
                            {item.singerName}
                            {item.durationText ? ` • ${item.durationText}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ minHeight: 36, padding: '5px 10px', fontSize: '0.8rem', flexShrink: 0 }}
                          onClick={() => handleAdd(item, '')}
                        >
                          <Plus size={14} />
                          ร้องอีก
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {queueSubTab === 'schedule' && (
              <section className="surface-panel" style={{ padding: 14 }}>
                <h2 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: '0 0 10px' }}>
                  ตารางกิจกรรมคืนนี้ ({(state?.schedule || []).length})
                </h2>
                {!scheduleState?.enabled ? (
                  <p style={{ margin: 0, color: 'var(--text-mist)', fontSize: 'var(--text-sm)' }}>
                    ตอนนี้เปิดเพลงอิสระ (ยังไม่ได้เปิดตารางเวลา) แต่คุณยังแตะแถบด้านบนเพื่อจองเพลงล่วงหน้าได้
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {(state?.schedule || []).map((slot, idx) => {
                      const isCurrent = activeSlot?.id === slot.id;
                      return (
                        <div
                          key={slot.id}
                          className={idx > 0 ? 'divider-row' : ''}
                          style={{ padding: '9px 0', display: 'flex', justifyContent: 'space-between', gap: 8 }}
                        >
                          <span style={{ color: isCurrent ? 'var(--champagne-bright)' : 'var(--text-ivory)', fontWeight: isCurrent ? 700 : 400 }}>
                            {slot.title}
                          </span>
                          <span className="tabular" style={{ color: 'var(--text-mist)', flexShrink: 0 }}>
                            {slot.startTime}–{slot.endTime}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* Tab 3: Full Mobile Host Control (Clean 4 Sub-Tabs) */}
        {tab === 'host' && isHostUnlocked && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              className="segmented"
              role="tablist"
              aria-label="เมนูคุมงาน Host"
              style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)' }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={hostSubTab === 'player'}
                className={`segmented-btn ${hostSubTab === 'player' ? 'active-gold' : ''}`}
                style={{ padding: '8px 4px', fontSize: '0.82rem' }}
                onClick={() => setHostSubTab('player')}
              >
                รีโมต
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={hostSubTab === 'party'}
                className={`segmented-btn ${hostSubTab === 'party' ? 'active-gold' : ''}`}
                style={{ padding: '8px 4px', fontSize: '0.82rem' }}
                onClick={() => setHostSubTab('party')}
              >
                ปาร์ตี้
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={hostSubTab === 'schedule'}
                className={`segmented-btn ${hostSubTab === 'schedule' ? 'active-gold' : ''}`}
                style={{ padding: '8px 4px', fontSize: '0.82rem' }}
                onClick={() => setHostSubTab('schedule')}
              >
                ตาราง
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={hostSubTab === 'settings'}
                className={`segmented-btn ${hostSubTab === 'settings' ? 'active-gold' : ''}`}
                style={{ padding: '8px 4px', fontSize: '0.82rem' }}
                onClick={() => setHostSubTab('settings')}
              >
                ตั้งค่า
              </button>
            </div>

            {hostSubTab === 'player' && (
              <section className="surface-panel" style={{ padding: 16 }}>
                <h2 className="font-display" style={{ fontSize: 'var(--text-lg)', margin: '0 0 12px' }}>
                  ควบคุมการเล่นบนจอทีวี
                </h2>

                {activeControlMedia ? (
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 14 }}>
                    <img
                      src={activeControlMedia.thumbnail}
                      alt=""
                      width={84}
                      height={50}
                      style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 'var(--text-sm)',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {activeControlMedia.title}
                      </div>
                      <div style={{ fontSize: 'var(--text-sm)', color: 'var(--champagne)' }}>
                        {activeControlMedia.subtitle}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p style={{ color: 'var(--text-mist)', margin: '0 0 14px', fontSize: 'var(--text-sm)' }}>
                    ยังไม่มีเพลงหรือคลิปที่กำลังเล่น
                  </p>
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns:
                      effectiveMode === 'youtube_live' ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)',
                    gap: 8,
                    marginBottom: 14,
                  }}
                >
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ padding: '8px 10px' }}
                    onClick={() =>
                      sendPlayerCmd(state?.playerState?.isPlaying ? 'pause' : 'play')
                    }
                  >
                    {state?.playerState?.isPlaying ? <Pause size={17} /> : <Play size={17} />}
                    {state?.playerState?.isPlaying ? 'หยุด' : 'เล่น'}
                  </button>
                  {effectiveMode !== 'youtube_live' && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '8px 10px' }}
                      onClick={() => sendPlayerCmd('skip')}
                    >
                      <SkipForward size={17} />
                      ข้ามเพลง
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '8px 10px' }}
                    onClick={() => sendPlayerCmd('replay')}
                  >
                    <RotateCcw size={17} />
                    เริ่มใหม่
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 38, height: 38 }}
                    onClick={() =>
                      sendPlayerCmd(
                        'volume',
                        currentVolume > 0 ? 0 : prevVolumeRef.current || 85
                      )
                    }
                    title={currentVolume > 0 ? 'ปิดเสียง' : 'เปิดเสียง'}
                  >
                    {currentVolume > 0 ? <Volume2 size={17} /> : <VolumeX size={17} color="var(--crimson)" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draftVolume ?? currentVolume}
                    onChange={(e) => handleVolumeSlide(Number(e.target.value))}
                    onMouseUp={(e) => commitVolumeImmediate(Number(e.currentTarget.value))}
                    onTouchEnd={(e) => commitVolumeImmediate(Number(e.currentTarget.value))}
                    onKeyUp={(e) => commitVolumeImmediate(Number(e.currentTarget.value))}
                    onBlur={(e) => {
                      if (draftVolume !== null) commitVolumeImmediate(Number(e.currentTarget.value));
                    }}
                    style={{ flex: 1, accentColor: 'var(--champagne)' }}
                    aria-label="ระดับเสียงทีวี"
                  />
                  <span className="tabular" style={{ width: 42, textAlign: 'right', fontSize: 'var(--text-sm)' }}>
                    {draftVolume ?? currentVolume}%
                  </span>
                </div>

                <PlaybackSeekControls
                  nowPlaying={nowPlaying}
                  activeMedia={activeControlMedia}
                  isLiveSlot={Boolean(activeControlMedia?.isLiveSlot)}
                  compactJump={true}
                  showJump={showJump}
                  progress={playerProgress}
                  onSeekRelative={(delta) => sendPlayerCmd('seek-relative', delta)}
                  onSeekTo={(sec) => sendPlayerCmd('seek-to', sec)}
                  onSeekLive={() => sendPlayerCmd('seek-live')}
                  showToast={showToast}
                />

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginTop: 12,
                  }}
                >
                  <button
                    type="button"
                    className={state?.playerState?.showQrOnTv ? 'btn-primary' : 'btn-secondary'}
                    style={{ flex: '1 1 110px', minHeight: 40, padding: '6px 8px', fontSize: 'var(--text-sm)' }}
                    onClick={() => sendPlayerCmd('toggle-qr')}
                  >
                    <QrCode size={15} />
                    {state?.playerState?.showQrOnTv ? 'ซ่อน QR' : 'แสดง QR'}
                  </button>
                  <CaptionMenuButton
                    enabled={captionsEnabled}
                    lang={captionLang}
                    videoTracks={
                      activeControlMedia?.videoId &&
                      captionTracks?.videoId === activeControlMedia.videoId
                        ? captionTracks.tracks
                        : []
                    }
                    openUp={true}
                    onChange={(val) => sendPlayerCmd('captions', val)}
                    style={{ flex: '1 1 110px' }}
                  />
                  {activeControlMedia && !playerProgress?.isLiveStream && (
                    <button
                      type="button"
                      className={showJump ? 'btn-primary' : 'btn-secondary'}
                      style={{ flex: '1 1 110px', minHeight: 40, padding: '6px 8px', fontSize: 'var(--text-sm)' }}
                      onClick={() => setShowJump((v) => !v)}
                    >
                      <Clock size={15} />
                      ข้ามไปนาที
                    </button>
                  )}
                </div>
              </section>
            )}

            {hostSubTab === 'party' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <section className="surface-panel" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 6 }}>
                    <Megaphone size={18} color="var(--champagne)" />
                    ประกาศด่วนด้วยเสียงสิริ (Megaphone)
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
                    หรี่เสียงเพลงเหลือ 25% + ขึ้นป้ายประกาศกลางจอทีวี + สิริอ่านให้ทันที
                  </p>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ width: '100%' }}
                    onClick={() => setShowAnnounce(true)}
                  >
                    <Megaphone size={17} />
                    พิมพ์ข้อความประกาศขึ้นจอทีวี
                  </button>
                </section>

                <section className="surface-panel" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 10 }}>
                    <Dices size={18} color="var(--champagne)" />
                    วงล้อสุ่มปาร์ตี้ขึ้นจอทีวี
                  </div>
                  <SpinWheelPanel
                    history={history}
                    queues={queues}
                    nowPlaying={nowPlaying}
                    onSpin={triggerSpinWheel}
                    onCloseTvWheel={closeSpinWheel}
                    showToast={showToast}
                  />
                </section>

                <section className="surface-panel" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, marginBottom: 8 }}>
                    <Trophy size={18} color="var(--champagne)" />
                    สรุปสถิติปาร์ตี้คืนนี้ (Party Wrapped)
                  </div>
                  <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)', marginBottom: 12 }}>
                    ร้องไปแล้ว <strong style={{ color: 'var(--text-ivory)' }}>{wrappedStats.totalSongs}</strong> เพลง • นักร้อง <strong style={{ color: 'var(--text-ivory)' }}>{wrappedStats.uniqueSingers}</strong> คน • ดาวเด่น: <strong style={{ color: 'var(--champagne)' }}>{wrappedStats.topSingers[0]?.name || '-'}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ width: '100%' }}
                    onClick={async () => {
                      const res = await triggerShowWrapped();
                      if (res?.ok) showToast('แสดงหน้าสรุปปาร์ตี้ขึ้นจอทีวีแล้ว!');
                    }}
                  >
                    <Trophy size={16} color="var(--champagne)" />
                    โชว์สรุปสถิติขึ้นจอทีวี
                  </button>
                </section>
              </div>
            )}

            {hostSubTab === 'schedule' && (
              <SchedulePanel
                state={state}
                scheduleState={scheduleState}
                hostPin={hostPin}
                showToast={showToast}
                saveSchedule={saveSchedule}
                toggleScheduleEnabled={toggleScheduleEnabled}
                extendSchedule={extendSchedule}
                overrideSchedule={overrideSchedule}
                clearOverride={clearOverride}
                loadPreset={loadPreset}
              />
            )}

            {hostSubTab === 'settings' && (
              <SettingsPanel
                state={state}
                hostPin={hostPin}
                showToast={showToast}
                updateSettings={updateSettings}
                verifyPin={verifyPin}
                triggerTestCountdown={triggerTestCountdown}
                tvVoices={tvVoices}
                serverVoices={serverVoices}
                refreshVoices={refreshVoices}
                triggerTestVoice={triggerTestVoice}
              />
            )}
          </div>
        )}
      </div>

      {/* Persistent Mini-Player */}
      {activeControlMedia && (
        <div className="remote-miniplayer">
          <div className="remote-miniplayer-inner">
            <img
              src={activeControlMedia.thumbnail}
              alt=""
              width={44}
              height={32}
              style={{ borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: 'var(--text-sm)',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {activeControlMedia.title}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--champagne)' }}>
                กำลังเล่น • {activeControlMedia.subtitle}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              {cheerAvailable && (
                <button
                  className="btn-icon"
                  style={{ width: 36, height: 36 }}
                  onClick={() => setShowCheer(true)}
                  aria-label="เชียร์สดขึ้นจอทีวี"
                >
                  <Flame size={15} color="var(--champagne)" />
                </button>
              )}
              {isHostUnlocked && (
                <>
                  <button
                    className="btn-icon"
                    style={{ width: 36, height: 36 }}
                    onClick={() =>
                      sendPlayerCmd(state?.playerState?.isPlaying ? 'pause' : 'play')
                    }
                    aria-label="เล่นหรือหยุด"
                  >
                    {state?.playerState?.isPlaying ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  {effectiveMode !== 'youtube_live' && (
                    <button
                      className="btn-icon"
                      style={{ width: 36, height: 36 }}
                      onClick={() => sendPlayerCmd('skip')}
                      aria-label="ข้ามเพลง"
                    >
                      <SkipForward size={15} />
                    </button>
                  )}
                  <button
                    className="btn-icon"
                    style={{ width: 36, height: 36 }}
                    onClick={() => sendPlayerCmd('toggle-qr')}
                    aria-label="เปิดปิด QR บนทีวี"
                  >
                    <QrCode
                      size={15}
                      color={state?.playerState?.showQrOnTv ? 'var(--champagne)' : undefined}
                    />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Song Confirm Modal */}
      {duplicateConfirm && (
        <div
          className="schedule-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันเพิ่มเพลงซ้ำ"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDuplicateConfirm(null);
          }}
        >
          <div className="schedule-modal-sheet" style={{ maxWidth: 400, padding: 20 }}>
            <h3 className="font-display" style={{ fontSize: '1.15rem', margin: '0 0 8px' }}>
              เพลงนี้อยู่ในคิวแล้ว!
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
              "{duplicateConfirm.video.title}" กำลังเล่นหรืออยู่ในคิวแล้ว ต้องการเพิ่มซ้ำอีกรอบไหม?
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1 }}
                onClick={async () => {
                  const pending = duplicateConfirm;
                  setDuplicateConfirm(null);
                  const res = await commitAdd(pending.video, pending.siriMessage);
                  if (res?.ok) {
                    setSiriResetNonce((n) => n + 1);
                  }
                }}
              >
                เพิ่มซ้ำเลย
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDuplicateConfirm(null)}
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}

      <CheerSheet
        open={showCheer}
        onClose={() => setShowCheer(false)}
        partySettings={partyCfg}
        onReact={(payload) => sendReaction(payload)}
        onSendPhoto={sendPartyPhoto}
        showToast={showToast}
      />

      <AnnounceModal
        open={showAnnounce}
        onClose={() => setShowAnnounce(false)}
        onSend={sendAnnouncement}
        showToast={showToast}
      />

      {/* Bottom Tab Bar */}
      <nav className="remote-tabbar" aria-label="เมนูหลักมือถือ">
        <div
          className="remote-tabbar-inner"
          style={{ gridTemplateColumns: isHostUnlocked ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)' }}
        >
          <button
            className={`remote-tab ${tab === 'search' ? 'active' : ''}`}
            onClick={() => setTab('search')}
          >
            <Search size={20} />
            <span>เลือกเพลง</span>
          </button>
          <button
            className={`remote-tab ${tab === 'queue' ? 'active' : ''}`}
            onClick={() => setTab('queue')}
          >
            <ListMusic size={20} />
            <span>คิว &amp; กิจกรรม ({selectedQueue.length})</span>
          </button>
          {isHostUnlocked && (
            <button
              className={`remote-tab ${tab === 'host' ? 'active' : ''}`}
              onClick={() => setTab('host')}
            >
              <SlidersHorizontal size={20} />
              <span>คุมงาน Host</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
