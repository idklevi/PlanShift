import { describe, expect, it } from 'vitest';
import { assessRailCandidates, serviceOriginDate, validateRailCandidate, type RailCandidateContext } from '../../src/domain/railCandidates';
import type { TrainService } from '../../src/integrations/transport';

const NOW = Date.parse('2026-12-13T10:00:00+05:30');

function candidate(overrides: Partial<TrainService> = {}): TrainService {
  return {
    id: 'loko:16649:KGQ:CLT:2026-12-13',
    provider: 'loko',
    mode: 'train',
    serviceNumber: '16649',
    serviceName: 'Parasuram Express',
    runDays: [],
    from: { code: 'KGQ', name: 'Kasaragod' },
    to: { code: 'CLT', name: 'Kozhikode Main' },
    boardingDate: '2026-12-13',
    serviceStartDate: '2026-12-13',
    departure: '2026-12-13T12:00:00+05:30',
    arrival: '2026-12-13T14:30:00+05:30',
    durationMin: 150,
    distanceKm: 175,
    verified: true,
    provenance: 'live-provider',
    sourceUrl: 'https://lokox.devh.in/api/v1/search/route',
    feasible: true,
    reasons: [],
    serviceOriginDateConfirmed: true,
    dataQuality: 'dated-timetable',
    ...overrides,
  };
}

function context(overrides: Partial<RailCandidateContext> = {}): RailCandidateContext {
  return {
    now: NOW,
    fromCode: 'KGQ',
    toCode: 'CLT',
    boardingDate: '2026-12-13',
    serviceStartDate: '2026-12-13',
    mustArriveBy: Date.parse('2026-12-13T18:00:00+05:30'),
    boardingBufferMin: 20,
    accessMin: 5,
    reachStationMin: 0,
    ticketStatus: 'not-required',
    transfers: 0,
    meta: {
      provider: 'loko',
      fetchedAt: NOW - 60_000,
      cached: false,
      dataKind: 'schedule',
      quality: 'dated-timetable',
      expiresAt: NOW + 240_000,
    },
    ...overrides,
  };
}

describe('independent rail candidate validation', () => {
  it('marks a dated timetable conditionally feasible, never a guaranteed catch', () => {
    const result = validateRailCandidate(candidate(), context());
    expect(result.outcome).toBe('conditionally-feasible');
    expect(result.feasible).toBe(true);
    expect(result.reasons.join(' ')).toMatch(/scheduled timetable|not a guarantee/i);
  });

  it('distinguishes a fully known provider result as appears feasible', () => {
    const result = validateRailCandidate(candidate({ dataQuality: 'live-status' }), context());
    expect(result.outcome).toBe('appears-feasible');
  });

  it('excludes the original missed service instance', () => {
    const result = validateRailCandidate(candidate(), context({
      confirmedMissedOriginal: true,
      originalServiceNumber: '16649',
      originalServiceStartDate: '2026-12-13',
    }));
    expect(result.outcome).toBe('infeasible');
    expect(result.reasons.join(' ')).toMatch(/original missed service/i);
  });

  it('excludes a train that has already departed or is inside the access buffer', () => {
    const result = validateRailCandidate(candidate({ departure: '2026-12-13T10:10:00+05:30' }), context());
    expect(result.outcome).toBe('infeasible');
    expect(result.reasons.join(' ')).toMatch(/already departed|cannot be reached/i);
  });

  it('rejects a service that arrives after the downstream deadline', () => {
    const result = validateRailCandidate(candidate(), context({ mustArriveBy: Date.parse('2026-12-13T13:00:00+05:30') }));
    expect(result.outcome).toBe('infeasible');
    expect(result.reasons.join(' ')).toMatch(/arrival.*deadline/i);
  });

  it('preserves unknown boarding buffer as uncertain rather than zero', () => {
    const result = validateRailCandidate(candidate(), context({ boardingBufferMin: null }));
    expect(result.outcome).toBe('uncertain');
    expect(result.unknownFields).toContain('boarding buffer');
  });

  it('keeps cached results conditional and exposes the original retrieval time', () => {
    const result = validateRailCandidate(candidate(), context({
      meta: {
        provider: 'loko',
        fetchedAt: NOW - 30 * 60_000,
        cached: true,
        dataKind: 'cached',
        cacheAgeMs: 30 * 60_000,
        quality: 'dated-timetable',
      },
    }));
    expect(result.outcome).toBe('conditionally-feasible');
    expect(result.unknownFields).toContain('fresh provider confirmation');
    expect(result.checks.find((check) => check.id === 'freshness')?.detail).toMatch(/cached/i);
  });

  it('rejects a station-direction mismatch', () => {
    const result = validateRailCandidate(candidate({ from: { code: 'CLT', name: 'Kozhikode' }, to: { code: 'KGQ', name: 'Kasaragod' } }), context());
    expect(result.outcome).toBe('infeasible');
    expect(result.checks.find((check) => check.id === 'stations')?.ok).toBe(false);
  });

  it('marks a provider day-2 origin as derived and uncertain until confirmed', () => {
    const result = validateRailCandidate(candidate({
      serviceStartDate: '2026-12-12',
      serviceOriginDateConfirmed: false,
    }), context({ serviceStartDate: '2026-12-12' }));
    expect(result.outcome).toBe('uncertain');
    expect(result.unknownFields).toContain('service-origin date');
  });

  it('sorts practical options before uncertain and infeasible ones', () => {
    const ranked = assessRailCandidates([
      candidate({ id: 'past', serviceNumber: '1', departure: '2026-12-13T09:00:00+05:30' }),
      candidate({ id: 'good', serviceNumber: '2', departure: '2026-12-13T13:00:00+05:30', arrival: '2026-12-13T15:00:00+05:30' }),
      candidate({ id: 'late', serviceNumber: '3', departure: '2026-12-13T14:00:00+05:30', arrival: '2026-12-13T16:00:00+05:30' }),
    ], context());
    expect(ranked.map((entry) => entry.candidate.id)).toEqual(['good', 'late', 'past']);
  });
});

describe('service-origin date semantics', () => {
  it('keeps a same-day boarding on its origin date', () => {
    expect(serviceOriginDate('2026-12-13', 1)).toBe('2026-12-13');
  });

  it('derives a previous-day origin for a day-2 boarding', () => {
    expect(serviceOriginDate('2026-12-13', 2)).toBe('2026-12-12');
  });

  it('handles month and year boundaries without assuming same-day origin', () => {
    expect(serviceOriginDate('2026-01-01', 2)).toBe('2025-12-31');
    expect(serviceOriginDate('2026-03-01', 3)).toBe('2026-02-27');
  });
});

describe('arrival deadline distinguishes station and final destination', () => {
  const arrivalChain = (totalMin: number | null, breakdownUnknown = false) => ({
    stationExitMin: breakdownUnknown ? null : totalMin === null ? null : 5,
    walkToDestinationMin: breakdownUnknown ? null : totalMin === null ? null : 5,
    roadTransferMin: breakdownUnknown ? null : totalMin === null ? null : 5,
    accessibilityBufferMin: 0,
    userBufferMin: totalMin,
    totalMin,
    breakdownUnknown,
  });

  it('does not treat a station arrival shortly before the appointment as proof the final destination is reachable', () => {
    const result = validateRailCandidate(candidate(), context({
      mustArriveBy: Date.parse('2026-12-13T14:40:00+05:30'),
      deadlineBasis: 'final-destination',
      arrivalChain: arrivalChain(15, true),
    }));
    expect(result.outcome).toBe('infeasible');
    expect(result.checks.find((check) => check.id === 'arrival')?.detail).toMatch(/latest safe station arrival|after/i);
  });

  it('uses the latest safe station arrival after exit, walking and road transfer', () => {
    const result = validateRailCandidate(candidate(), context({
      mustArriveBy: Date.parse('2026-12-13T14:45:00+05:30'),
      deadlineBasis: 'final-destination',
      arrivalChain: arrivalChain(15, true),
    }));
    expect(result.outcome).toBe('conditionally-feasible');
    expect(result.latestStationArrival).toBe(Date.parse('2026-12-13T14:30:00+05:30'));
    expect(result.unknownFields).toContain('arrival transfer breakdown');
  });

  it('keeps final-destination reachability unknown when exit and walking time are unknown', () => {
    const result = validateRailCandidate(candidate(), context({
      mustArriveBy: Date.parse('2026-12-13T14:45:00+05:30'),
      deadlineBasis: 'final-destination',
      arrivalChain: arrivalChain(null, true),
    }));
    expect(result.outcome).toBe('uncertain');
    expect(result.unknownFields).toContain('exit, walking or road transfer time');
  });

  it('does not invent a zero transfer from a zero user buffer', () => {
    const result = validateRailCandidate(candidate(), context({
      mustArriveBy: Date.parse('2026-12-13T14:45:00+05:30'),
      deadlineBasis: 'final-destination',
      arrivalChain: arrivalChain(null, true),
    }));
    expect(result.feasible).toBe(false);
    expect(result.unknownFields).toContain('exit, walking or road transfer time');
  });

  it('treats a station deadline as a station deadline, not a destination deadline', () => {
    const result = validateRailCandidate(candidate(), context({
      mustArriveBy: Date.parse('2026-12-13T14:35:00+05:30'),
      deadlineBasis: 'station',
      arrivalChain: arrivalChain(null, true),
    }));
    expect(result.checks.find((check) => check.id === 'arrival')?.ok).toBe(true);
    expect(result.checks.find((check) => check.id === 'arrival')?.detail).toMatch(/station deadline/i);
  });

  it('accepts a complete exit, walk and road breakdown without an unknown-transfer warning', () => {
    const result = validateRailCandidate(candidate(), context({
      mustArriveBy: Date.parse('2026-12-13T14:45:00+05:30'),
      deadlineBasis: 'final-destination',
      arrivalChain: arrivalChain(15, false),
    }));
    expect(result.latestStationArrival).toBe(Date.parse('2026-12-13T14:30:00+05:30'));
    expect(result.unknownFields).not.toContain('arrival transfer breakdown');
  });
});
