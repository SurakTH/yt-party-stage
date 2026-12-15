import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeScheduleState,
  isTimeInRange,
  parseTimeToSeconds,
} from '../server/scheduler.js';

function makeTime(hh, mm, ss = 0) {
  return new Date(2026, 11, 31, hh, mm, ss);
}

const sampleSlots = [
  {
    id: 'karaoke-1',
    title: 'คาราโอเกะ & MV',
    startTime: '20:00',
    endTime: '23:50',
    mode: 'karaoke',
    transitionMode: 'hard_cut',
    enabled: true,
  },
  {
    id: 'live-1',
    title: 'ไลฟ์สดเคาน์ดาวน์ดูพลุ',
    startTime: '23:50',
    endTime: '00:15',
    mode: 'youtube_live',
    transitionMode: 'hard_cut',
    youtubeVideoId: 'dQw4w9WgXcQ',
    enabled: true,
  },
  {
    id: 'screen-1',
    title: 'Happy New Year',
    startTime: '00:15',
    endTime: '00:30',
    mode: 'custom_screen',
    transitionMode: 'hard_cut',
    enabled: true,
  },
];

test('parseTimeToSeconds parses valid HH:MM and rejects invalid inputs', () => {
  assert.equal(parseTimeToSeconds('00:00'), 0);
  assert.equal(parseTimeToSeconds('23:50'), 23 * 3600 + 50 * 60);
  assert.equal(parseTimeToSeconds('24:00'), null);
  assert.equal(parseTimeToSeconds('abc'), null);
});

test('isTimeInRange handles normal and midnight-crossing slots', () => {
  const s = parseTimeToSeconds('23:50');
  const e = parseTimeToSeconds('00:15');
  assert.equal(isTimeInRange(parseTimeToSeconds('23:55'), s, e), true);
  assert.equal(isTimeInRange(parseTimeToSeconds('00:00'), s, e), true);
  assert.equal(isTimeInRange(parseTimeToSeconds('00:14'), s, e), true);
  assert.equal(isTimeInRange(parseTimeToSeconds('00:15'), s, e), false);
  assert.equal(isTimeInRange(parseTimeToSeconds('23:49'), s, e), false);
});

test('computeScheduleState transitions accurately across midnight and emits warnings', () => {
  // 23:44:59 -> > 5 min left, warning null
  let res = computeScheduleState(makeTime(23, 44, 59), sampleSlots, { enabled: true });
  assert.equal(res.activeSlot.id, 'karaoke-1');
  assert.equal(res.remainingSeconds, 301);
  assert.equal(res.warningLevel, null);

  // 23:45:00 -> 300s left -> 5min warning
  res = computeScheduleState(makeTime(23, 45, 0), sampleSlots, { enabled: true });
  assert.equal(res.remainingSeconds, 300);
  assert.equal(res.warningLevel, '5min');

  // 23:49:00 -> 60s left -> 1min warning
  res = computeScheduleState(makeTime(23, 49, 0), sampleSlots, { enabled: true });
  assert.equal(res.remainingSeconds, 60);
  assert.equal(res.warningLevel, '1min');

  // 23:49:50 -> 10s left -> 10sec warning
  res = computeScheduleState(makeTime(23, 49, 50), sampleSlots, { enabled: true });
  assert.equal(res.remainingSeconds, 10);
  assert.equal(res.warningLevel, '10sec');

  // 23:50:00 -> switches to live-1
  res = computeScheduleState(makeTime(23, 50, 0), sampleSlots, { enabled: true });
  assert.equal(res.effectiveMode, 'youtube_live');
  assert.equal(res.activeSlot.id, 'live-1');

  // 00:05:00 -> still in midnight-crossing live-1
  res = computeScheduleState(makeTime(0, 5, 0), sampleSlots, { enabled: true });
  assert.equal(res.effectiveMode, 'youtube_live');
  assert.equal(res.remainingSeconds, 10 * 60);

  // 00:15:00 -> switches to custom_screen
  res = computeScheduleState(makeTime(0, 15, 0), sampleSlots, { enabled: true });
  assert.equal(res.effectiveMode, 'custom_screen');
  assert.equal(res.activeSlot.id, 'screen-1');
});

test('emergency +5 min extension keeps slot active past original end time', () => {
  const res = computeScheduleState(makeTime(23, 52, 0), sampleSlots, {
    enabled: true,
    extendedSlotId: 'karaoke-1',
    extendMinutes: 5,
  });
  assert.equal(res.activeSlot.id, 'karaoke-1');
  assert.equal(res.effectiveMode, 'karaoke');
  assert.equal(res.remainingSeconds, 180);
  assert.equal(res.extendedMinutes, 5);
});

test('fallback to karaoke outside all scheduled slots and supports manual override', () => {
  const outside = computeScheduleState(makeTime(15, 0, 0), sampleSlots, { enabled: true });
  assert.equal(outside.effectiveMode, 'karaoke');
  assert.equal(outside.activeSlot, null);
  assert.equal(outside.nextSlot.id, 'karaoke-1');

  const manual = computeScheduleState(makeTime(15, 0, 0), sampleSlots, {
    enabled: true,
    overrideMode: 'manual_slot',
    manualSlotId: 'screen-1',
  });
  assert.equal(manual.effectiveMode, 'custom_screen');
  assert.equal(manual.isOverridden, true);
});

test('isTimeInRange rejects zero-length slots and nextTransitionTitle distinguishes adjacent vs gap', () => {
  assert.equal(isTimeInRange(parseTimeToSeconds('12:00'), parseTimeToSeconds('10:00'), parseTimeToSeconds('10:00')), false);

  const slotsWithZeroAndGap = [
    ...sampleSlots,
    {
      id: 'zero-slot',
      title: 'Zero Length',
      startTime: '10:00',
      endTime: '10:00',
      mode: 'karaoke',
      enabled: true,
    },
  ];

  // At 10:30, zero-length slot must NOT be active
  const at1030 = computeScheduleState(makeTime(10, 30, 0), slotsWithZeroAndGap, { enabled: true });
  assert.equal(at1030.activeSlot, null);
  assert.equal(at1030.nextTransitionTitle, 'คาราโอเกะ & MV');

  // At 23:45 (karaoke-1 ends at 23:50 -> adjacent live-1 starts at 23:50)
  const adjacent = computeScheduleState(makeTime(23, 45, 0), slotsWithZeroAndGap, { enabled: true });
  assert.equal(adjacent.nextTransitionTitle, 'ไลฟ์สดเคาน์ดาวน์ดูพลุ');

  // At 00:25 (screen-1 ends at 00:30 -> gap until 20:00)
  const intoGap = computeScheduleState(makeTime(0, 25, 0), slotsWithZeroAndGap, { enabled: true });
  assert.equal(intoGap.activeSlot.id, 'screen-1');
  assert.equal(intoGap.nextSlot.id, 'karaoke-1');
  assert.equal(intoGap.nextTransitionTitle, 'โหมดเล่นเพลงอิสระ');
});
