const DAY_SECONDS = 86400;
const PARTY_DAY_START_SEC = 6 * 3600; // 06:00 starts a new party night

/**
 * Maps a time ("HH:MM" or seconds since midnight) onto a continuous 24h party-night axis
 * starting at 06:00 (0..86399), so 23:59 -> 00:00 -> 01:00 increases monotonically.
 */
export function getPartyOrderSeconds(hhmmOrSec) {
  let sec = null;
  if (typeof hhmmOrSec === 'string') {
    sec = parseTimeToSeconds(hhmmOrSec);
  } else if (typeof hhmmOrSec === 'number' && Number.isFinite(hhmmOrSec)) {
    sec = ((Math.floor(hhmmOrSec) % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  }
  if (sec === null) return null;
  return sec >= PARTY_DAY_START_SEC
    ? sec - PARTY_DAY_START_SEC
    : sec + (DAY_SECONDS - PARTY_DAY_START_SEC);
}

/**
 * Returns a new array of slots sorted chronologically by overnight party time (06:00..05:59).
 */
export function sortSlotsByPartyTime(slots) {
  if (!Array.isArray(slots)) return [];
  return [...slots].sort((a, b) => {
    const aStart = getPartyOrderSeconds(a?.startTime);
    const bStart = getPartyOrderSeconds(b?.startTime);
    if (aStart === null && bStart === null) return 0;
    if (aStart === null) return 1;
    if (bStart === null) return -1;
    if (aStart !== bStart) return aStart - bStart;
    const rawAEnd = getPartyOrderSeconds(a?.endTime);
    const rawBEnd = getPartyOrderSeconds(b?.endTime);
    const aEnd =
      rawAEnd !== null ? (rawAEnd <= aStart ? rawAEnd + DAY_SECONDS : rawAEnd) : aStart;
    const bEnd =
      rawBEnd !== null ? (rawBEnd <= bStart ? rawBEnd + DAY_SECONDS : rawBEnd) : bStart;
    return aEnd - bEnd;
  });
}

/**
 * Parses "HH:MM" (00:00–23:59) into seconds since midnight, or null if invalid.
 */
export function parseTimeToSeconds(hhmm) {
  if (typeof hhmm !== 'string') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 3600 + minutes * 60;
}

/**
 * Formats seconds into HH:MM:SS or MM:SS.
 */
export function formatSecondsHMS(totalSec) {
  const clamped = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

/**
 * Checks whether nowSec falls inside [startSec, endSec), supporting midnight crossing.
 */
export function isTimeInRange(nowSec, startSec, endSec) {
  if (startSec === endSec) return false;
  if (startSec < endSec) {
    return nowSec >= startSec && nowSec < endSec;
  }
  return nowSec >= startSec || nowSec < endSec;
}

/**
 * Computes exact remaining seconds from nowSec until endSec within a slot.
 * Supports extended duration via extraSeconds cleanly across midnight boundaries.
 */
export function getRemainingSeconds(nowSec, startSec, endSec, extraSeconds = 0) {
  const baseDuration =
    startSec < endSec ? endSec - startSec : DAY_SECONDS - startSec + endSec;
  const totalDuration = Math.min(DAY_SECONDS - 1, baseDuration + Math.max(0, extraSeconds));
  const elapsed =
    nowSec >= startSec ? nowSec - startSec : DAY_SECONDS - startSec + nowSec;
  return Math.max(0, totalDuration - elapsed);
}

/**
 * Computes seconds from nowSec until an upcoming targetSec (0..86399).
 */
export function getSecondsUntil(nowSec, targetSec) {
  if (targetSec > nowSec) return targetSec - nowSec;
  if (targetSec < nowSec) return DAY_SECONDS - nowSec + targetSec;
  return 0;
}

function isSlotActiveWithExtension(nowSec, startSec, endSec, extraSeconds = 0) {
  if (extraSeconds <= 0) {
    return isTimeInRange(nowSec, startSec, endSec);
  }
  const baseDuration =
    startSec < endSec ? endSec - startSec : DAY_SECONDS - startSec + endSec;
  const totalDuration = Math.min(DAY_SECONDS - 1, baseDuration + extraSeconds);
  const elapsed =
    nowSec >= startSec ? nowSec - startSec : DAY_SECONDS - startSec + nowSec;
  return elapsed >= 0 && elapsed < totalDuration;
}

function computeWarningLevel(secondsLeft) {
  if (secondsLeft === null || secondsLeft === undefined) return null;
  if (secondsLeft <= 10) return '10sec';
  if (secondsLeft <= 60) return '1min';
  if (secondsLeft <= 300) return '5min';
  return null;
}

/**
 * Pure scheduler evaluation given current Date, configured slots, and runtime overrides.
 */
export function computeScheduleState(nowDate, slots = [], runtime = {}) {
  const nowSec =
    nowDate.getHours() * 3600 + nowDate.getMinutes() * 60 + nowDate.getSeconds();
  const pad = (n) => String(n).padStart(2, '0');
  const nowClock = `${pad(nowDate.getHours())}:${pad(nowDate.getMinutes())}:${pad(
    nowDate.getSeconds()
  )}`;

  const parsedSlots = (Array.isArray(slots) ? slots : [])
    .filter((s) => s && s.enabled !== false)
    .map((s) => ({
      ...s,
      startSec: parseTimeToSeconds(s.startTime),
      endSec: parseTimeToSeconds(s.endTime),
    }))
    .filter((s) => s.startSec !== null && s.endSec !== null && s.startSec !== s.endSec);

  // Host manual slot override / preview (works even when auto-schedule is disabled)
  if (runtime.overrideMode === 'manual_slot' && runtime.manualSlotId) {
    const manualSlot =
      parsedSlots.find((s) => s.id === runtime.manualSlotId) ||
      (Array.isArray(slots) ? slots.find((s) => s.id === runtime.manualSlotId) : null);
    if (manualSlot) {
      return {
        nowIso: nowDate.toISOString(),
        nowClock,
        enabled: Boolean(runtime.enabled),
        effectiveMode: manualSlot.mode || 'karaoke',
        activeSlot: manualSlot,
        nextSlot: null,
        nextTransitionTitle: null,
        remainingSeconds: null,
        secondsUntilNext: null,
        warningLevel: null,
        isOverridden: true,
        overrideMode: 'manual_slot',
        waitingForSongEnd: false,
        pendingSlotId: null,
        extendedMinutes: 0,
      };
    }
  }

  if (runtime.enabled === false) {
    return {
      nowIso: nowDate.toISOString(),
      nowClock,
      enabled: false,
      effectiveMode: 'karaoke',
      activeSlot: null,
      nextSlot: null,
      nextTransitionTitle: null,
      remainingSeconds: null,
      secondsUntilNext: null,
      warningLevel: null,
      isOverridden: false,
      overrideMode: null,
      waitingForSongEnd: Boolean(runtime.waitingForSongEnd),
      pendingSlotId: runtime.pendingSlotId || null,
      extendedMinutes: 0,
    };
  }

  // Host hold mode (pauses automatic transitions while keeping current mode)
  if (runtime.overrideMode === 'hold') {
    const heldSlot = runtime.holdSlotId
      ? parsedSlots.find((s) => s.id === runtime.holdSlotId) || null
      : null;
    return {
      nowIso: nowDate.toISOString(),
      nowClock,
      enabled: true,
      effectiveMode: heldSlot?.mode || 'karaoke',
      activeSlot: heldSlot,
      nextSlot: null,
      nextTransitionTitle: null,
      remainingSeconds: null,
      secondsUntilNext: null,
      warningLevel: null,
      isOverridden: true,
      overrideMode: 'hold',
      waitingForSongEnd: false,
      pendingSlotId: null,
      extendedMinutes: 0,
    };
  }

  // Find active slot, honoring any active +N minute extension
  let activeSlot = null;
  let extraSeconds = 0;

  if (runtime.extendedSlotId && Number(runtime.extendMinutes) > 0) {
    const extCandidate = parsedSlots.find((s) => s.id === runtime.extendedSlotId);
    if (
      extCandidate &&
      isSlotActiveWithExtension(
        nowSec,
        extCandidate.startSec,
        extCandidate.endSec,
        Number(runtime.extendMinutes) * 60
      )
    ) {
      activeSlot = extCandidate;
      extraSeconds = Number(runtime.extendMinutes) * 60;
    }
  }

  if (!activeSlot) {
    activeSlot =
      parsedSlots.find((s) => isTimeInRange(nowSec, s.startSec, s.endSec)) || null;
  }

  const remainingSeconds = activeSlot
    ? getRemainingSeconds(nowSec, activeSlot.startSec, activeSlot.endSec, extraSeconds)
    : null;

  // Find next slot & exact transition target (handles +5 min extensions crossing into next slot)
  let nextSlot = null;
  let secondsUntilNext = null;
  let nextTransitionTitle = null;

  if (activeSlot) {
    const effectiveEndSec = (activeSlot.endSec + extraSeconds) % DAY_SECONDS;
    const slotAtEffectiveEnd =
      parsedSlots.find(
        (s) => s.id !== activeSlot.id && isTimeInRange(effectiveEndSec, s.startSec, s.endSec)
      ) || null;

    if (slotAtEffectiveEnd) {
      nextSlot = slotAtEffectiveEnd;
      secondsUntilNext = remainingSeconds;
      nextTransitionTitle = slotAtEffectiveEnd.title;
    } else {
      for (const s of parsedSlots) {
        if (s.id === activeSlot.id) continue;
        const dist = getSecondsUntil(nowSec, s.startSec);
        if (secondsUntilNext === null || dist < secondsUntilNext) {
          secondsUntilNext = dist;
          nextSlot = s;
        }
      }
      nextTransitionTitle = 'โหมดเล่นเพลงอิสระ';
    }
  } else {
    for (const s of parsedSlots) {
      const dist = getSecondsUntil(nowSec, s.startSec);
      if (secondsUntilNext === null || dist < secondsUntilNext) {
        secondsUntilNext = dist;
        nextSlot = s;
      }
    }
    nextTransitionTitle = nextSlot ? nextSlot.title : null;
  }

  let warningLevel = null;
  if (activeSlot && remainingSeconds !== null) {
    warningLevel = computeWarningLevel(remainingSeconds);
  } else if (!activeSlot && nextSlot && secondsUntilNext !== null) {
    warningLevel = computeWarningLevel(secondsUntilNext);
  }

  return {
    nowIso: nowDate.toISOString(),
    nowClock,
    enabled: true,
    effectiveMode: activeSlot ? activeSlot.mode : 'karaoke',
    activeSlot,
    nextSlot,
    nextTransitionTitle,
    remainingSeconds,
    secondsUntilNext,
    warningLevel,
    isOverridden: false,
    overrideMode: null,
    waitingForSongEnd: Boolean(runtime.waitingForSongEnd),
    pendingSlotId: runtime.pendingSlotId || null,
    extendedMinutes: extraSeconds > 0 ? Number(runtime.extendMinutes) : 0,
  };
}
