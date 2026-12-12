import type { TrainService, TransportMeta } from '../integrations/transport';
import { addDaysLocal } from './time';

export type RailCandidateOutcome = 'appears-feasible' | 'conditionally-feasible' | 'uncertain' | 'infeasible';

export interface RailCandidateCheck {
  id: 'identity' | 'stations' | 'service-date' | 'departure' | 'arrival' | 'original-service' | 'buffer' | 'freshness' | 'ticket' | 'transfer' | 'provider';
  ok: boolean | null;
  detail: string;
}

export interface RailCandidateAssessment {
  outcome: RailCandidateOutcome;
  label: 'Appears feasible' | 'Conditionally feasible' | 'Uncertain' | 'Infeasible';
  feasible: boolean;
  recommended: boolean;
  checks: RailCandidateCheck[];
  reasons: string[];
  unknownFields: string[];
  effectiveDeparture: number | null;
  arrivalDeadline: number | null;
  latestStationArrival: number | null;
  arrivalChainTotalMin: number | null;
}

export interface RailCandidateContext {
  now: number;
  fromCode: string;
  toCode: string;
  boardingDate: string;
  /** The origin date of the run, when known. */
  serviceStartDate?: string | null;
  mustArriveBy?: number | null;
  /** Whether mustArriveBy is the final destination or the railway station. */
  deadlineBasis?: 'final-destination' | 'station' | 'unknown';
  /** Exit, walking, road and user buffers after the train reaches the station. */
  arrivalChain?: {
    stationExitMin: number | null;
    walkToDestinationMin: number | null;
    roadTransferMin: number | null;
    accessibilityBufferMin: number | null;
    userBufferMin: number | null;
    totalMin: number | null;
    breakdownUnknown: boolean;
  } | null;
  boardingBufferMin: number | null;
  accessMin?: number | null;
  reachStationMin?: number | null;
  ticketStatus?: 'confirmed' | 'waitlisted' | 'rac' | 'unreserved' | 'unknown' | 'not-required' | null;
  confirmedMissedOriginal?: boolean;
  originalServiceNumber?: string | null;
  originalServiceStartDate?: string | null;
  transfers?: number | null;
  transferMinutes?: number | null;
  meta?: TransportMeta | null;
  nowProvider?: () => number;
}

const LABELS: Record<RailCandidateOutcome, RailCandidateAssessment['label']> = {
  'appears-feasible': 'Appears feasible',
  'conditionally-feasible': 'Conditionally feasible',
  uncertain: 'Uncertain',
  infeasible: 'Infeasible',
};

function dateOnly(value: string | undefined | null): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

function codeOf(value: { code?: string } | null | undefined): string {
  return (value?.code ?? '').toUpperCase();
}

export function validateRailCandidate(candidate: TrainService, context: RailCandidateContext): RailCandidateAssessment {
  const checks: RailCandidateCheck[] = [];
  const reasons: string[] = [];
  const unknownFields: string[] = [];
  const dep = candidate.departure ? Date.parse(candidate.departure) : NaN;
  const arr = candidate.arrival ? Date.parse(candidate.arrival) : NaN;
  const knownDep = Number.isFinite(dep) ? dep : null;
  const knownArr = Number.isFinite(arr) ? arr : null;
  const boardingBuffer = context.boardingBufferMin;
  const reachStation = context.reachStationMin ?? 0;
  const access = context.accessMin ?? 0;
  const effectiveDeparture = knownDep !== null
    ? knownDep
    : null;
  const arrivalDeadline = context.mustArriveBy ?? null;
  const deadlineBasis = context.deadlineBasis ?? (context.arrivalChain ? 'final-destination' : 'station');
  const chain = context.arrivalChain ?? null;
  const chainTotalMin = chain?.totalMin ?? null;
  const latestStationArrival = arrivalDeadline === null
    ? null
    : deadlineBasis === 'station'
      ? arrivalDeadline
      : chainTotalMin === null
        ? null
        : arrivalDeadline - chainTotalMin * 60_000;

  const identityOk = Boolean(candidate.serviceNumber && candidate.verified);
  checks.push({
    id: 'identity',
    ok: identityOk,
    detail: identityOk
      ? `${candidate.serviceNumber} has a provider-returned identity and dated timetable.`
      : 'The service identity or dated timetable is not verified.',
  });
  if (!identityOk) reasons.push('Service identity is not verified.');

  const candidateFrom = codeOf(candidate.from);
  const candidateTo = codeOf(candidate.to);
  const stationsOk = (!candidateFrom || !candidateTo)
    ? null
    : candidateFrom === context.fromCode.toUpperCase() && candidateTo === context.toCode.toUpperCase();
  checks.push({
    id: 'stations',
    ok: stationsOk,
    detail: stationsOk === true
      ? `${candidateFrom} → ${candidateTo} matches the requested direction.`
      : stationsOk === null
        ? 'Provider did not return both station codes; direction is unconfirmed.'
        : `${candidateFrom || 'unknown'} → ${candidateTo || 'unknown'} does not match the requested direction.`,
  });
  if (stationsOk === false) reasons.push('The candidate does not serve the requested station pair in that order.');
  if (stationsOk === null) unknownFields.push('station direction');

  const boardingDate = dateOnly(candidate.boardingDate);
  const serviceStart = dateOnly(candidate.serviceStartDate);
  const expectedBoarding = dateOnly(context.boardingDate);
  const expectedStart = dateOnly(context.serviceStartDate);
  let dateOk: boolean | null = null;
  if (!boardingDate || !expectedBoarding) {
    dateOk = null;
    unknownFields.push('boarding date');
  } else if (boardingDate !== expectedBoarding) {
    dateOk = false;
  } else if (expectedStart && serviceStart && serviceStart > expectedStart) {
    dateOk = false;
  } else if (candidate.serviceOriginDateConfirmed === false) {
    // A previous-day origin can be valid for an overnight run, but the
    // provider's day number has not been independently confirmed.
    dateOk = null;
  } else {
    dateOk = true;
  }
  checks.push({
    id: 'service-date',
    ok: dateOk,
    detail: dateOk === true
      ? `Boarding ${boardingDate}; service origin ${serviceStart ?? 'same date'}.`
      : dateOk === false
        ? `Boarding ${boardingDate ?? 'unknown'} and origin ${serviceStart ?? 'unknown'} do not match the requested run.`
        : 'The provider did not fully establish the service-origin date.',
  });
  if (dateOk === false) reasons.push('The service date or origin date does not match the requested run.');
  if (dateOk === null) unknownFields.push('service-origin date');

  const accessMs = (reachStation + access) * 60_000;
  const bufferMs = boardingBuffer === null ? null : boardingBuffer * 60_000;
  const departureOk = effectiveDeparture === null
    ? null
    : effectiveDeparture <= context.now + accessMs
      ? false
      : bufferMs === null
        ? null
        : effectiveDeparture > context.now + accessMs + bufferMs;
  checks.push({
    id: 'departure',
    ok: departureOk,
    detail: effectiveDeparture === null
      ? 'No dated departure time was returned.'
      : departureOk
        ? `Scheduled departure is ${Math.round((effectiveDeparture - context.now) / 60000)} minutes from now after the stated buffers.`
        : 'The scheduled departure has already passed or is inside the required access and boarding buffer.',
  });
  if (departureOk === false) reasons.push('This train has already departed or cannot be reached in time.');
  if (departureOk === null) unknownFields.push('departure time');

  let arrivalOk: boolean | null = null;
  if (knownArr === null || arrivalDeadline === null) {
    arrivalOk = null;
    unknownFields.push(knownArr === null ? 'arrival time' : 'arrival deadline');
  } else if (deadlineBasis === 'station') {
    arrivalOk = knownArr <= arrivalDeadline;
    if (!arrivalOk) reasons.push('The scheduled arrival is after the station deadline.');
  } else if (latestStationArrival === null) {
    arrivalOk = null;
    unknownFields.push('exit, walking or road transfer time');
  } else {
    arrivalOk = knownArr <= latestStationArrival;
    if (!arrivalOk) reasons.push('The scheduled arrival is after the latest safe station arrival once the exit, walking and road transfer are included.');
  }
  if (arrivalOk === true && deadlineBasis !== 'station' && chain?.breakdownUnknown) {
    unknownFields.push('arrival transfer breakdown');
  }
  const arrivalDetail = knownArr === null
    ? 'No dated arrival time was returned.'
    : arrivalDeadline === null
      ? 'No arrival deadline is known; only a timetable can be shown.'
      : deadlineBasis === 'station'
        ? arrivalOk
          ? `Arrival is ${Math.round((arrivalDeadline - knownArr) / 60000)} minutes before the station deadline.`
          : 'Arrival is after the station deadline.'
        : latestStationArrival === null
          ? 'The final-destination deadline is known, but the exit, walking or road transfer time is unknown; station reachability cannot be established.'
          : arrivalOk
            ? `Arrival is ${Math.round((latestStationArrival - knownArr) / 60000)} minutes before the latest safe station arrival ${new Date(latestStationArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}; final-destination deadline ${new Date(arrivalDeadline).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} minus ${chainTotalMin} minutes of exit, walking and road transfer.${chain?.breakdownUnknown ? ' The user buffer is known, but its exit/walk/road breakdown is not.' : ''}`
            : `Arrival is after the latest safe station arrival ${new Date(latestStationArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} after allowing ${chainTotalMin} minutes to reach the final destination.`;
  checks.push({
    id: 'arrival',
    ok: arrivalOk,
    detail: arrivalDetail,
  });

  const sameOriginal = Boolean(
    context.confirmedMissedOriginal
    && context.originalServiceNumber
    && candidate.serviceNumber === context.originalServiceNumber
    && (!context.originalServiceStartDate || !serviceStart || context.originalServiceStartDate === serviceStart),
  );
  checks.push({
    id: 'original-service',
    ok: sameOriginal ? false : true,
    detail: sameOriginal
      ? 'This is the service instance the person already missed; it cannot be a replacement.'
      : 'This is not the confirmed missed service instance.',
  });
  if (sameOriginal) reasons.push('The original missed service is excluded.');

  const bufferOk = boardingBuffer === null ? null : boardingBuffer >= 0;
  checks.push({
    id: 'buffer',
    ok: bufferOk,
    detail: boardingBuffer === null
      ? 'Boarding buffer is unknown.'
      : `PlanShift applied a ${boardingBuffer}-minute boarding buffer plus ${access} minutes of station access.`,
  });
  if (bufferOk === null) unknownFields.push('boarding buffer');

  const fetchedAt = context.meta?.fetchedAt ?? candidate.providerUpdatedAt ?? null;
  const ageMs = fetchedAt ? Math.max(0, context.now - fetchedAt) : null;
  const freshnessOk = ageMs === null
    ? null
    : context.meta?.cached
      ? false
      : ageMs <= 15 * 60_000;
  checks.push({
    id: 'freshness',
    ok: freshnessOk,
    detail: freshnessOk === null
      ? 'The provider retrieval time is unknown.'
      : context.meta?.cached
        ? `This is a cached timetable response from ${new Date(fetchedAt!).toLocaleString()}; it is not live confirmation.`
        : `Provider response is ${Math.round(ageMs! / 60000)} minutes old.`,
  });
  if (freshnessOk === false) unknownFields.push('fresh provider confirmation');

  const ticket = context.ticketStatus ?? 'unknown';
  const ticketOk = ticket === 'not-required' || ticket === 'confirmed' || ticket === 'unreserved'
    ? true
    : ticket === 'waitlisted' || ticket === 'rac'
      ? null
      : null;
  checks.push({
    id: 'ticket',
    ok: ticketOk,
    detail: ticket === 'confirmed'
      ? 'Ticket is recorded as confirmed.'
      : ticket === 'not-required'
        ? 'No reservation is required for this service.'
        : ticket === 'unreserved'
          ? 'Unreserved travel is recorded, subject to availability.'
          : 'Ticket availability is unknown; buying or validating a ticket is still required.',
  });
  if (ticketOk === null) unknownFields.push('ticket availability');

  const transfers = context.transfers ?? 0;
  const transferUnknown = transfers > 0 && (context.transferMinutes === null || context.transferMinutes === undefined);
  checks.push({
    id: 'transfer',
    ok: transferUnknown ? null : true,
    detail: transfers === 0
      ? 'Direct service; no transfer is required.'
      : transferUnknown
        ? `${transfers} transfer(s) are required but the transfer time is unknown.`
        : `${transfers} transfer(s) with ${context.transferMinutes} minutes allowed.`,
  });
  if (transferUnknown) unknownFields.push('transfer duration');

  const providerKnown = Boolean(candidate.provider && candidate.sourceUrl);
  checks.push({
    id: 'provider',
    ok: providerKnown ? true : null,
    detail: providerKnown
      ? `Source: ${candidate.provider}; ${candidate.dataQuality === 'dated-timetable' ? 'dated timetable, not live tracking' : candidate.dataQuality ?? 'provider data'}.`
      : 'Provider source is not recorded.',
  });
  if (!providerKnown) unknownFields.push('provider source');

  const hardFailure = !identityOk
    || stationsOk === false
    || dateOk === false
    || departureOk === false
    || arrivalOk === false
    || sameOriginal;
  const unknownCount = unknownFields.length;
  let outcome: RailCandidateOutcome;
  if (hardFailure) outcome = 'infeasible';
  else if (departureOk === null || dateOk === null || stationsOk === null) outcome = 'uncertain';
  else if (arrivalOk === null && deadlineBasis === 'final-destination' && arrivalDeadline !== null) outcome = 'uncertain';
  else if (candidate.dataQuality === 'dated-timetable' || unknownCount > 0) outcome = 'conditionally-feasible';
  else outcome = 'appears-feasible';

  if (outcome === 'conditionally-feasible') {
    reasons.push('This is a scheduled timetable, not a guarantee that the train will run or that a seat is available.');
  }
  if (outcome === 'uncertain') reasons.push('A required fact is unknown; do not treat this as a confirmed recovery.');
  if (unknownCount > 0) reasons.push(`Unknown: ${unknownFields.join(', ')}.`);

  return {
    outcome,
    label: LABELS[outcome],
    feasible: outcome === 'appears-feasible' || outcome === 'conditionally-feasible',
    recommended: outcome === 'appears-feasible' || outcome === 'conditionally-feasible',
    checks,
    reasons: Array.from(new Set(reasons)),
    unknownFields: Array.from(new Set(unknownFields)),
    effectiveDeparture,
    arrivalDeadline,
    latestStationArrival,
    arrivalChainTotalMin: chainTotalMin,
  };
}

export function assessRailCandidates(
  candidates: TrainService[],
  context: RailCandidateContext,
): { candidate: TrainService; assessment: RailCandidateAssessment }[] {
  return candidates
    .map((candidate) => ({ candidate, assessment: validateRailCandidate(candidate, context) }))
    .sort((a, b) => {
      const rank = (outcome: RailCandidateOutcome) => outcome === 'appears-feasible' ? 0 : outcome === 'conditionally-feasible' ? 1 : outcome === 'uncertain' ? 2 : 3;
      const byOutcome = rank(a.assessment.outcome) - rank(b.assessment.outcome);
      if (byOutcome !== 0) return byOutcome;
      return (a.assessment.effectiveDeparture ?? Infinity) - (b.assessment.effectiveDeparture ?? Infinity);
    });
}

/** Service-origin date for a boarding date and provider day number. */
export function serviceOriginDate(boardingDate: string, dayNumber: number | null | undefined): string {
  return addDaysLocal(boardingDate, -Math.max(0, (dayNumber ?? 1) - 1));
}
