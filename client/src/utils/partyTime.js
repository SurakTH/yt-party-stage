const DAY_SECONDS = 86400;
const PARTY_DAY_START_SEC = 6 * 3600; // 06:00 starts a new party night

export function parseHHMMToSeconds(hhmm) {
  if (typeof hhmm !== 'string') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60;
}

export function parseClockToSeconds(nowClock) {
  if (typeof nowClock === 'string') {
    const parts = nowClock.trim().split(':').map(Number);
    if (parts.length >= 2 && parts.every((n) => Number.isFinite(n))) {
      const [h, m, s = 0] = parts;
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59 && s >= 0 && s <= 59) {
        return h * 3600 + m * 60 + s;
      }
    }
  }
  const now = new Date();
  return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
}

export function isTimeInClockRange(nowSec, startSec, endSec) {
  if (startSec === endSec) return false;
  if (startSec < endSec) {
    return nowSec >= startSec && nowSec < endSec;
  }
  return nowSec >= startSec || nowSec < endSec;
}

export function getPartyOrderSeconds(hhmmOrSec) {
  let sec = null;
  if (typeof hhmmOrSec === 'string') {
    sec = parseHHMMToSeconds(hhmmOrSec);
  } else if (typeof hhmmOrSec === 'number' && Number.isFinite(hhmmOrSec)) {
    sec = ((Math.floor(hhmmOrSec) % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  }
  if (sec === null) return null;
  return sec >= PARTY_DAY_START_SEC
    ? sec - PARTY_DAY_START_SEC
    : sec + (DAY_SECONDS - PARTY_DAY_START_SEC);
}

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
 * Returns true if the slot's endTime has already passed in the current party night (06:00..05:59).
 * Never marks the active slot or a currently running clock slot as passed.
 */
export function isSlotPassedInPartyDay(slot, nowClock, activeSlotId = null) {
  if (!slot || slot.id === activeSlotId) return false;
  const startSec = parseHHMMToSeconds(slot.startTime);
  const endSec = parseHHMMToSeconds(slot.endTime);
  if (startSec === null || endSec === null || startSec === endSec) return false;

  const nowSec = parseClockToSeconds(nowClock);
  if (isTimeInClockRange(nowSec, startSec, endSec)) return false;

  const nowParty = getPartyOrderSeconds(nowSec);
  const startParty = getPartyOrderSeconds(startSec);
  const rawEndParty = getPartyOrderSeconds(endSec);
  const endParty = rawEndParty <= startParty ? rawEndParty + DAY_SECONDS : rawEndParty;

  return endParty <= nowParty;
}

/**
 * Computes countdown seconds to targetHHMM, keeping 00:00:00 instead of wrapping to 23:59:59
 * after midnight has passed within an active slot (e.g., 23:55-00:05 targeting 00:00).
 */
export function getTargetCountdownSeconds(nowClock, targetHHMM, activeSlot = null) {
  const targetSec = parseHHMMToSeconds(targetHHMM);
  if (targetSec === null) return null;
  const nowSec = parseClockToSeconds(nowClock);

  if (activeSlot?.startTime && activeSlot?.endTime) {
    const slotStartParty = getPartyOrderSeconds(activeSlot.startTime);
    const rawSlotEndParty = getPartyOrderSeconds(activeSlot.endTime);
    const nowParty = getPartyOrderSeconds(nowSec);
    const rawTargetParty = getPartyOrderSeconds(targetSec);

    if (
      slotStartParty !== null &&
      rawSlotEndParty !== null &&
      nowParty !== null &&
      rawTargetParty !== null
    ) {
      const slotEndParty =
        rawSlotEndParty <= slotStartParty ? rawSlotEndParty + DAY_SECONDS : rawSlotEndParty;
      const targetParty =
        rawTargetParty < slotStartParty ? rawTargetParty + DAY_SECONDS : rawTargetParty;

      if (targetParty >= slotStartParty && targetParty <= slotEndParty) {
        const nowInParty =
          nowParty < slotStartParty && slotEndParty >= DAY_SECONDS
            ? nowParty + DAY_SECONDS
            : nowParty;
        return Math.max(0, targetParty - nowInParty);
      }
    }
  }

  return targetSec >= nowSec ? targetSec - nowSec : DAY_SECONDS - nowSec + targetSec;
}

function toPartyIntervals(slot) {
  if (!slot || slot.enabled === false) return [];
  const startParty = getPartyOrderSeconds(slot.startTime);
  const rawEndParty = getPartyOrderSeconds(slot.endTime);
  if (startParty === null || rawEndParty === null || startParty === rawEndParty) {
    return [];
  }
  const endParty = rawEndParty <= startParty ? rawEndParty + DAY_SECONDS : rawEndParty;
  return [
    [startParty, endParty],
    [startParty + DAY_SECONDS, endParty + DAY_SECONDS],
    [startParty - DAY_SECONDS, endParty - DAY_SECONDS],
  ];
}

/**
 * Returns enabled slots from allSlots whose time range overlaps with targetSlot.
 * Adjacent slots (e.g., 20:00-22:00 and 22:00-23:50) do NOT overlap.
 */
export function findOverlappingSlots(targetSlot, allSlots = []) {
  const targetIntervals = toPartyIntervals(targetSlot);
  if (targetIntervals.length === 0 || !Array.isArray(allSlots)) return [];
  const targetBase = targetIntervals[0];

  const overlapping = [];
  for (const other of allSlots) {
    if (!other || other.id === targetSlot.id || other.enabled === false) continue;
    const otherIntervals = toPartyIntervals(other);
    const hits = otherIntervals.some(
      ([oStart, oEnd]) => targetBase[0] < oEnd && oStart < targetBase[1]
    );
    if (hits) overlapping.push(other);
  }
  return overlapping;
}
