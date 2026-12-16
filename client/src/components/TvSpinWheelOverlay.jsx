import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { FireworksCanvas } from './FireworksCanvas.jsx';
import { playPartySfx, playWheelTick } from '../utils/partySfx.js';
import { normalizeVoiceSettings, speakThai } from '../utils/siriVoice.js';

const SLICE_COLORS = [
  '#F59E0B',
  '#EC4899',
  '#38BDF8',
  '#10B981',
  '#8B5CF6',
  '#F43F5E',
  '#FBBF24',
  '#06B6D4',
];

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSlice(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export function TvSpinWheelOverlay({ spinEvent, voiceEnabled = true, voiceOpts = {}, onClose }) {
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [done, setDone] = useState(false);
  const [closeLeft, setCloseLeft] = useState(null);
  const [speechDone, setSpeechDone] = useState(true);
  const voiceEnabledRef = useRef(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;
  const voiceOptsRef = useRef(voiceOpts);
  voiceOptsRef.current = voiceOpts;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!spinEvent) return;
    setDone(false);
    setSpinning(false);
    setCloseLeft(null);
    setSpeechDone(true);
    setRotation(0);

    const n = spinEvent.items.length;
    const sliceDeg = 360 / n;
    const targetSliceCenter = spinEvent.winnerIndex * sliceDeg + sliceDeg / 2;
    const finalDeg = 360 * 6 + (360 - targetSliceCenter);

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setSpinning(true);
        setRotation(finalDeg);
      });
    });

    // Play decelerating tick clicks during spin
    const tickTimes = [
      120, 240, 370, 510, 670, 850, 1050, 1280, 1540, 1830, 2160, 2540, 2960, 3440, 3980,
    ];
    const tickTimers = tickTimes.map((ms) => setTimeout(() => playWheelTick(), ms));

    let cancelSpeech = () => {};
    const finishTimer = setTimeout(() => {
      setDone(true);
      setSpinning(false);
      playPartySfx('cheer');
      const autoSec = Number(spinEvent.autoCloseSeconds ?? 0);
      if (autoSec > 0) {
        setCloseLeft(autoSec);
      }
      if (voiceEnabledRef.current) {
        setSpeechDone(false);
        const opts = normalizeVoiceSettings(voiceOptsRef.current);
        cancelSpeech = speakThai(`ผู้โชคดีคือ ${spinEvent.winner} ค่ะ!`, {
          ...opts,
          chime: opts.chimeEnabled ? 'celebrate' : null,
          onEnd: () => setSpeechDone(true),
          onCancel: () => setSpeechDone(true),
        });
      } else {
        setSpeechDone(true);
      }
    }, 4600);

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      tickTimers.forEach(clearTimeout);
      clearTimeout(finishTimer);
      cancelSpeech();
    };
  }, [spinEvent]);

  // Countdown auto-close timer (waits for Siri speech to finish before closing)
  useEffect(() => {
    if (!done || closeLeft === null) return;
    if (closeLeft <= 0) {
      if (speechDone) {
        onCloseRef.current?.();
      }
      return;
    }
    const t = setTimeout(() => {
      setCloseLeft((curr) => (curr !== null ? Math.max(0, curr - 1) : null));
    }, 1000);
    return () => clearTimeout(t);
  }, [done, closeLeft, speechDone]);

  if (!spinEvent) return null;

  const items = spinEvent.items;
  const sliceDeg = 360 / items.length;

  return (
    <div className="song-popup-dimmer" role="dialog" aria-modal="true" aria-label="วงล้อสุ่มปาร์ตี้">
      {done && <FireworksCanvas active={true} intense={true} contained={true} />}
      <div
        className="song-popup-center-card"
        style={{ width: 'min(540px, 92vw)', zIndex: 5, gap: 12 }}
      >
        <button
          type="button"
          className="btn-icon"
          onClick={onClose}
          aria-label="ปิดวงล้อสุ่ม"
          style={{ position: 'absolute', top: 14, right: 14, width: 36, height: 36 }}
        >
          <X size={16} />
        </button>

        <div
          className="font-display"
          style={{ fontWeight: 700, fontSize: '1.35rem', color: 'var(--champagne-bright)' }}
        >
          {spinEvent.title}
        </div>

        {/* Wheel + Top Pointer */}
        <div style={{ position: 'relative', width: 300, height: 300, margin: '4px auto' }}>
          <div
            style={{
              position: 'absolute',
              top: -10,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 0,
              height: 0,
              borderLeft: '14px solid transparent',
              borderRight: '14px solid transparent',
              borderTop: '24px solid var(--champagne-bright)',
              filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.6))',
              zIndex: 10,
            }}
          />

          <svg
            viewBox="0 0 300 300"
            width={300}
            height={300}
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning ? 'transform 4.6s cubic-bezier(0.14, 0.85, 0.22, 1)' : 'none',
              filter: 'drop-shadow(0 16px 36px rgba(0,0,0,0.65))',
            }}
          >
            {items.map((label, idx) => {
              const startA = idx * sliceDeg;
              const endA = (idx + 1) * sliceDeg;
              const midA = startA + sliceDeg / 2;
              const textPos = polarToCartesian(150, 150, 96, midA);
              const shortLabel = label.length > 11 ? `${label.slice(0, 10)}…` : label;

              const textAngle = midA > 180 ? midA + 90 : midA - 90;

              return (
                <g key={`${label}-${idx}`}>
                  <path
                    d={describeSlice(150, 150, 144, startA, endA)}
                    fill={SLICE_COLORS[idx % SLICE_COLORS.length]}
                    stroke="#0B0F1D"
                    strokeWidth="2.5"
                  />
                  <text
                    x={textPos.x}
                    y={textPos.y}
                    fill="#0B0F1D"
                    fontSize={items.length > 8 ? '11' : '13'}
                    fontWeight="700"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${textAngle}, ${textPos.x}, ${textPos.y})`}
                  >
                    {shortLabel}
                  </text>
                </g>
              );
            })}
            <circle cx="150" cy="150" r="24" fill="#0B0F1D" stroke="#FDE6A6" strokeWidth="4" />
          </svg>
        </div>

        {done ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <div
              className="font-display"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 'clamp(1.6rem, 3.2vw, 2.2rem)',
                fontWeight: 800,
                color: 'var(--champagne-bright)',
              }}
            >
              <Sparkles size={24} />
              {spinEvent.winner}
            </div>
            <button type="button" className="btn-primary" onClick={onClose}>
              {closeLeft !== null && closeLeft > 0 ? `ปิดวงล้อ (${closeLeft})` : 'ปิดวงล้อ'}
            </button>
          </div>
        ) : (
          <div style={{ color: 'var(--text-mist)', fontSize: 'var(--text-sm)' }}>
            กำลังสุ่มผู้โชคดี...
          </div>
        )}
      </div>
    </div>
  );
}
