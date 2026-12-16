import { useEffect, useState } from 'react';
import {
  BellRing,
  Check,
  ChevronDown,
  Copy,
  Flame,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  Volume2,
  Wifi,
} from 'lucide-react';
import { QrCodeBox } from './QrCodeBox.jsx';
import { unlockAudioEngine } from '../utils/audioEngine.js';
import { playPartySfx } from '../utils/partySfx.js';
import { speakThai } from '../utils/siriVoice.js';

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
}) {
  const [roomTitle, setRoomTitle] = useState(state?.settings?.roomTitle || '');
  const [customHost, setCustomHost] = useState(state?.settings?.customHost || '');
  const [newPin, setNewPin] = useState('');
  const [copied, setCopied] = useState(false);
  const [uploadingLobbyBg, setUploadingLobbyBg] = useState(false);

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

  const voice = state?.settings?.voice || {
    enabled: true,
    announceWarnings: true,
    announceCountdown10: true,
  };
  const party = state?.settings?.party || {
    reactionsEnabled: true,
    soundboardEnabled: true,
    reactionCooldownEnabled: true,
    photosEnabled: true,
    autoDjEnabled: false,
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

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                await unlockAudioEngine();
                speakThai('สวัสดีปีใหม่ 2027 ค่ะ อีกสักครู่จะเข้าสู่ช่วงเคาน์ดาวน์ดูพลุแล้วนะคะ', {
                  chime: 'notice',
                });
              }}
            >
              <BellRing size={16} color="var(--champagne)" />
              ลองฟังเสียงสิริ (เครื่องนี้)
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
                className="btn-primary"
                onClick={() => triggerTestCountdown('เคาน์ดาวน์ดูพลุ 2027')}
              >
                <Sparkles size={16} />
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
                const res = await updateSettings({ newPin });
                if (res?.ok) {
                  await verifyPin(newPin);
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
