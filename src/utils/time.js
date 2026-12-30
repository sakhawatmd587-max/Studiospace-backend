const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** "09:30" -> 570 (minutes since midnight). Returns NaN for bad input. */
function parseTimeToMinutes(value) {
  if (typeof value !== 'string') return NaN;
  const match = value.trim().match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
  if (!match) return NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Normalise "09:00:00" -> "09:00". Returns null for bad input. */
function normalizeTime(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
  if (!match) return null;
  return `${match[1]}:${match[2]}`;
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

/** Today's date as YYYY-MM-DD in UTC, for past-date comparison. */
function todayDateString() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Standard interval-overlap condition.
 * Two ranges overlap iff  newStart < existingEnd && newEnd > existingStart.
 * Touching boundaries (one ends exactly when the other starts) do NOT overlap.
 */
function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Duration in hours between two "HH:mm" times (may be fractional, e.g. 1.5).
 * Returns NaN when either time is invalid.
 */
function durationHours(startTime, endTime) {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (Number.isNaN(start) || Number.isNaN(end)) return NaN;
  return (end - start) / 60;
}

export {
  TIME_PATTERN,
  DATE_PATTERN,
  parseTimeToMinutes,
  normalizeTime,
  isValidDateString,
  todayDateString,
  rangesOverlap,
  durationHours,
};
