import { describe, expect, it } from 'vitest';
import { add, at, complete, lectureOverrunPlan, makePlan, NOW } from '../fixtures/build';
import { exportPlanICS, importedToActivities, parseICS } from '../../src/integrations/calendar';

function utf8Length(line: string): number {
  return new TextEncoder().encode(line).length;
}

describe('ICS export', () => {
  it('produces a well-formed calendar with CRLF line endings', () => {
    const { plan } = lectureOverrunPlan();
    const ics = exportPlanICS(plan);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('X-WR-TIMEZONE:Asia/Kolkata');
    expect(ics.match(/BEGIN:VEVENT/g)!.length).toBe(plan.activities.filter((a) => a.status !== 'completed').length);
  });

  it('writes UTC instants that match the local schedule', () => {
    const plan = makePlan();
    add(plan, { title: 'Standup', durationMin: 30, scheduled: { start: at('09:15'), end: at('09:45') } });
    const ics = exportPlanICS(plan);
    // 09:15 IST == 03:45Z
    expect(ics).toContain('DTSTART:20261212T034500Z');
    expect(ics).toContain('DTEND:20261212T041500Z');
  });

  it('escapes separators and newlines and folds long lines safely', () => {
    const plan = makePlan();
    add(plan, {
      title: 'Read, review; and plan\\back',
      notes: 'Line one\nLine two',
      durationMin: 30,
      scheduled: { start: at('10:00'), end: at('10:30') },
    });
    add(plan, {
      title: 'Ünïcödé '.repeat(20).trim(),
      durationMin: 30,
      scheduled: { start: at('11:00'), end: at('11:30') },
    });
    const ics = exportPlanICS(plan);
    expect(ics).toContain('SUMMARY:Read\\, review\\; and plan\\\\back');
    expect(ics).toContain('DESCRIPTION:Line one\\nLine two');
    for (const line of ics.split('\r\n')) {
      expect(utf8Length(line)).toBeLessThanOrEqual(75);
    }
    // Unfolding must restore the full Unicode title.
    const unfolded = ics.replace(/\r\n[ \t]/g, '');
    expect(unfolded).toContain('Ünïcödé');
  });

  it('uses stable UIDs and revision sequence numbers', () => {
    const { plan } = lectureOverrunPlan();
    const a = exportPlanICS(plan);
    const b = exportPlanICS(structuredClone(plan));
    const uids = (s: string) => s.split('\r\n').filter((l) => l.startsWith('UID:'));
    expect(uids(a)).toEqual(uids(b));
    expect(a).toContain(`SEQUENCE:${plan.revision}`);
    plan.revision = 7;
    expect(exportPlanICS(plan)).toContain('SEQUENCE:7');
  });

  it('omits completed and cancelled activities by default and includes them on request', () => {
    const { plan } = lectureOverrunPlan();
    const walk = plan.activities.find((x) => x.title === 'Walk')!;
    walk.status = 'cancelled';
    const ics = exportPlanICS(plan);
    expect(ics).not.toContain('SUMMARY:Breakfast');
    expect(ics).not.toContain('SUMMARY:Walk');
    const all = exportPlanICS(plan, { includeCompleted: true, includeCancelled: true });
    expect(all).toContain('SUMMARY:Breakfast');
    expect(all).toContain('SUMMARY:Walk');
    expect(all).toContain('STATUS:CANCELLED');
  });

  it('exports actual times for completed work', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'Done', durationMin: 60, scheduled: { start: at('09:00'), end: at('10:00') } });
    complete(a, at('09:05'), at('09:50'));
    const ics = exportPlanICS(plan, { includeCompleted: true });
    expect(ics).toContain('DTSTART:20261212T033500Z');
    expect(ics).toContain('DTEND:20261212T042000Z');
  });
});

describe('ICS import', () => {
  const simple = (body: string) =>
    ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//test//EN', 'BEGIN:VEVENT', ...body.split('\n'), 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');

  it('round-trips an exported plan', () => {
    const { plan } = lectureOverrunPlan();
    const ics = exportPlanICS(plan);
    const result = parseICS(ics, NOW);
    expect(result.warnings).toEqual([]);
    const lunch = result.events.find((e) => e.summary === 'Lunch')!;
    expect(lunch.start).toBe(at('12:00'));
    expect(lunch.end).toBe(at('12:45'));
    expect(lunch.allDay).toBe(false);
  });

  it('imports events with TZID time zones', () => {
    const ics = simple('UID:1\nDTSTART;TZID=Asia/Kolkata:20261212T140000\nDTEND;TZID=Asia/Kolkata:20261212T150000\nSUMMARY:Dentist');
    const result = parseICS(ics, NOW);
    expect(result.events).toHaveLength(1);
    expect(result.events[0].start).toBe(at('14:00'));
    expect(result.events[0].summary).toBe('Dentist');
  });

  it('marks all-day events and excludes them from activities', () => {
    const ics = simple('UID:2\nDTSTART;VALUE=DATE:20261212\nDTEND;VALUE=DATE:20261213\nSUMMARY:Holiday');
    const result = parseICS(ics, NOW);
    expect(result.events[0].allDay).toBe(true);
    const plan = makePlan();
    let n = 0;
    expect(importedToActivities(result.events, plan, NOW, () => `x-${++n}`)).toHaveLength(0);
  });

  it('bounds recurring events and flags unsupported frequencies', () => {
    const daily = simple('UID:3\nDTSTART:20261212T090000Z\nDTEND:20261212T093000Z\nRRULE:FREQ=DAILY;COUNT=10\nSUMMARY:Daily');
    const result = parseICS(daily, NOW, { maxDays: 3 });
    expect(result.events.length).toBeGreaterThan(0);
    expect(result.events.length).toBeLessThanOrEqual(4);
    const hourly = simple('UID:4\nDTSTART:20261212T090000Z\nDTEND:20261212T093000Z\nRRULE:FREQ=HOURLY;COUNT=5\nSUMMARY:Hourly');
    const hourlyResult = parseICS(hourly, NOW);
    expect(hourlyResult.events).toHaveLength(0);
    expect(hourlyResult.warnings[0]).toContain('repeats too often');
  });

  it('rejects malformed or oversized input with a warning instead of throwing', () => {
    const bad = parseICS('this is not a calendar', NOW);
    expect(bad.events).toHaveLength(0);
    expect(bad.warnings[0]).toContain('not a valid calendar');
    const huge = parseICS('x'.repeat(200), NOW, { maxBytes: 100 });
    expect(huge.events).toHaveLength(0);
    expect(huge.warnings[0]).toContain('larger than');
    const empty = parseICS('', NOW);
    expect(empty.events).toHaveLength(0);
    expect(empty.warnings.length).toBeGreaterThan(0);
  });

  it('converts imported events to fixed activities', () => {
    const ics = simple('UID:5\nDTSTART;TZID=Asia/Kolkata:20261212T160000\nDTEND;TZID=Asia/Kolkata:20261212T170000\nSUMMARY:Call\nDESCRIPTION:Ask about the invoice');
    const result = parseICS(ics, NOW);
    const plan = makePlan();
    const activities = importedToActivities(result.events, plan, NOW, () => 'imported-1');
    expect(activities).toHaveLength(1);
    expect(activities[0]).toMatchObject({
      title: 'Call',
      flexibility: 'fixed',
      source: 'calendar',
      durationMin: 60,
      scheduled: { start: at('16:00'), end: at('17:00') },
      externalUid: '5',
    });
    expect(activities[0].notes).toContain('invoice');
  });
});
