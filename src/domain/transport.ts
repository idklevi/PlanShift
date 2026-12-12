import { DateTime } from 'luxon';
import type { Activity, Plan, TransportDetails, TransportLeg, TransportMode } from './schemas';

const MINUTE = 60_000;

export interface SegmentCheck {
  valid: boolean;
  reason?: string;
  fromIndex?: number;
  toIndex?: number;
}

/**
 * A provider can return a train whose route includes both stations in the wrong
 * order, or a station that is skipped on the travel date. Never assume that a
 * search hit is a usable segment.
 */
export function validateSegment(legs: TransportLeg[], fromCode?: string, toCode?: string): SegmentCheck {
  if (legs.length < 1) return { valid: false, reason: 'No route was returned.' };
  const norm = (s?: string) => s?.trim().toUpperCase();
  const from = norm(fromCode);
  const to = norm(toCode);
  if (!from || !to) return { valid: false, reason: 'Enter both station codes.' };
  const fromIndex = legs.findIndex((l) => norm(l.from.code) === from || l.from.name.toUpperCase() === from);
  const toIndex = legs.findIndex((l) => norm(l.to.code) === to || l.to.name.toUpperCase() === to);
  if (fromIndex < 0) return { valid: false, reason: 'The service does not list the boarding station.' };
  if (toIndex < 0) return { valid: false, reason: 'The service does not list the destination station.' };
  if (fromIndex >= toIndex) return { valid: false, reason: 'The requested stations are in the wrong order for this service.' };
  return { valid: true, fromIndex, toIndex };
}

/** Local calendar date of an instant, in the plan's timezone. */
export function localDateAt(epoch: number, timeZone: string): string {
  return DateTime.fromMillis(epoch, { zone: timeZone }).toISODate() ?? '';
}

/** Difference in calendar days between service origin date and boarding date. */
export function serviceDayOffset(serviceStartDate: string, boardingDate: string, timeZone: string): number | null {
  const start = DateTime.fromISO(serviceStartDate, { zone: timeZone }).startOf('day');
  const board = DateTime.fromISO(boardingDate, { zone: timeZone }).startOf('day');
  if (!start.isValid || !board.isValid) return null;
  return Math.round(board.diff(start, 'days').days);
}

/**
 * Validates an overnight journey without confusing "boarding today" with
 * "service started today". A service may have started yesterday (or earlier)
 * and still be boarded today.
 */
export function serviceDateContext(
  serviceStartDate: string,
  scheduledDeparture: number,
  scheduledArrival: number | null,
  timeZone: string,
): { boardingDate: string; offsetDays: number | null; overnight: boolean; spanDays: number; valid: boolean } {
  const boardingDate = localDateAt(scheduledDeparture, timeZone);
  const offsetDays = serviceDayOffset(serviceStartDate, boardingDate, timeZone);
  const arrivalDate = scheduledArrival === null ? boardingDate : localDateAt(scheduledArrival, timeZone);
  const spanDays = scheduledArrival === null ? 0 : Math.max(0, Math.round(DateTime.fromISO(arrivalDate, { zone: timeZone }).diff(DateTime.fromISO(boardingDate, { zone: timeZone }), 'days').days));
  return {
    boardingDate,
    offsetDays,
    overnight: spanDays > 0,
    spanDays,
    valid: offsetDays !== null && offsetDays >= 0 && offsetDays <= 4,
  };
}

/** Weekday check for a service pattern. 0 = Sunday, matching Luxon's weekday % 7. */
export function runsOnWeekday(runningDays: number[], boardingDate: string, timeZone: string): boolean {
  if (runningDays.length === 0) return true;
  const dt = DateTime.fromISO(boardingDate, { zone: timeZone });
  if (!dt.isValid) return false;
  return runningDays.includes(dt.weekday % 7);
}

export function effectiveDeparture(t: TransportDetails): number | null {
  return t.actualDeparture ?? t.expectedDeparture ?? t.scheduledDeparture ?? null;
}

export function effectiveArrival(t: TransportDetails): number | null {
  return t.actualArrival ?? t.expectedArrival ?? t.scheduledArrival ?? null;
}

export type Catchability = 'comfortable' | 'tight' | 'at-risk' | 'departed' | 'unknown';

/** This is a planning aid, not a claim about where the person is. */
export function catchability(
  t: TransportDetails,
  now: number,
  opts: { boardingBufferMin?: number; atStation?: boolean } = {},
): { state: Catchability; minutesToDeparture: number | null; leaveBy: number | null; note: string } {
  const dep = effectiveDeparture(t);
  if (dep === null) return { state: 'unknown', minutesToDeparture: null, leaveBy: null, note: 'Departure time is not known.' };
  const buffer = opts.atStation ? 5 : (t.boardingBufferMin ?? opts.boardingBufferMin ?? 30);
  const leaveBy = dep - buffer * MINUTE;
  const mins = Math.round((dep - now) / MINUTE);
  if (t.status === 'cancelled') return { state: 'at-risk', minutesToDeparture: mins, leaveBy, note: 'This service is reported cancelled.' };
  if (now > dep + 5 * MINUTE) return { state: 'departed', minutesToDeparture: mins, leaveBy, note: 'Scheduled departure has passed. Check the live status before assuming it left.' };
  if (now > dep - 10 * MINUTE) return { state: 'at-risk', minutesToDeparture: mins, leaveBy, note: 'Very little time remains to board.' };
  if (now > leaveBy) return { state: 'tight', minutesToDeparture: mins, leaveBy, note: `You would need to leave within ${Math.max(0, Math.round((leaveBy - now) / MINUTE))} min.` };
  return { state: 'comfortable', minutesToDeparture: mins, leaveBy, note: `Leave by about ${DateTime.fromMillis(leaveBy).toFormat('HH:mm')} for the ${buffer} min boarding buffer.` };
}

export interface DownstreamImpact {
  activityId: string;
  title: string;
  scheduledStart: number | null;
  arrival: number | null;
  marginMin: number | null;
  state: 'protected' | 'tight' | 'late' | 'ok' | 'unknown';
  message: string;
}

/** Downstream links are explicit: dependencyIds plus transportDownstreamIds. */
export function downstreamImpacts(plan: Plan, transportActivity: Activity, arrivalOverride?: number | null): DownstreamImpact[] {
  const t = transportActivity.transport;
  if (!t) return [];
  const arrival = arrivalOverride !== undefined ? arrivalOverride : effectiveArrival(t);
  const ids = new Set([
    ...plan.activities.filter((a) => a.dependencyIds.includes(transportActivity.id)).map((a) => a.id),
    ...(transportActivity.transportDownstreamIds ?? []),
  ]);
  return plan.activities
    .filter((a) => a.id !== transportActivity.id && ids.has(a.id))
    .map((a) => {
      const start = a.scheduled?.start ?? null;
      const buffer = t.transferBufferMin ?? 0;
      if (arrival === null || start === null) {
        return {
          activityId: a.id,
          title: a.title,
          scheduledStart: start,
          arrival,
          marginMin: null,
          state: 'unknown' as const,
          message: `The arrival or “${a.title}” start is unknown, so this connection cannot be checked.`,
        };
      }
      const margin = Math.round((start - arrival) / MINUTE) - buffer;
      if (margin < 0) {
        return {
          activityId: a.id,
          title: a.title,
          scheduledStart: start,
          arrival,
          marginMin: margin,
          state: a.locked || a.flexibility === 'fixed' ? ('protected' as const) : ('late' as const),
          message:
            a.locked || a.flexibility === 'fixed'
              ? `“${a.title}” is fixed and starts before the expected arrival. PlanShift will not move it automatically.`
              : `“${a.title}” would start ${Math.abs(margin)} min before arrival plus transfer buffer.`,
        };
      }
      if (margin < 15) {
        return {
          activityId: a.id,
          title: a.title,
          scheduledStart: start,
          arrival,
          marginMin: margin,
          state: 'tight' as const,
          message: `Only ${margin} min between arrival and “${a.title}”.`,
        };
      }
      return {
        activityId: a.id,
        title: a.title,
        scheduledStart: start,
        arrival,
        marginMin: margin,
        state: 'ok' as const,
        message: `${margin} min margin before “${a.title}”.`,
      };
    });
}

export function crossesLocalDay(plan: Plan, t: TransportDetails): boolean {
  const arr = effectiveArrival(t);
  if (arr === null) return false;
  return localDateAt(arr, plan.timeZone) !== plan.localDate;
}

export interface AlternativeCandidate {
  id: string;
  provider: string;
  mode: TransportMode;
  serviceNumber?: string;
  serviceName?: string;
  fromCode?: string;
  toCode?: string;
  departure: number | null;
  arrival: number | null;
  verified: boolean;
  provenance: 'live-provider' | 'cached-provider' | 'official-static' | 'manual' | 'synthetic';
  legs?: TransportLeg[];
  seatsStatus?: string;
  reservationStatus?: string;
}

export interface RankedAlternative extends AlternativeCandidate {
  feasible: boolean;
  score: number;
  reasons: string[];
  marginMin: number | null;
}

export interface AlternativeCriteria {
  now: number;
  boardingBufferMin?: number;
  mustArriveBy?: number | null;
  transferBufferMin?: number;
  allowCached?: boolean;
  allowManual?: boolean;
}

/**
 * Rank only real provider/manual candidates. Unknown or missing arrival times
 * cannot satisfy a hard arrival deadline and are never filled with guesses.
 */
export function rankAlternatives(candidates: AlternativeCandidate[], criteria: AlternativeCriteria): RankedAlternative[] {
  const buffer = (criteria.boardingBufferMin ?? 30) * MINUTE;
  const transfer = (criteria.transferBufferMin ?? 0) * MINUTE;
  return candidates
    .map((c) => {
      const reasons: string[] = [];
      let feasible = true;
      if (!c.verified && c.provenance !== 'manual') {
        feasible = false;
        reasons.push('The provider did not verify this service for the requested date.');
      }
      if (c.provenance === 'cached-provider' && !criteria.allowCached) {
        feasible = false;
        reasons.push('Cached data is not accepted for an automatic recovery.');
      }
      if (c.provenance === 'manual' && !criteria.allowManual) {
        feasible = false;
        reasons.push('Manual alternatives are hidden in this recovery.');
      }
      if (c.provenance === 'official-static') {
        feasible = false;
        reasons.push('This is a published timetable, not confirmation that the service runs today.');
      }
      if (c.departure === null) {
        feasible = false;
        reasons.push('Departure time is unknown.');
      } else if (c.departure < criteria.now + buffer) {
        feasible = false;
        reasons.push('Not enough time to reach and board.');
      }
      if (criteria.mustArriveBy) {
        if (c.arrival === null) {
          feasible = false;
          reasons.push('Arrival time is unknown, so the deadline cannot be guaranteed.');
        } else if (c.arrival + transfer > criteria.mustArriveBy) {
          feasible = false;
          reasons.push('Would arrive after the required deadline.');
        }
      }
      if (c.legs && c.fromCode && c.toCode) {
        const seg = validateSegment(c.legs, c.fromCode, c.toCode);
        if (!seg.valid) {
          feasible = false;
          reasons.push(seg.reason ?? 'The requested segment is not valid.');
        }
      }
      const marginMin =
        c.arrival !== null && criteria.mustArriveBy
          ? Math.round((criteria.mustArriveBy - c.arrival - transfer) / MINUTE)
          : c.departure !== null
            ? Math.round((c.departure - criteria.now) / MINUTE)
            : null;
      const score =
        (feasible ? 0 : 100000) +
        (c.arrival ?? Number.MAX_SAFE_INTEGER / 2) / MINUTE +
        (c.departure ?? Number.MAX_SAFE_INTEGER / 2) / 1e6 +
        (c.provenance === 'live-provider' ? 0 : 50);
      if (reasons.length === 0) reasons.push('Verified for this journey and feasible.');
      return { ...c, feasible, score, reasons, marginMin };
    })
    .sort((a, b) => Number(b.feasible) - Number(a.feasible) || a.score - b.score);
}

export function transportModeLabel(mode: TransportMode): string {
  switch (mode) {
    case 'train':
      return 'Train';
    case 'metro':
      return 'Metro';
    case 'bus':
      return 'Bus';
    case 'water-metro':
      return 'Water Metro';
    case 'walk':
      return 'Walk';
    case 'road':
      return 'Road';
    default:
      return 'Multimodal';
  }
}
