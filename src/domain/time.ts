import { DateTime } from 'luxon';

export type EpochMs = number;

export interface Interval {
  start: EpochMs;
  end: EpochMs;
}

export type WallTimeProblem = 'invalid' | 'nonexistent' | 'ambiguous';

export interface WallTimeResult {
  epoch: EpochMs | null;
  problem?: WallTimeProblem;
  /** For ambiguous wall times: the alternative instant, if any. */
  alternativeEpoch?: EpochMs;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTimeZone(tz: string): boolean {
  try {
    return DateTime.local().setZone(tz).isValid;
  } catch {
    return false;
  }
}

export function detectTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isValidLocalDate(date: string): boolean {
  if (!ISO_DATE.test(date)) return false;
  return DateTime.fromISO(date, { zone: 'utc' }).isValid;
}

/** Parse HH:mm, returns [h, m] or null. */
export function parseHHmm(value: string): [number, number] | null {
  const m = HHMM.exec(value);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

function wallOf(epoch: EpochMs, tz: string): string {
  return DateTime.fromMillis(epoch, { zone: tz }).toFormat('yyyy-MM-dd HH:mm');
}

/**
 * Convert a wall-clock local date + time in an IANA zone to an epoch instant.
 * Detects nonexistent (DST spring-forward) and ambiguous (fall-back) wall times
 * rather than silently shifting them.
 */
export function wallToEpoch(localDate: string, hhmm: string, tz: string): WallTimeResult {
  if (!isValidLocalDate(localDate)) return { epoch: null, problem: 'invalid' };
  const hm = parseHHmm(hhmm);
  if (!hm) return { epoch: null, problem: 'invalid' };
  if (!isValidTimeZone(tz)) return { epoch: null, problem: 'invalid' };
  const [h, m] = hm;
  const [y, mo, d] = localDate.split('-').map(Number);
  const utcGuess = Date.UTC(y, mo - 1, d, h, m, 0, 0);
  const target = `${localDate} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const offsetBefore = DateTime.fromMillis(utcGuess - 86400000, { zone: tz }).offset;
  const offsetAfter = DateTime.fromMillis(utcGuess + 86400000, { zone: tz }).offset;
  const candidates = [utcGuess - offsetBefore * 60000, utcGuess - offsetAfter * 60000]
    .filter((t, i, arr) => arr.indexOf(t) === i)
    .filter((t) => wallOf(t, tz) === target)
    .sort((a, b) => a - b);
  if (candidates.length === 0) return { epoch: null, problem: 'nonexistent' };
  if (candidates.length > 1) {
    return { epoch: candidates[0], alternativeEpoch: candidates[1], problem: 'ambiguous' };
  }
  return { epoch: candidates[0] };
}

export function localDateOf(epoch: EpochMs, tz: string): string {
  return DateTime.fromMillis(epoch, { zone: tz }).toFormat('yyyy-MM-dd');
}

export function localTimeOf(epoch: EpochMs, tz: string): string {
  return DateTime.fromMillis(epoch, { zone: tz }).toFormat('HH:mm');
}

export function startOfLocalDay(localDate: string, tz: string): EpochMs {
  const dt = DateTime.fromISO(localDate, { zone: tz }).startOf('day');
  if (!dt.isValid) throw new Error(`Invalid local date ${localDate} in ${tz}`);
  return dt.toMillis();
}

/** Exclusive end: start of the next local day. */
export function endOfLocalDay(localDate: string, tz: string): EpochMs {
  return DateTime.fromISO(localDate, { zone: tz }).plus({ days: 1 }).startOf('day').toMillis();
}

export function addDaysLocal(localDate: string, days: number): string {
  return DateTime.fromISO(localDate, { zone: 'utc' }).plus({ days }).toFormat('yyyy-MM-dd');
}

/** Default day horizon from HH:mm preferences, clamped to the same local day. */
export function dayHorizon(localDate: string, tz: string, startHHmm: string, endHHmm: string): Interval {
  const dayStart = startOfLocalDay(localDate, tz);
  const dayEnd = endOfLocalDay(localDate, tz);
  const s = wallToEpoch(localDate, startHHmm, tz);
  const e = wallToEpoch(localDate, endHHmm, tz);
  const start = s.epoch !== null ? s.epoch : dayStart;
  let end = e.epoch !== null ? e.epoch : dayEnd;
  if (end <= start) end = dayEnd;
  return { start: Math.max(start, dayStart), end: Math.min(end, dayEnd) };
}

export function formatTime(epoch: EpochMs, tz: string, hour12 = false): string {
  return DateTime.fromMillis(epoch, { zone: tz }).toLocaleString({
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: hour12 ? 'h12' : 'h23',
  });
}

export function formatRange(interval: Interval, tz: string, hour12 = false): string {
  return `${formatTime(interval.start, tz, hour12)}–${formatTime(interval.end, tz, hour12)}`;
}

export function formatLongDate(localDate: string, tz: string): string {
  return DateTime.fromISO(localDate, { zone: tz }).toLocaleString({
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export function formatShortDate(localDate: string, tz: string): string {
  return DateTime.fromISO(localDate, { zone: tz }).toLocaleString({ day: 'numeric', month: 'short' });
}

export function formatCompactDate(localDate: string, tz: string): string {
  return DateTime.fromISO(localDate, { zone: tz }).toLocaleString({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  if (r === 0) return `${h} hr`;
  return `${h} hr ${r} min`;
}

export function minutesBetween(a: EpochMs, b: EpochMs): number {
  return Math.round((b - a) / 60000);
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

export function intersectsAny(interval: Interval, others: Interval[]): boolean {
  return others.some((o) => overlaps(interval, o));
}

/** Merge overlapping/touching intervals and sort. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].filter((i) => i.end > i.start).sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Interval[] = [];
  for (const cur of sorted) {
    const last = out[out.length - 1];
    if (last && cur.start <= last.end) {
      last.end = Math.max(last.end, cur.end);
    } else {
      out.push({ ...cur });
    }
  }
  return out;
}

/** Free gaps within [from,to) after removing busy intervals. */
export function freeGaps(from: EpochMs, to: EpochMs, busy: Interval[]): Interval[] {
  const merged = mergeIntervals(busy.map((b) => ({ start: Math.max(b.start, from), end: Math.min(b.end, to) })).filter((b) => b.end > b.start));
  const gaps: Interval[] = [];
  let cursor = from;
  for (const b of merged) {
    if (b.start > cursor) gaps.push({ start: cursor, end: b.start });
    cursor = Math.max(cursor, b.end);
  }
  if (cursor < to) gaps.push({ start: cursor, end: to });
  return gaps;
}

export function clampInterval(i: Interval, horizon: Interval): Interval | null {
  const start = Math.max(i.start, horizon.start);
  const end = Math.min(i.end, horizon.end);
  return end > start ? { start, end } : null;
}
