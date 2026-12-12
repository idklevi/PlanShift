import ICAL from 'ical.js';
import { DateTime } from 'luxon';
import { LIMITS, type Activity, type Plan } from '../domain/schemas';
import { isValidTimeZone, wallToEpoch } from '../domain/time';

function utcStamp(ms: number): string {
  return DateTime.fromMillis(ms, { zone: 'utc' }).toFormat("yyyyMMdd'T'HHmmss'Z'");
}

function escapeText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** RFC 5545 line folding at 75 octets, never splitting a UTF-8 character. */
function foldLine(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = '';
  let currentBytes = 0;
  const limit = 75;
  for (const ch of line) {
    const len = new TextEncoder().encode(ch).length;
    const effectiveLimit = out.length === 0 ? limit : limit - 1; // continuation lines start with a space
    if (currentBytes + len > effectiveLimit) {
      out.push(out.length === 0 ? current : ` ${current}`);
      current = ch;
      currentBytes = len;
    } else {
      current += ch;
      currentBytes += len;
    }
  }
  if (current) out.push(out.length === 0 ? current : ` ${current}`);
  return out.join('\r\n');
}

function vevent(plan: Plan, a: Activity): string[] {
  const interval = a.status === 'completed' && a.actualStart !== null && a.actualEnd !== null
    ? { start: a.actualStart, end: a.actualEnd }
    : a.scheduled;
  if (!interval) return [];
  const lines: string[] = [
    'BEGIN:VEVENT',
    `UID:${plan.id}-${a.id}@planshift.local`,
    `DTSTAMP:${utcStamp(plan.updatedAt)}`,
    `DTSTART:${utcStamp(interval.start)}`,
    `DTEND:${utcStamp(interval.end)}`,
    `SUMMARY:${escapeText(a.title)}`,
    `SEQUENCE:${plan.revision}`,
    `STATUS:${a.status === 'cancelled' || a.status === 'skipped' ? 'CANCELLED' : 'CONFIRMED'}`,
    'TRANSP:OPAQUE',
  ];
  if (a.notes) lines.push(`DESCRIPTION:${escapeText(a.notes)}`);
  if (a.category) lines.push(`CATEGORIES:${escapeText(a.category)}`);
  lines.push('END:VEVENT');
  return lines;
}

export interface ExportOptions {
  includeCompleted?: boolean;
  includeCancelled?: boolean;
}

/** Real downloadable ICS with stable UIDs and UTC timestamps. */
export function exportPlanICS(plan: Plan, options: ExportOptions = {}): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PlanShift//PlanShift PWA//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(`PlanShift ${plan.localDate}`)}`,
    'X-WR-TIMEZONE:' + plan.timeZone,
  ];
  for (const a of plan.activities) {
    if (a.status === 'cancelled' || a.status === 'skipped') {
      if (options.includeCancelled) lines.push(...vevent(plan, a));
      continue;
    }
    if (a.status === 'completed' && !options.includeCompleted) continue;
    lines.push(...vevent(plan, a));
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}


/** Convert an ical.js time to an instant, honoring IANA TZIDs that the file does not define. */
function icalTimeToEpoch(t: ICAL.Time, rawTzid: string | null, warnings: string[], label: string): number {
  const tzid = rawTzid;
  if (tzid && tzid !== 'UTC' && tzid !== 'Z' && !ICAL.TimezoneService.has(tzid) && isValidTimeZone(tzid)) {
    const wall = t.toString();
    const date = wall.slice(0, 10);
    const hhmm = wall.slice(11, 16);
    const r = wallToEpoch(date, hhmm, tzid);
    if (r.epoch !== null) {
      if (r.problem) warnings.push(`“${label}” falls in a time-zone change; please double-check its time.`);
      return r.epoch + (t.second ?? 0) * 1000;
    }
    warnings.push(`“${label}” starts at a time that does not exist in ${tzid} and was skipped.`);
    return Number.NaN;
  }
  return t.toJSDate().getTime();
}

export interface ImportedEvent {
  uid: string;
  recurrenceId: string | null;
  summary: string;
  start: number;
  end: number;
  allDay: boolean;
  description: string;
}

export interface ImportResult {
  events: ImportedEvent[];
  warnings: string[];
}

export interface ImportOptions {
  maxBytes?: number;
  maxEvents?: number;
  maxDays?: number;
}

/**
 * Bounded ICS import using ical.js. Unsupported constructs produce explicit
 * warnings instead of silently flattened times.
 */
export function parseICS(text: string, now: number, options: ImportOptions = {}): ImportResult {
  const warnings: string[] = [];
  const maxBytes = options.maxBytes ?? LIMITS.icsBytes;
  const maxEvents = options.maxEvents ?? 1000;
  const maxDays = options.maxDays ?? LIMITS.importDays;
  if (new TextEncoder().encode(text).length > maxBytes) {
    return { events: [], warnings: [`This file is larger than ${Math.round(maxBytes / 1024)} KB and was not imported.`] };
  }
  let comp: ICAL.Component;
  try {
    comp = new ICAL.Component(ICAL.parse(text));
  } catch {
    return { events: [], warnings: ['This file is not a valid calendar (.ics) file.'] };
  }
  if (comp.name !== 'vcalendar') {
    return { events: [], warnings: ['This file does not contain a calendar.'] };
  }
  // Register embedded timezones so TZID times resolve correctly.
  for (const vtz of comp.getAllSubcomponents('vtimezone')) {
    try {
      const tz = new ICAL.Timezone(vtz);
      ICAL.TimezoneService.register(tz, tz.tzid);
    } catch {
      warnings.push('A timezone definition in this file could not be read; some times may be approximate.');
    }
  }
  const events: ImportedEvent[] = [];
  const horizonEnd = now + maxDays * 86400000;
  let truncated = false;

  for (const ve of comp.getAllSubcomponents('vevent')) {
    const event = new ICAL.Event(ve);
    if (!event.startDate) {
      warnings.push('An event without a start time was skipped.');
      continue;
    }
    if (ve.getFirstProperty('exdate')) {
      warnings.push(`“${event.summary}” has cancelled repeat dates; only its first occurrence was imported.`);
    }
    const allDay = event.startDate.isDate;
    const rawTzid = (ve.getFirstProperty('dtstart')?.getParameter('tzid') as string | undefined) ?? null;
    const knownZone = !rawTzid || rawTzid === 'UTC' || rawTzid === 'Z' || ICAL.TimezoneService.has(rawTzid) || isValidTimeZone(rawTzid);
    if (rawTzid && !allDay && !knownZone) {
      warnings.push(`“${event.summary}” uses timezone ${rawTzid}, which is not in the file; its time may need checking.`);
    }
    const push = (start: number, end: number, recurrenceId: string | null) => {
      if (events.length >= maxEvents) {
        truncated = true;
        return false;
      }
      events.push({
        uid: event.uid || `${event.summary}-${start}`,
        recurrenceId,
        summary: event.summary || '(untitled event)',
        start,
        end,
        allDay,
        description: event.description || '',
      });
      return true;
    };
    if (event.isRecurring()) {
      if (/FREQ=(SECONDLY|MINUTELY|HOURLY)/.test(String(ve.getFirstPropertyValue('rrule')))) {
        warnings.push(`“${event.summary}” repeats too often to import; it was skipped.`);
        continue;
      }
      const iterator = event.iterator();
      let next: ICAL.Time | null;
      let guard = 0;
      while ((next = iterator.next()) && guard < maxEvents) {
        guard++;
        const start = icalTimeToEpoch(next, rawTzid, warnings, event.summary || '(untitled event)');
        if (!Number.isFinite(start)) break;
        if (start > horizonEnd) break;
        const duration = event.duration.toSeconds() * 1000;
        if (!push(start, start + (duration || 30 * 60000), next.toString())) break;
      }
    } else {
      const start = icalTimeToEpoch(event.startDate, rawTzid, warnings, event.summary || '(untitled event)');
      if (!Number.isFinite(start)) continue;
      const end = event.endDate ? icalTimeToEpoch(event.endDate, rawTzid, warnings, event.summary || '(untitled event)') : start + 3600000;
      if (start > horizonEnd) continue;
      push(start, end, null);
    }
  }
  if (truncated) warnings.push(`Only the first ${maxEvents} events were imported.`);
  return { events, warnings };
}

/** Convert imported events into fixed local activities for a plan. */
export function importedToActivities(
  events: ImportedEvent[],
  plan: Plan,
  now: number,
  idGen: () => string,
): Activity[] {
  return events
    .filter((e) => !e.allDay)
    .map((e) => ({
      id: idGen(),
      planId: plan.id,
      title: e.summary.slice(0, LIMITS.title),
      notes: e.description.slice(0, LIMITS.notes),
      category: 'other' as const,
      status: 'planned' as const,
      priority: 'important' as const,
      flexibility: 'fixed' as const,
      locked: false,
      preferredStart: e.start,
      scheduled: { start: e.start, end: e.end },
      durationMin: Math.max(1, Math.round((e.end - e.start) / 60000)),
      minDurationMin: 0,
      remainingMin: Math.max(1, Math.round((e.end - e.start) / 60000)),
      earliestStart: null,
      deadline: null,
      allowedWindows: [],
      canShorten: false,
      canSplit: false,
      minChunkMin: 15,
      dependencyIds: [],
      resourceIds: [],
      alternatives: [],
      locationId: null,
      bufferBeforeMin: 0,
      bufferAfterMin: 0,
      actualStart: null,
      actualEnd: null,
      blocks: [],
      source: 'calendar' as const,
      externalUid: e.uid.slice(0, 200),
      recurrenceId: e.recurrenceId?.slice(0, 200),
      createdAt: now,
      updatedAt: now,
    }));
}

export function downloadICS(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
