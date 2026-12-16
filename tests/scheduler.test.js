import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeScheduleState,
  isTimeInRange,
  parseTimeToSeconds,
  sortSlotsByPartyTime,
} from '../server/scheduler.js';
import {
  findOverlappingSlots,
  getTargetCountdownSeconds,
  isSlotPassedInPartyDay,
} from '../client/src/utils/partyTime.js';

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

test('sortSlotsByPartyTime orders overnight schedules (06:00..05:59) and +5 min extension stays accurate', () => {
  const unsorted = [
    { id: 's-late', startTime: '00:15', endTime: '02:00' },
    { id: 's-early', startTime: '20:00', endTime: '22:00' },
    { id: 's-live', startTime: '23:50', endTime: '00:15' },
    { id: 's-main', startTime: '22:00', endTime: '23:50' },
  ];
  const sorted = sortSlotsByPartyTime(unsorted);
  assert.deepEqual(
    sorted.map((s) => s.id),
    ['s-early', 's-main', 's-live', 's-late']
  );

  // +5 min extension on karaoke-1 (20:00-23:50) crossing into live-1 (23:50-00:15)
  const extAt2352 = computeScheduleState(makeTime(23, 52, 0), sampleSlots, {
    enabled: true,
    extendedSlotId: 'karaoke-1',
    extendMinutes: 5,
  });
  assert.equal(extAt2352.activeSlot.id, 'karaoke-1');
  assert.equal(extAt2352.nextSlot.id, 'live-1');
  assert.equal(extAt2352.nextTransitionTitle, 'ไลฟ์สดเคาน์ดาวน์ดูพลุ');
  assert.equal(extAt2352.warningLevel, '5min');

  const extAt235430 = computeScheduleState(makeTime(23, 54, 30), sampleSlots, {
    enabled: true,
    extendedSlotId: 'karaoke-1',
    extendMinutes: 5,
  });
  assert.equal(extAt235430.warningLevel, '1min');
  assert.equal(extAt235430.nextTransitionTitle, 'ไลฟ์สดเคาน์ดาวน์ดูพลุ');

  // At 23:55:00 extension expires -> switches cleanly to live-1
  const at2355 = computeScheduleState(makeTime(23, 55, 0), sampleSlots, {
    enabled: true,
    extendedSlotId: 'karaoke-1',
    extendMinutes: 5,
  });
  assert.equal(at2355.activeSlot.id, 'live-1');
});

test('midnight 23:59 -> 00:00 -> 00:01 transitions, isSlotPassedInPartyDay, and target countdown work without wrap bug', () => {
  const midnightSlots = [
    { id: 'm1', title: 'Warmup', startTime: '20:00', endTime: '22:00', mode: 'karaoke', enabled: true },
    { id: 'm2', title: 'Before Midnight', startTime: '22:00', endTime: '00:00', mode: 'karaoke', enabled: true },
    { id: 'm3', title: 'Midnight Show', startTime: '00:00', endTime: '00:15', mode: 'custom_screen', countdownTargetTime: '00:00', enabled: true },
  ];

  // Exact second-by-second across 23:59:58 -> 00:00:01
  assert.equal(computeScheduleState(makeTime(23, 59, 58), midnightSlots, { enabled: true }).activeSlot.id, 'm2');
  assert.equal(computeScheduleState(makeTime(23, 59, 59), midnightSlots, { enabled: true }).activeSlot.id, 'm2');
  assert.equal(computeScheduleState(makeTime(0, 0, 0), midnightSlots, { enabled: true }).activeSlot.id, 'm3');
  assert.equal(computeScheduleState(makeTime(0, 0, 1), midnightSlots, { enabled: true }).activeSlot.id, 'm3');

  // Passed-slot hiding in ActivitySelector
  assert.equal(isSlotPassedInPartyDay(midnightSlots[0], '22:01:00', 'm2'), true);
  assert.equal(isSlotPassedInPartyDay(midnightSlots[0], '00:00:01', 'm3'), true);
  // While extending 20:00-22:00 at 22:02, 22:00-00:00 has NOT passed
  assert.equal(isSlotPassedInPartyDay(midnightSlots[1], '22:02:00', 'm1'), false);

  // Target countdown to 00:00 inside 23:55-00:05 slot stays 0 at 00:00:01 (NOT 86399!)
  const countdownSlot = { startTime: '23:55', endTime: '00:05' };
  assert.equal(getTargetCountdownSeconds('23:59:58', '00:00', countdownSlot), 2);
  assert.equal(getTargetCountdownSeconds('23:59:59', '00:00', countdownSlot), 1);
  assert.equal(getTargetCountdownSeconds('00:00:00', '00:00', countdownSlot), 0);
  assert.equal(getTargetCountdownSeconds('00:00:01', '00:00', countdownSlot), 0);
});

test('manual_slot preview works even when schedule is disabled, and findOverlappingSlots detects overlaps accurately', () => {
  const preview = computeScheduleState(makeTime(15, 0, 0), sampleSlots, {
    enabled: false,
    overrideMode: 'manual_slot',
    manualSlotId: 'live-1',
  });
  assert.equal(preview.isOverridden, true);
  assert.equal(preview.overrideMode, 'manual_slot');
  assert.equal(preview.enabled, false);
  assert.equal(preview.effectiveMode, 'youtube_live');
  assert.equal(preview.activeSlot.id, 'live-1');

  // Adjacent slots (20:00-23:50, 23:50-00:15, 00:15-00:30) do NOT overlap
  assert.equal(findOverlappingSlots(sampleSlots[0], sampleSlots).length, 0);
  assert.equal(findOverlappingSlots(sampleSlots[1], sampleSlots).length, 0);

  // Overlapping across midnight (23:30-00:05 overlaps both karaoke-1 and live-1)
  const candidate = {
    id: 'overlap-1',
    title: 'Overlap',
    startTime: '23:30',
    endTime: '00:05',
    enabled: true,
  };
  const hits = findOverlappingSlots(candidate, sampleSlots);
  assert.deepEqual(
    hits.map((s) => s.id),
    ['karaoke-1', 'live-1']
  );
});
