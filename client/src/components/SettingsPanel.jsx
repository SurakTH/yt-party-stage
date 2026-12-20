import { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  ChevronDown,
  Copy,
  Flame,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Tv,
  Upload,
  Volume2,
  Wifi,
} from 'lucide-react';
import { QrCodeBox } from './QrCodeBox.jsx';
import { unlockAudioEngine } from '../utils/audioEngine.js';
import { playPartySfx } from '../utils/partySfx.js';
import {
  DEFAULT_VOICE_SETTINGS,
  SERVER_TTS_VOICE_URI,
  buildVoiceMenuGroups,
  normalizeVoiceSettings,
  pickBestMacOsEnhancedVoice,
  refreshAvailableThaiVoices,
  speakThai,
} from '../utils/siriVoice.js';

const THEMES = [
  { id: 'newyear', label: '🎆 ปีใหม่ทอง' },
  { id: 'neon', label: '⚡ Neon Club' },
  { id: 'cozy', label: '🎂 วันเกิดอบอุ่น' },
];

export function SettingsPanel({
  state,
  hostPin,
  showToast,
  updateSettings,
  verifyPin,
  triggerTestCountdown,
  tvVoices = [],
  serverVoices = [],
  refreshVoices,
  triggerTestVoice,
}) {
  const [roomTitle, setRoomTitle] = useState(state?.settings?.roomTitle || '');
  const [customHost, setCustomHost] = useState(state?.settings?.customHost || '');
  const [newPin, setNewPin] = useState('');
  const [copied, setCopied] = useState(false);
  const [uploadingLobbyBg, setUploadingLobbyBg] = useState(false);
  const [refreshingVoices, setRefreshingVoices] = useState(false);

  useEffect(() => {
    if (typeof state?.settings?.roomTitle === 'string') {
      setRoomTitle(state.settings.roomTitle);
    }
  }, [state?.settings?.roomTitle]);

  useEffect(() => {
    if (typeof state?.settings?.customHost === 'string') {
      setCustomHost(state.settings.customHost);
    }
  }, [state?.settings?.customHost]);

  const voice = {
    enabled: true,
    announceWarnings: true,
    announceCountdown10: true,
    ...normalizeVoiceSettings(state?.settings?.voice || {}),
    ...(state?.settings?.voice || {}),
  };
  const [voiceDraft, setVoiceDraft] = useState(() => normalizeVoiceSettings(voice));
  const voiceDraftRef = useRef(voiceDraft);
  voiceDraftRef.current = voiceDraft;
  const draggingSliderRef = useRef(false);
  const dirtySliderRef = useRef(false);
  const sliderCommitTimerRef = useRef(null);

  useEffect(() => {
    if (!draggingSliderRef.current && !dirtySliderRef.current) {
      const normalized = normalizeVoiceSettings(state?.settings?.voice || {});
      voiceDraftRef.current = normalized;
      setVoiceDraft(normalized);
    }
  }, [
    state?.settings?.voice?.voiceURI,
    state?.settings?.voice?.rate,
    state?.settings?.voice?.pitch,
    state?.settings?.voice?.volume,
    state?.settings?.voice?.duckVolume,
    state?.settings?.voice?.chimeEnabled,
  ]);

  useEffect(() => {
    return () => {
      if (sliderCommitTimerRef.current) {
        clearTimeout(sliderCommitTimerRef.current);
      }
    };
  }, []);

  const commitVoicePatch = (patch) => {
    if (sliderCommitTimerRef.current) {
      clearTimeout(sliderCommitTimerRef.current);
      sliderCommitTimerRef.current = null;
    }
    dirtySliderRef.current = false;
    return updateSettings({
      voice: {
        ...voice,
        ...patch,
      },
    });
  };

  const handleSliderChange = (key, rawVal) => {
    const next = normalizeVoiceSettings({ ...voiceDraftRef.current, [key]: rawVal });
    voiceDraftRef.current = next;
    dirtySliderRef.current = true;
    setVoiceDraft(next);
    if (sliderCommitTimerRef.current) {
      clearTimeout(sliderCommitTimerRef.current);
    }
    sliderCommitTimerRef.current = setTimeout(() => {
      sliderCommitTimerRef.current = null;
      if (!draggingSliderRef.current && dirtySliderRef.current) {
        commitVoicePatch({ [key]: voiceDraftRef.current[key] });
      }
    }, 350);
  };

  const handleSliderRelease = (key) => {
    draggingSliderRef.current = false;
    if (dirtySliderRef.current || sliderCommitTimerRef.current) {
      commitVoicePatch({ [key]: voiceDraftRef.current[key] });
    }
  };

  const party = state?.settings?.party || {
    reactionsEnabled: true,
    soundboardEnabled: true,
    reactionCooldownEnabled: true,
    photosEnabled: true,
    autoDjEnabled: false,
    upNextBannerEnabled: true,
  };
  const currentTheme = state?.settings?.theme || 'newyear';
  const joinUrl = state?.network?.activeUrl || window.location.origin;

  const copyLink = () => {
    navigator.clipboard?.writeText(joinUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const toggleVoice = (key) => {
    updateSettings({
      voice: {
        ...voice,
        [key]: !voice[key],
      },
    });
  };

  const toggleParty = (key) => {
    updateSettings({
      party: {
        ...party,
        [key]: !party[key],
      },
    });
  };

  const handleLobbyBgUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLobbyBg(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const resp = await fetch('/api/upload-bg', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-host-pin': hostPin || '',
        },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await resp.json();
      if (resp.ok && data.url) {
        await updateSettings({ lobbyBg: data.url });
        showToast?.('เปลี่ยนพื้นหลังหน้าพักแล้ว');
      } else {
        showToast?.(data?.error || 'อัปโหลดรูปไม่สำเร็จ');
      }
    } catch {
      showToast?.('อัปโหลดรูปไม่สำเร็จ');
    } finally {
      setUploadingLobbyBg(false);
    }
  };

  const currentLobbyBg = state?.settings?.lobbyBg || '/assets/ny-stage-backdrop.jpg';
  const lobbyFireworks = state?.settings?.lobbyFireworks !== false;
  const freeplayShowSongPopup = state?.settings?.freeplayShowSongPopup !== false;

  const { macVoices, browserVoices } = buildVoiceMenuGroups({ tvVoices, serverVoices });
  const autoMacVoice = pickBestMacOsEnhancedVoice(serverVoices);
  const naturalBrowserVoices = browserVoices.filter((v) => !v.isRobotic);
  const totalNaturalVoices = macVoices.length + naturalBrowserVoices.length;
  const allKnownVoiceURIs = new Set([
    SERVER_TTS_VOICE_URI,
    ...macVoices.map((v) => v.voiceURI),
    ...browserVoices.map((v) => v.voiceURI),
  ]);

  const handleRefreshVoices = async () => {
    if (refreshingVoices) return;
    setRefreshingVoices(true);
    try {
      const localBrowserVoices = refreshAvailableThaiVoices();
      if (refreshVoices) {
        const res = await refreshVoices();
        if (res?.ok) {
          const nextGroups = buildVoiceMenuGroups({
            tvVoices: Array.isArray(res.tvVoices) && res.tvVoices.length > 0 ? res.tvVoices : tvVoices,
            serverVoices: Array.isArray(res.serverVoices) ? res.serverVoices : serverVoices,
          });
          const count = nextGroups.macVoices.length + nextGroups.browserVoices.length;
          showToast?.(`อัปเดตรายชื่อเสียงแล้ว (พบ ${count} เสียง)`);
        } else {
          showToast?.(res?.error || 'รีเฟรชรายชื่อเสียงไม่สำเร็จ');
        }
      } else {
        const count = macVoices.length + localBrowserVoices.length;
        showToast?.(`อัปเดตรายชื่อเสียงแล้ว (พบ ${count} เสียง)`);
      }
    } catch {
      showToast?.('รีเฟรชรายชื่อเสียงไม่สำเร็จ');
    } finally {
      setRefreshingVoices(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 1. Theme & Lobby Backdrop */}
      <details className="accordion-card" open>
        <summary className="accordion-summary">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Palette size={18} color="var(--champagne)" />
            ธีมสีปาร์ตี้ &amp; พื้นหลังหน้าพัก
          </span>
          <ChevronDown size={17} color="var(--text-mist)" />
        </summary>
        <div className="accordion-body">
          <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
            เลือกธีมสี (เปลี่ยนพร้อมกันทั้งจอ TV และมือถือทุกเครื่อง):
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={currentTheme === t.id ? 'btn-primary' : 'btn-secondary'}
                style={{ minHeight: 40, padding: '6px 6px', fontSize: '0.8rem' }}
                onClick={() => updateSettings({ theme: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="divider-row" style={{ paddingTop: 10, fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
            พื้นหลังหน้าจอพัก (ตอนยังไม่มีคิว):
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            <button
              type="button"
              className={currentLobbyBg === '/assets/ny-stage-backdrop.jpg' ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 40, padding: '6px 8px', fontSize: 'var(--text-sm)' }}
              onClick={() => updateSettings({ lobbyBg: '/assets/ny-stage-backdrop.jpg' })}
            >
              พลุปีใหม่
            </button>
            <button
              type="button"
              className={currentLobbyBg === '/assets/ny-countdown-backdrop.jpg' ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 40, padding: '6px 8px', fontSize: 'var(--text-sm)' }}
              onClick={() => updateSettings({ lobbyBg: '/assets/ny-countdown-backdrop.jpg' })}
            >
              ประกายแชมเปญ
            </button>
            <button
              type="button"
              className={currentLobbyBg === 'gradient' ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 40, padding: '6px 8px', fontSize: 'var(--text-sm)' }}
              onClick={() => updateSettings({ lobbyBg: 'gradient' })}
            >
              พื้นสีเข้มเรียบ
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label className="btn-secondary" style={{ flex: 1 }}>
              <Upload size={16} />
              {uploadingLobbyBg ? 'กำลังอัปโหลด...' : 'อัปโหลดรูปเอง'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={handleLobbyBgUpload}
              />
            </label>
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                updateSettings({
                  lobbyBg: '/assets/ny-stage-backdrop.jpg',
                  lobbyFireworks: true,
                })
              }
              title="รีเซ็ตกลับภาพเดิม"
            >
              <RotateCcw size={16} />
              รีเซ็ต
            </button>
          </div>

          <SettingToggleRow
            label="แสดงแอนิเมชันพลุบนหน้าจอพัก"
            checked={lobbyFireworks}
            onToggle={() => updateSettings({ lobbyFireworks: !lobbyFireworks })}
          />
        </div>
      </details>

      {/* 2. Thai Siri Voice & Pop-up */}
      <details className="accordion-card">
        <summary className="accordion-summary">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Volume2 size={18} color="var(--champagne)" />
            เสียงสิริ &amp; ป๊อปอัปแจ้งเตือน
          </span>
          <ChevronDown size={17} color="var(--text-mist)" />
        </summary>
        <div className="accordion-body">
          <SettingToggleRow
            label="เปิดเสียงสิริแจ้งเตือนบนจอทีวี"
            checked={voice.enabled}
            onToggle={() => toggleVoice('enabled')}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, opacity: voice.enabled ? 1 : 0.45 }}>
            <SettingToggleRow
              label="เตือนก่อนเปลี่ยนกิจกรรม (5 นาที / 1 นาที)"
              checked={voice.announceWarnings}
              onToggle={() => toggleVoice('announceWarnings')}
            />
            <SettingToggleRow
              label="นับถอยหลัง 10 วิสุดท้าย + ประกาศเริ่มกิจกรรมใหม่"
              checked={voice.announceCountdown10}
              onToggle={() => toggleVoice('announceCountdown10')}
            />
            <SettingToggleRow
              label="ป๊อปอัปน่ารัก + เสียงสิริ + หรี่เสียง (โหมดเล่นอิสระ)"
              checked={freeplayShowSongPopup}
              onToggle={() => updateSettings({ freeplayShowSongPopup: !freeplayShowSongPopup })}
            />
          </div>

          <div className="voice-studio-box" style={{ opacity: voice.enabled ? 1 : 0.5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--champagne-bright)' }}>
                ปรับแต่งเสียงสิริ (ซิงก์ไปจอ TV)
              </span>
              <button
                type="button"
                className="btn-secondary"
                style={{ minHeight: 30, padding: '3px 10px', fontSize: '0.78rem' }}
                onClick={() => {
                  setVoiceDraft({ ...DEFAULT_VOICE_SETTINGS });
                  commitVoicePatch(DEFAULT_VOICE_SETTINGS);
                  showToast?.('รีเซ็ตค่าเสียงสิริเดิมแล้ว');
                }}
              >
                <RotateCcw size={13} />
                รีเซ็ตค่าเสียง
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <label style={{ fontSize: '0.78rem', color: 'var(--text-mist)' }}>
                  เลือกเสียงบนจอ TV
                </label>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 28, padding: '2px 9px', fontSize: '0.74rem' }}
                  disabled={refreshingVoices}
                  onClick={handleRefreshVoices}
                >
                  <RefreshCw size={12} />
                  {refreshingVoices ? 'กำลังรีเฟรช...' : 'รีเฟรชเสียง'}
                </button>
              </div>
              <select
                className="field-input"
                value={voiceDraft.voiceURI}
                onChange={(e) => {
                  const nextUri = e.target.value;
                  setVoiceDraft((prev) => ({ ...prev, voiceURI: nextUri }));
                  commitVoicePatch({ voiceURI: nextUri });
                }}
                style={{ minHeight: 40 }}
              >
                <option value="">
                  {autoMacVoice
                    ? `อัตโนมัติ (แนะนำ • ใช้ ${autoMacVoice.name})`
                    : 'อัตโนมัติ (แนะนำ • เลือกเสียงไทยที่ดีที่สุด)'}
                </option>
                {macVoices.length > 0 && (
                  <optgroup label="เสียงระบบ macOS (ความละเอียดสูง / ในเครื่อง)">
                    {macVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} (
                        {v.quality === 'premium'
                          ? 'Premium • macOS'
                          : v.quality === 'enhanced'
                            ? 'Enhanced • macOS'
                            : v.quality === 'siri'
                              ? 'Siri • macOS'
                              : 'macOS'}
                        )
                      </option>
                    ))}
                  </optgroup>
                )}
                {browserVoices.length > 0 && (
                  <optgroup label="เสียงในเบราว์เซอร์จอ TV">
                    {browserVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.isRobotic ? 'เสียงสังเคราะห์ eSpeak' : v.localService ? 'ในเครื่อง' : 'ออนไลน์'})
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="เสียงออนไลน์สำรอง">
                  <option value={SERVER_TTS_VOICE_URI}>
                    เสียงไทยออนไลน์ผ่านเซิร์ฟเวอร์ (แนะนำสำหรับ Linux / Firefox)
                  </option>
                </optgroup>
                {voiceDraft.voiceURI && !allKnownVoiceURIs.has(voiceDraft.voiceURI) && (
                  <option value={voiceDraft.voiceURI}>
                    {voiceDraft.voiceURI} (ค่าที่บันทึกไว้)
                  </option>
                )}
              </select>
              {browserVoices.length === 0 && macVoices.length === 0 && (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-mist)' }}>
                  เปิดหน้าจอ /tv ค้างไว้เพื่อดึงรายชื่อเสียงจริงของเครื่องทีวี (หากเครื่องไม่มีเสียงไทย โหมดอัตโนมัติจะใช้เสียงไทยออนไลน์ผ่านเซิร์ฟเวอร์)
                </div>
              )}
              {macVoices.length === 0 &&
                browserVoices.length > 0 &&
                browserVoices.every((v) => v.isRobotic) && (
                  <div style={{ fontSize: '0.74rem', color: 'var(--champagne-bright)' }}>
                    💡 เบราว์เซอร์จอ TV นี้มีเฉพาะเสียงสังเคราะห์ eSpeak — โหมด "อัตโนมัติ" จะใช้เสียงไทยออนไลน์ผ่านเซิร์ฟเวอร์ให้อัตโนมัติเพื่อให้ฟังชัดเป็นธรรมชาติ
                  </div>
                )}
              {totalNaturalVoices === 1 && (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-mist)' }}>
                  💡 เครื่องทีวีมีเสียงไทย 1 เสียง — โหลดเสียงเพิ่มได้ฟรีใน System Settings (Mac) / ตั้งค่าเสียง (Windows) หรือเปิด /tv ด้วย Edge/Chrome
                </div>
              )}
            </div>

            <VoiceSliderRow
              label="ความเร็วพูด"
              valueText={`${voiceDraft.rate.toFixed(2)}x`}
              min={0.6}
              max={1.5}
              step={0.02}
              value={voiceDraft.rate}
              onStart={() => {
                draggingSliderRef.current = true;
              }}
              onChange={(val) => handleSliderChange('rate', val)}
              onCommit={() => handleSliderRelease('rate')}
            />

            <VoiceSliderRow
              label="โทนเสียง (Pitch)"
              valueText={voiceDraft.pitch.toFixed(2)}
              min={0.6}
              max={1.4}
              step={0.02}
              value={voiceDraft.pitch}
              onStart={() => {
                draggingSliderRef.current = true;
              }}
              onChange={(val) => handleSliderChange('pitch', val)}
              onCommit={() => handleSliderRelease('pitch')}
            />

            <VoiceSliderRow
              label="ความดังเสียงสิริ"
              valueText={`${Math.round(voiceDraft.volume * 100)}%`}
              min={0.1}
              max={1.0}
              step={0.05}
              value={voiceDraft.volume}
              onStart={() => {
                draggingSliderRef.current = true;
              }}
              onChange={(val) => handleSliderChange('volume', val)}
              onCommit={() => handleSliderRelease('volume')}
            />

            <VoiceSliderRow
              label="ระดับเพลงขณะสิริพูด"
              valueText={`${Math.round(voiceDraft.duckVolume)}%`}
              min={0}
              max={50}
              step={5}
              value={voiceDraft.duckVolume}
              onStart={() => {
                draggingSliderRef.current = true;
              }}
              onChange={(val) => handleSliderChange('duckVolume', val)}
              onCommit={() => handleSliderRelease('duckVolume')}
            />

            <div style={{ fontSize: '0.73rem', color: 'var(--text-mist)' }}>
              หมายเหตุ: เสียงระบบ macOS และเสียงออนไลน์บางตัวอาจไม่เปลี่ยนโทนเสียง (Pitch)
            </div>

            <SettingToggleRow
              label="เสียงกระดิ่งนำก่อนสิริพูด"
              checked={voiceDraft.chimeEnabled !== false}
              onToggle={() => {
                const nextVal = !(voiceDraft.chimeEnabled !== false);
                setVoiceDraft((prev) => ({ ...prev, chimeEnabled: nextVal }));
                commitVoicePatch({ chimeEnabled: nextVal });
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
            {triggerTestVoice && (
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  if (dirtySliderRef.current || sliderCommitTimerRef.current) {
                    await commitVoicePatch(voiceDraftRef.current);
                  }
                  const res = await triggerTestVoice();
                  if (res?.ok) {
                    showToast?.(
                      res.tvConnected
                        ? 'ส่งเสียงทดสอบไปที่จอ TV แล้ว'
                        : 'ส่งคำสั่งแล้ว (กรุณาเปิดหน้าจอ /tv เพื่อฟัง)'
                    );
                  }
                }}
              >
                <Tv size={16} />
                ลองฟังบนจอ TV
              </button>
            )}
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                await unlockAudioEngine();
                speakThai('สวัสดีปีใหม่ 2027 ค่ะ อีกสักครู่จะเข้าสู่ช่วงเคาน์ดาวน์ดูพลุแล้วนะคะ', {
                  ...voiceDraft,
                  chime: voiceDraft.chimeEnabled ? 'notice' : null,
                });
              }}
            >
              <BellRing size={16} color="var(--champagne)" />
              ลองฟังเครื่องนี้
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                await unlockAudioEngine();
                playPartySfx('airhorn');
              }}
            >
              <Volume2 size={16} color="var(--champagne)" />
              ลองเสียงเอฟเฟกต์
            </button>
            {triggerTestCountdown && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => triggerTestCountdown('เคาน์ดาวน์ดูพลุ 2027')}
              >
                <Sparkles size={16} color="var(--champagne)" />
                ทดสอบนับถอยหลัง 10 วิ
              </button>
            )}
          </div>
        </div>
      </details>

      {/* 3. Live Party Reactions & Soundboard */}
      <details className="accordion-card">
        <summary className="accordion-summary">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={18} color="var(--champagne)" />
            รีแอคชั่นเชียร์สด &amp; เอฟเฟกต์เสียง
          </span>
          <ChevronDown size={17} color="var(--text-mist)" />
        </summary>
        <div className="accordion-body">
          <SettingToggleRow
            label="เปิดอีโมจิเชียร์ลอยบนจอทีวี (🔥 👏 ❤️ 🎉)"
            checked={party.reactionsEnabled !== false}
            onToggle={() => toggleParty('reactionsEnabled')}
          />
          <SettingToggleRow
            label="เปิดเสียงเอฟเฟกต์ปาร์ตี้ (ปรบมือ / แตร / พลุ)"
            checked={party.soundboardEnabled !== false}
            onToggle={() => toggleParty('soundboardEnabled')}
          />
          <SettingToggleRow
            label="เปิดคูลดาวน์กันสแปม (ส่งได้ 1 ครั้ง / 3 วินาที)"
            checked={party.reactionCooldownEnabled !== false}
            onToggle={() => toggleParty('reactionCooldownEnabled')}
          />
          <SettingToggleRow
            label="เปิดส่งรูปโพลารอยด์ขึ้นจอทีวี (📸)"
            checked={party.photosEnabled !== false}
            onToggle={() => toggleParty('photosEnabled')}
          />
          <SettingToggleRow
            label="เปิดโหมด Auto-DJ (สุ่มเล่นจากประวัติเมื่อคิวว่าง)"
            checked={Boolean(party.autoDjEnabled)}
            onToggle={() => toggleParty('autoDjEnabled')}
          />
          <SettingToggleRow
            label='แสดงป้าย "เพลงถัดไป" มุมจอก่อนจบเพลง 20 วิ'
            checked={party.upNextBannerEnabled !== false}
            onToggle={() => toggleParty('upNextBannerEnabled')}
          />
        </div>
      </details>

      {/* 4. Network, Room Title & PIN */}
      <details className="accordion-card">
        <summary className="accordion-summary">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Wifi size={18} color="var(--champagne)" />
            เครือข่าย LAN / Tailscale &amp; รหัส PIN
          </span>
          <ChevronDown size={17} color="var(--text-mist)" />
        </summary>
        <div className="accordion-body">
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="field-input"
              placeholder="ชื่องานปาร์ตี้"
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                await updateSettings({ roomTitle });
                showToast?.('บันทึกชื่องานแล้ว');
              }}
            >
              บันทึก
            </button>
          </div>

          <div className="segmented" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`segmented-btn ${
                state?.settings?.networkMode === 'lan' ? 'active-gold' : ''
              }`}
              onClick={() => updateSettings({ networkMode: 'lan' })}
            >
              Wi-Fi ในบ้าน
            </button>
            <button
              type="button"
              className={`segmented-btn ${
                state?.settings?.networkMode === 'tailscale' ? 'active-gold' : ''
              }`}
              disabled={!state?.network?.hasTailscale}
              onClick={() => updateSettings({ networkMode: 'tailscale' })}
            >
              Tailscale (4G/5G)
            </button>
            <button
              type="button"
              className={`segmented-btn ${
                state?.settings?.networkMode === 'custom' ? 'active-gold' : ''
              }`}
              onClick={() => updateSettings({ networkMode: 'custom' })}
            >
              กำหนดเอง
            </button>
          </div>

          {state?.settings?.networkMode === 'custom' && (
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="field-input"
                placeholder="เช่น macbook.tail123.ts.net:3456"
                value={customHost}
                onChange={(e) => setCustomHost(e.target.value)}
              />
              <button
                type="button"
                className="btn-primary"
                onClick={() => updateSettings({ customHost, networkMode: 'custom' })}
              >
                บันทึก
              </button>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              padding: 12,
              background: 'var(--input-bg)',
              borderRadius: 'var(--radius-md)',
            }}
          >
            <QrCodeBox value={joinUrl} size={136} />
            <div style={{ fontSize: 'var(--text-sm)', wordBreak: 'break-all', textAlign: 'center' }}>
              {joinUrl}
            </div>
            <button type="button" className="btn-secondary" onClick={copyLink}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
            </button>
          </div>

          <div className="divider-row" style={{ paddingTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={16} color="var(--champagne)" />
                ล็อกปุ่มคุมเพลงบนมือถือเพื่อน
              </div>
              <div style={{ fontSize: 'var(--text-sm)', color: 'var(--text-mist)' }}>
                เครื่อง Mac นี้ควบคุมได้ทันทีไม่ต้องใส่ PIN
              </div>
            </div>
            <button
              type="button"
              className={state?.settings?.pinEnabled ? 'btn-primary' : 'btn-secondary'}
              style={{ minHeight: 40, padding: '6px 14px' }}
              onClick={() => updateSettings({ pinEnabled: !state?.settings?.pinEnabled })}
            >
              {state?.settings?.pinEnabled ? 'เปิด PIN' : 'ปิด PIN'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="password"
              inputMode="numeric"
              className="field-input"
              placeholder="เปลี่ยน PIN ใหม่ (4–8 หลัก)"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                const cleanPin = newPin.trim();
                if (!/^\d{4,8}$/.test(cleanPin)) {
                  showToast?.('PIN ต้องเป็นตัวเลข 4–8 หลัก');
                  return;
                }
                const res = await updateSettings({ newPin: cleanPin });
                if (res?.ok) {
                  await verifyPin(cleanPin);
                  setNewPin('');
                  showToast?.('เปลี่ยน PIN แล้ว');
                }
              }}
            >
              เปลี่ยน
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}

function VoiceSliderRow({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onStart,
  onChange,
  onCommit,
}) {
  return (
    <div className="voice-slider-row">
      <div className="voice-slider-head">
        <span>{label}</span>
        <span className="tabular" style={{ color: 'var(--champagne-bright)', fontWeight: 600 }}>
          {valueText}
        </span>
      </div>
      <input
        type="range"
        className="voice-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={onStart}
        onTouchStart={onStart}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onTouchEnd={onCommit}
        onKeyUp={onCommit}
        onBlur={onCommit}
      />
    </div>
  );
}

function SettingToggleRow({ label, checked, onToggle }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 10,
        padding: '4px 0',
      }}
    >
      <span style={{ fontSize: 'var(--text-sm)' }}>{label}</span>
      <button
        type="button"
        className={checked ? 'btn-primary' : 'btn-secondary'}
        style={{ minHeight: 34, padding: '4px 12px', fontSize: 'var(--text-sm)', flexShrink: 0 }}
        onClick={onToggle}
      >
        {checked ? 'เปิด' : 'ปิด'}
      </button>
    </div>
  );
}
