/**
 * IST (Asia/Kolkata, UTC+05:30) date/time utilities so shift late thresholds
 * and "today" windows behave identically whether running locally or on UTC servers (Vercel).
 */

export function getIstDateString(date: Date = new Date()): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function getIstDayBounds(date: Date = new Date()): {
  dateStr: string;
  start: Date;
  end: Date;
  attendanceDateUtcMidnight: Date;
} {
  const dateStr = getIstDateString(date);
  const start = new Date(`${dateStr}T00:00:00.000+05:30`);
  const end = new Date(`${dateStr}T23:59:59.999+05:30`);
  const attendanceDateUtcMidnight = new Date(`${dateStr}T00:00:00.000Z`);
  return { dateStr, start, end, attendanceDateUtcMidnight };
}

/**
 * Computes late status in minutes relative to the shift start time in IST,
 * handling overnight shifts that start before midnight (e.g. 22:00 / 23:00).
 */
export function getMinutesAfterShiftStartIst(
  now: Date,
  shiftStartHHMM: string
): number {
  const [rawH, rawM] = String(shiftStartHHMM || '08:00').split(':').map(Number);
  const shiftH = isNaN(rawH) ? 8 : rawH;
  const shiftM = isNaN(rawM) ? 0 : rawM;

  const dateStr = getIstDateString(now);
  const hh = String(shiftH).padStart(2, '0');
  const mm = String(shiftM).padStart(2, '0');
  const shiftStartToday = new Date(`${dateStr}T${hh}:${mm}:00.000+05:30`);

  let diffMinutes = (now.getTime() - shiftStartToday.getTime()) / 60000;
  // If >12 hours negative (e.g., guard checks in at 00:15 AM IST for a 23:00 night shift)
  if (diffMinutes < -720) {
    diffMinutes += 1440;
  }
  return diffMinutes;
}
