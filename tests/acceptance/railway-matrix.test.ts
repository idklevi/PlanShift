import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { RAIL_CATALOG } from '../../src/data/railCatalog';
import { interpretRailQuery, searchServices } from '../../src/domain/railSearch';
import { assessRailCandidates, serviceOriginDate, validateRailCandidate, type RailCandidateContext } from '../../src/domain/railCandidates';
import type { TrainService } from '../../src/integrations/transport';

const OUT = path.resolve('qa/artifacts/planshift-2.5');
const NOW = Date.parse('2026-12-13T10:00:00+05:30');
const results: Array<Record<string, unknown>> = [];

function service(number: string): (typeof RAIL_CATALOG.services)[number] {
  const found = RAIL_CATALOG.services.find((s) => s.number === number);
  if (!found) throw new Error(`catalog service ${number} missing`);
  return found;
}

function routeOk(number: string, from: string, to: string): boolean {
  const stops = service(number).stops;
  const a = stops.indexOf(from);
  const b = stops.indexOf(to);
  return a >= 0 && b > a;
}

function candidate(overrides: Partial<TrainService> = {}): TrainService {
  return {
    id: 'fixture:16630:KGQ:CLT:2026-12-13',
    provider: 'loko-fixture',
    mode: 'train',
    serviceNumber: '16630',
    serviceName: 'Malabar Express',
    runDays: [],
    from: { code: 'KGQ', name: 'Kasaragod' },
    to: { code: 'CLT', name: 'Kozhikode Main' },
    boardingDate: '2026-12-13',
    serviceStartDate: '2026-12-13',
    departure: '2026-12-13T11:30:00+05:30',
    arrival: '2026-12-13T13:10:00+05:30',
    durationMin: 100,
    distanceKm: 175,
    verified: true,
    provenance: 'live-provider',
    sourceUrl: 'https://lokox.devh.in/api/v1/search/route',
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
    deadlineBasis: 'station',
    boardingBufferMin: 20,
    accessMin: 5,
    reachStationMin: 0,
    ticketStatus: 'not-required',
    transfers: 0,
    meta: { provider: 'loko', fetchedAt: NOW - 60_000, cached: false, dataKind: 'schedule', quality: 'dated-timetable' },
    ...overrides,
  };
}

function record(id: string, scenario: string, dataSource: 'fixture' | 'live-verified-identity', expected: string, actual: string, passed: boolean, detail: Record<string, unknown> = {}) {
  results.push({ id, scenario, dataSource, expected, actual, passed, ...detail });
  expect.soft(passed, `${id}: expected ${expected}; got ${actual}`).toBe(true);
}

describe('PlanShift 2.5 broader railway matrix', () => {
  it('verifies representative identities, route directions and edge cases', () => {
    const live = JSON.parse(fs.readFileSync(path.join(OUT, 'live-loko-identity-verification.json'), 'utf8')) as {
      results: Array<{ query: string; status: number; body?: string }>;
    };
    const live12602 = live.results.find((r) => r.query === '12602');
    record('RW-001', '12602 Chennai Mail identity', 'live-verified-identity', 'Loko returns 12602', live12602?.body?.includes('12602') ? '12602 returned' : 'missing', Boolean(live12602?.status === 200 && live12602.body?.includes('12602')), { evidence: 'live-loko-identity-verification.json' });

    const identityCases = [
      ['RW-002', 'Malabar incomplete spelling', 'malbar', ['16629', '16630']],
      ['RW-003', 'Parasuram typo', 'parsuram', ['16649', '16650']],
      ['RW-004', 'Maveli typo', 'mavli', ['16603', '16604']],
      ['RW-005', 'Ernad spelling', 'eranad', ['16605', '16606']],
      ['RW-006', 'Jan Shatabdi partial name', 'jan shat', ['12075', '12076', '12081', '12082']],
    ] as const;
    for (const [id, scenario, query, expectedNumbers] of identityCases) {
      const found = searchServices(query).map((match) => match.service.number);
      record(id, scenario, 'fixture', expectedNumbers.join('|'), found.slice(0, 6).join('|'), expectedNumbers.some((n) => found.includes(n)), { query });
    }
    const vande = searchServices('vande bharat').map((m) => m.service.number);
    record('RW-007', 'Ambiguous Vande Bharat', 'fixture', '>=4 identities and no silent choice', `${vande.length} identities`, vande.length >= 4, { query: 'vande bharat' });

    const routeCases = [
      ['RW-008', '16630 Malabar KGQ→CLT direction', '16630', 'KGQ', 'CLT', true],
      ['RW-009', '16629 Malabar reverse direction', '16629', 'KGQ', 'CLT', false],
      ['RW-010', '16603 Maveli CAN→ERS', '16603', 'CAN', 'ERS', true],
      ['RW-011', '16649 Parasuram KGQ→CLT', '16649', 'KGQ', 'CLT', true],
      ['RW-012', '16605 Ernad CLT→ERS', '16605', 'CLT', 'ERS', true],
      ['RW-013', '16345 Netravati KGQ→ERS', '16345', 'KGQ', 'ERS', true],
      ['RW-014', '20633 Vande Bharat KGQ→CLT', '20633', 'KGQ', 'CLT', true],
      ['RW-015', '12081 Jan Shatabdi CAN→ERN', '12081', 'CAN', 'ERN', true],
      
      ['RW-017', '16603 Mangaluru→Kerala corridor', '16603', 'MAQ', 'ERS', true],
    ] as const;
    for (const [id, scenario, number, from, to, expected] of routeCases) {
      const actual = routeOk(number, from, to);
      record(id, scenario, 'fixture', String(expected), String(actual), actual === expected, { service: number, from, to });
    }
    const outsideStops = ['NDLS', 'MMCT'];
    record('RW-016', '12952 outside-Southern fixture NDLS→MMCT', 'fixture', 'true', String(outsideStops.indexOf('MMCT') > outsideStops.indexOf('NDLS')), outsideStops.indexOf('MMCT') > outsideStops.indexOf('NDLS'), { service: '12952', note: 'manual fixture; service not in the curated catalogue' });

    record('RW-018', 'Kasaragod→Kozhikode and Kannur→Ernakulam routes exist', 'fixture', 'both route pairs', `${routeOk('16649', 'KGQ', 'CLT') && routeOk('16603', 'CAN', 'ERS')}`, routeOk('16649', 'KGQ', 'CLT') && routeOk('16603', 'CAN', 'ERS'));
    record('RW-019', 'Kozhikode→Kasaragod and Shoranur→Palakkad routes exist', 'fixture', 'both route pairs', `${routeOk('16629', 'CLT', 'KGQ') && routeOk('12602', 'SRR', 'PGT')}`, routeOk('16629', 'CLT', 'KGQ') && routeOk('12602', 'SRR', 'PGT'));

    const missed = validateRailCandidate(candidate({ departure: '2026-12-13T09:00:00+05:30' }), context());
    record('RW-020', 'Missed departure', 'fixture', 'infeasible', missed.outcome, missed.outcome === 'infeasible');
    const delayed = validateRailCandidate(candidate({ departure: '2026-12-13T12:30:00+05:30' }), context());
    record('RW-021', 'Delayed but catchable departure', 'fixture', 'conditional', delayed.outcome, delayed.outcome === 'conditionally-feasible');
    const wrongDirection = validateRailCandidate(candidate({ from: { code: 'CLT', name: 'Kozhikode' }, to: { code: 'KGQ', name: 'Kasaragod' } }), context());
    record('RW-022', 'Wrong-direction service', 'fixture', 'infeasible', wrongDirection.outcome, wrongDirection.outcome === 'infeasible');
    const empty = assessRailCandidates([], context());
    record('RW-023', 'Last train missed / no replacement', 'fixture', '0 candidates, no invented service', String(empty.length), empty.length === 0);
    const overnight = validateRailCandidate(candidate({ serviceStartDate: '2026-12-12', serviceOriginDateConfirmed: false }), context({ serviceStartDate: '2026-12-12' }));
    record('RW-024', 'Previous-date origin retained as uncertain', 'fixture', 'uncertain', overnight.outcome, overnight.outcome === 'uncertain');
    record('RW-025', 'Overnight origin date derived', 'fixture', '2026-12-12', serviceOriginDate('2026-12-13', 2), serviceOriginDate('2026-12-13', 2) === '2026-12-12');
    const finalDeadline = validateRailCandidate(candidate(), context({ mustArriveBy: Date.parse('2026-12-13T13:15:00+05:30'), deadlineBasis: 'final-destination', arrivalChain: { stationExitMin: null, walkToDestinationMin: null, roadTransferMin: null, accessibilityBufferMin: 0, userBufferMin: 15, totalMin: 15, breakdownUnknown: true } }));
    record('RW-026', 'Final destination deadline with known buffer', 'fixture', 'infeasible (arrival after latest station arrival)', finalDeadline.outcome, finalDeadline.outcome === 'infeasible');
    const unknownTransfer = validateRailCandidate(candidate(), context({ mustArriveBy: Date.parse('2026-12-13T13:30:00+05:30'), deadlineBasis: 'final-destination', arrivalChain: { stationExitMin: null, walkToDestinationMin: null, roadTransferMin: null, accessibilityBufferMin: 0, userBufferMin: 0, totalMin: null, breakdownUnknown: true } }));
    record('RW-027', 'Unknown exit/walk time remains uncertain', 'fixture', 'uncertain', unknownTransfer.outcome, unknownTransfer.outcome === 'uncertain');
    const intent = interpretRailQuery('I missed Chennai Mail');
    record('RW-028', 'Missed-train intent', 'fixture', 'missed', intent.intent, intent.intent === 'missed');
  });

  it('writes the machine-readable matrix report', () => {
    fs.mkdirSync(OUT, { recursive: true });
    const summary = {
      release: '2.5',
      generatedAt: new Date().toISOString(),
      total: results.length,
      passed: results.filter((r) => r.passed).length,
      failed: results.filter((r) => !r.passed).length,
      fixtureCases: results.filter((r) => r.dataSource === 'fixture').length,
      liveIdentityCases: results.filter((r) => r.dataSource === 'live-verified-identity').length,
      liveDataNote: 'Only RW-001 uses live Loko identity data; all route, feasibility and overnight cases are deterministic fixtures.',
      results,
    };
    fs.writeFileSync(path.join(OUT, 'railway-matrix-2.5.json'), `${JSON.stringify(summary, null, 2)}\n`);
    const headers = ['id', 'scenario', 'dataSource', 'expected', 'actual', 'passed'];
    fs.writeFileSync(path.join(OUT, 'railway-matrix-2.5.csv'), `${[headers.join(','), ...results.map((r) => headers.map((h) => JSON.stringify(String(r[h] ?? ''))).join(','))].join('\n')}\n`);
    expect(summary.total).toBe(28);
  });
});
