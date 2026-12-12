import { describe, expect, it } from 'vitest';
import {
  addDaysLocal,
  dayHorizon,
  endOfLocalDay,
  formatDuration,
  formatRange,
  freeGaps,
  isValidLocalDate,
  isValidTimeZone,
  localDateOf,
  mergeIntervals,
  parseHHmm,
  startOfLocalDay,
  wallToEpoch,
} from '../../src/domain/time';

const MIN = 60000;
const T = (hhmm: string, tz = 'Asia/Kolkata', date = '2026-12-12') => {
  const r = wallToEpoch(date, hhmm, tz);
  if (r.epoch === null) throw new Error(`bad time ${hhmm}`);
  return r.epoch;
};

describe('wall clock conversion', () => {
  it('maps local wall time to epoch in the plan zone', () => {
    expect(T('10:30')).toBe(Date.UTC(2026, 11, 12, 5, 0));
    expect(localDateOf(T('23:59'), 'Asia/Kolkata')).toBe('2026-12-12');
  });

  it('flags the spring-forward gap in New York', () => {
    const r = wallToEpoch('2026-03-08', '02:30', 'America/New_York');
    expect(r.problem).toBe('nonexistent');
    expect(r.epoch).toBeNull();
  });

  it('flags the fall-back overlap and keeps both instants', () => {
    const r = wallToEpoch('2026-11-01', '01:30', 'America/New_York');
    expect(r.problem).toBe('ambiguous');
    expect(r.epoch).not.toBeNull();
    expect(r.alternativeEpoch).toBe(r.epoch! + 3600000);
  });

  it('rejects invalid times, dates and zones', () => {
    expect(parseHHmm('24:00')).toBeNull();
    expect(parseHHmm('9:5')).toBeNull();
    expect(parseHHmm('09:05')).toEqual([9, 5]);
    expect(isValidLocalDate('2026-02-30')).toBe(false);
    expect(isValidLocalDate('2026-02-28')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(wallToEpoch('2026-12-12', '25:00', 'Asia/Kolkata').problem).toBe('invalid');
  });

  it('builds day boundaries and horizons', () => {
    expect(startOfLocalDay('2026-12-12', 'Asia/Kolkata')).toBe(Date.UTC(2026, 11, 11, 18, 30));
    expect(endOfLocalDay('2026-12-12', 'Asia/Kolkata')).toBe(Date.UTC(2026, 11, 12, 18, 30));
    expect(endOfLocalDay('2026-12-12', 'Asia/Kolkata') - startOfLocalDay('2026-12-12', 'Asia/Kolkata')).toBe(24 * 3600000);
    const horizon = dayHorizon('2026-12-12', 'Asia/Kolkata', '08:00', '18:00');
    expect(horizon.start).toBe(T('08:00'));
    expect(horizon.end).toBe(T('18:00'));
  });

  it('adds local days across a DST change without shifting the wall time', () => {
    expect(addDaysLocal('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysLocal('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysLocal('2026-12-12', -1)).toBe('2026-12-11');
    expect(addDaysLocal('2026-03-07', 1)).toBe('2026-03-08');
  });
});

describe('interval math', () => {
  it('merges overlapping and touching intervals', () => {
    const a = { start: 0, end: 10 };
    const b = { start: 5, end: 20 };
    const c = { start: 20, end: 30 };
    const d = { start: 40, end: 45 };
    expect(mergeIntervals([b, a, c, d])).toEqual([
      { start: 0, end: 30 },
      { start: 40, end: 45 },
    ]);
  });

  it('computes gaps within bounds', () => {
    const gaps = freeGaps(0, 100, [
      { start: 10, end: 20 },
      { start: 20, end: 30 },
      { start: 60, end: 70 },
    ]);
    expect(gaps).toEqual([
      { start: 0, end: 10 },
      { start: 30, end: 60 },
      { start: 70, end: 100 },
    ]);
    expect(freeGaps(10, 10, [])).toEqual([]);
    expect(freeGaps(0, 10, [{ start: -10, end: 5 }])).toEqual([{ start: 5, end: 10 }]);
  });
});

describe('formatting', () => {
  it('formats times in 12 and 24 hour modes', () => {
    expect(formatRange({ start: T('09:00'), end: T('10:30') }, 'Asia/Kolkata')).toBe('09:00–10:30');
    expect(formatRange({ start: T('13:00'), end: T('14:05') }, 'Asia/Kolkata', true)).toBe('01:00 PM–02:05 PM');
  });

  it('formats durations compactly', () => {
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(60)).toBe('1 hr');
    expect(formatDuration(90)).toBe('1 hr 30 min');
    expect(formatDuration(150)).toBe('2 hr 30 min');
    expect(formatDuration(-5)).toBe('0 min');
  });

  it('is stable across offsets', () => {
    expect(formatRange({ start: T('23:00'), end: T('23:30') }, 'Asia/Kolkata')).toBe('23:00–23:30');
    expect(T('12:00') - T('11:00')).toBe(60 * MIN);
  });
});
