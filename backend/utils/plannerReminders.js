const { normalizeDateInput } = require('./plannerMetrics');

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DEFAULT_REMINDER_TIME = '09:00';

/**
 * Check whether an IANA timezone string is supported by Intl.DateTimeFormat.
 */
const isValidTimeZone = (tz) => {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
};

const getZonedWallClockMs = (utcMs, timeZone) => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(new Date(utcMs));
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  return Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second || 0);
};

/**
 * Convert a local YYYY-MM-DD + HH:mm in an IANA timezone to an exact UTC Date.
 */
const zonedDateTimeToUtc = (dateInput, timeStr, timeZone = 'UTC') => {
  const norm = normalizeDateInput(dateInput);
  if (!norm) return null;

  const trimmedTime = typeof timeStr === 'string' ? timeStr.trim() : '';
  if (!TIME_PATTERN.test(trimmedTime)) return null;

  const tz = typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : 'UTC';
  if (!isValidTimeZone(tz)) return null;

  const [year, month, day] = norm.dateKey.split('-').map(Number);
  const [hour, minute] = trimmedTime.split(':').map(Number);
  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, 0);

  // Two-pass fixed-point offset resolution handles arbitrary IANA offsets and DST boundaries
  const offset1 = getZonedWallClockMs(targetWallMs, tz) - targetWallMs;
  const candidate1 = targetWallMs - offset1;
  const offset2 = getZonedWallClockMs(candidate1, tz) - candidate1;
  return new Date(targetWallMs - offset2);
};

/**
 * Compute normalized reminder state for a task, monthly goal, or weekly milestone.
 * Preserves existing reminderSentAt when reminderKey is unchanged to prevent duplicate notifications.
 */
const buildReminderFields = ({
  enabled,
  dateInput,
  time,
  timeZone,
  fallbackDateInput = null,
  fallbackTime = DEFAULT_REMINDER_TIME,
  fallbackTimeZone = 'UTC',
  existing = null,
  includeReminderDate = false,
}) => {
  const resolvedTz =
    timeZone !== undefined && timeZone !== null && String(timeZone).trim() !== ''
      ? String(timeZone).trim()
      : existing?.reminderTimezone || fallbackTimeZone || 'UTC';

  if (!isValidTimeZone(resolvedTz)) {
    return { error: `Invalid reminder timezone "${resolvedTz}".` };
  }

  if (!enabled) {
    const disabled = {
      reminderEnabled: false,
      reminderTime: '',
      reminderTimezone: resolvedTz,
      reminderAt: null,
      reminderProcessingAt: null,
      reminderSentAt: null,
      reminderKey: '',
    };
    if (includeReminderDate) disabled.reminderDate = '';
    return disabled;
  }

  const normDate = normalizeDateInput(dateInput) || normalizeDateInput(fallbackDateInput);
  if (!normDate) {
    return { error: 'A valid reminder date (YYYY-MM-DD) is required when reminders are enabled.' };
  }

  const rawTime =
    time !== undefined && time !== null && String(time).trim() !== ''
      ? String(time).trim()
      : existing?.reminderTime || fallbackTime || DEFAULT_REMINDER_TIME;

  if (!TIME_PATTERN.test(rawTime)) {
    return { error: 'Reminder time must use HH:mm format (e.g. 09:00).' };
  }

  const reminderAt = zonedDateTimeToUtc(normDate.dateKey, rawTime, resolvedTz);
  if (!reminderAt || Number.isNaN(reminderAt.getTime())) {
    return { error: 'Could not compute a valid UTC reminder timestamp.' };
  }

  const reminderKey = `${normDate.dateKey}|${rawTime}|${resolvedTz}`;
  const isSameSchedule = existing && existing.reminderEnabled && existing.reminderKey === reminderKey;

  const result = {
    reminderEnabled: true,
    reminderTime: rawTime,
    reminderTimezone: resolvedTz,
    reminderAt,
    reminderProcessingAt: isSameSchedule ? existing.reminderProcessingAt || null : null,
    reminderSentAt: isSameSchedule ? existing.reminderSentAt || null : null,
    reminderKey,
  };

  if (includeReminderDate) {
    result.reminderDate = normDate.dateKey;
  }

  return result;
};

module.exports = {
  TIME_PATTERN,
  DEFAULT_REMINDER_TIME,
  isValidTimeZone,
  zonedDateTimeToUtc,
  buildReminderFields,
};
