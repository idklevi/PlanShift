import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { interpretRailQuery, normalizeRailText, searchServices, searchStations } from '../../src/domain/railSearch';

interface Expectation {
  case_id: string;
  query: string;
  query_type: string;
  expected_relevant: string;
  expected_intent: string | null;
  expected_station_codes: string[];
  expected_service_numbers: string[];
  expected_no_result: boolean;
  expected_any_result: boolean;
  expected_direction: { from?: string; to?: string } | null;
  forbidden_service_numbers: string[];
  expectation_source: string;
}

const root = path.resolve(__dirname, '../..');
const fixture = JSON.parse(fs.readFileSync(path.join(root, 'qa/benchmark/expectations-2.4.json'), 'utf8')) as {
  version: string;
  rows: Expectation[];
  holdouts: Expectation[];
};
const outDir = path.join(root, 'qa/artifacts/planshift-2.5');

function rankOf<T>(items: T[], predicate: (item: T) => boolean): number | null {
  const index = items.findIndex(predicate);
  return index >= 0 ? index + 1 : null;
}

function evaluate(row: Expectation) {
  const started = performance.now();
  const interpretation = interpretRailQuery(row.query);
  const services = searchServices(row.query, { limit: 8 });
  const stations = searchStations(row.query, 8);
  const stationRank = row.expected_station_codes.length
    ? Math.min(...row.expected_station_codes.map((code) => rankOf(stations, (station) => station.id === code) ?? Infinity))
    : null;
  const serviceRank = row.expected_service_numbers.length
    ? rankOf(services, (match) => row.expected_service_numbers.includes(match.service.number))
    : null;
  const noResult = services.length === 0 && stations.length === 0;
  const anyResult = services.length > 0 || stations.length > 0;
  const intentOk = row.expected_intent === null ? null : interpretation.intent === row.expected_intent;
  const forbiddenTop = services[0] ? row.forbidden_service_numbers.includes(services[0].service.number) : false;

  const checks: boolean[] = [];
  if (row.expected_no_result) checks.push(noResult);
  if (row.expected_any_result) checks.push(anyResult);
  if (row.expected_station_codes.length) checks.push(stationRank !== null && stationRank <= 3);
  if (row.expected_service_numbers.length) checks.push(serviceRank !== null && serviceRank <= 3);
  if (intentOk !== null) checks.push(intentOk);
  if (row.expected_direction?.from) checks.push(interpretation.stations.some((station) => station.id === row.expected_direction?.from));
  if (row.expected_direction?.to) checks.push(interpretation.stations.some((station) => station.id === row.expected_direction?.to));
  checks.push(!forbiddenTop);

  const latency = Math.round((performance.now() - started) * 100) / 100;
  return {
    case_id: row.case_id,
    query: row.query,
    query_type: row.query_type,
    expected_relevant: row.expected_relevant,
    expected_intent: row.expected_intent ?? '',
    actual_intent: interpretation.intent,
    intent_correct: intentOk === null ? '' : String(intentOk),
    expected_station_codes: row.expected_station_codes.join('|'),
    actual_stations: stations.slice(0, 5).map((station) => station.id).join('|'),
    station_rank: stationRank ?? '',
    expected_service_numbers: row.expected_service_numbers.join('|'),
    actual_services: services.slice(0, 5).map((match) => match.service.number).join('|'),
    service_rank: serviceRank ?? '',
    expected_no_result: String(row.expected_no_result),
    actual_no_result: String(noResult),
    top1: stationRank === 1 || serviceRank === 1,
    top3: (stationRank !== null && stationRank <= 3) || (serviceRank !== null && serviceRank <= 3),
    forbidden_top: forbiddenTop,
    status: checks.every(Boolean) ? 'PASS' : 'FAIL',
    response_ms: latency,
    expectation_source: row.expectation_source,
  };
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  return [headers.join(','), ...rows.map((row) => headers.map((header) => {
    const value = String(row[header] ?? '');
    return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  }).join(','))].join('\n');
}

function summarize(results: ReturnType<typeof evaluate>[]) {
  const byType: Record<string, { total: number; pass: number; fail: number; top1: number; top3: number; intentApplicable: number; intentCorrect: number; stationApplicable: number; stationTop1: number; stationTop3: number; serviceApplicable: number; serviceTop1: number; serviceTop3: number; noResultApplicable: number; noResultCorrect: number }> = {};
  for (const row of results) {
    const bucket = (byType[row.query_type] ??= { total: 0, pass: 0, fail: 0, top1: 0, top3: 0, intentApplicable: 0, intentCorrect: 0, stationApplicable: 0, stationTop1: 0, stationTop3: 0, serviceApplicable: 0, serviceTop1: 0, serviceTop3: 0, noResultApplicable: 0, noResultCorrect: 0 });
    bucket.total += 1;
    bucket[row.status === 'PASS' ? 'pass' : 'fail'] += 1;
    if (row.top1) bucket.top1 += 1;
    if (row.top3) bucket.top3 += 1;
    if (row.intent_correct !== '') { bucket.intentApplicable += 1; if (row.intent_correct === 'true') bucket.intentCorrect += 1; }
    if (row.station_rank !== '') { bucket.stationApplicable += 1; if (row.station_rank === 1) bucket.stationTop1 += 1; if (Number(row.station_rank) <= 3) bucket.stationTop3 += 1; }
    if (row.service_rank !== '') { bucket.serviceApplicable += 1; if (row.service_rank === 1) bucket.serviceTop1 += 1; if (Number(row.service_rank) <= 3) bucket.serviceTop3 += 1; }
    if (row.expected_no_result === 'true') { bucket.noResultApplicable += 1; if (row.actual_no_result === 'true') bucket.noResultCorrect += 1; }
  }
  const selectionFile = path.join(outDir, 'ui-silent-selection-2.5.json');
  let selection: { measured?: boolean; cases?: number; wrongSilentSelections?: number } | null = null;
  try { selection = JSON.parse(fs.readFileSync(selectionFile, 'utf8')); } catch { selection = null; }
  return {
    generatedAt: new Date().toISOString(),
    implementation: 'local 36-service catalog plus national index available lazily in the UI; benchmark measures domain identity/intent only',
    denominator: results.length,
    pass: results.filter((row) => row.status === 'PASS').length,
    fail: results.filter((row) => row.status === 'FAIL').length,
    byType,
    intentAccuracy: (() => { const applicable = results.filter((row) => row.intent_correct !== ''); return applicable.length ? { correct: applicable.filter((row) => row.intent_correct === 'true').length, denominator: applicable.length } : null; })(),
    stationTop1: (() => { const applicable = results.filter((row) => row.station_rank !== ''); return { correct: applicable.filter((row) => row.station_rank === 1).length, denominator: applicable.length }; })(),
    serviceTop3: (() => { const applicable = results.filter((row) => row.service_rank !== ''); return { correct: applicable.filter((row) => Number(row.service_rank) <= 3).length, denominator: applicable.length }; })(),
    noResultIntegrity: (() => { const applicable = results.filter((row) => row.expected_no_result === 'true'); return { correct: applicable.filter((row) => row.actual_no_result === 'true').length, denominator: applicable.length }; })(),
    selectionMeasurement: selection ?? { measured: false, note: 'Run the Playwright silent-selection QA case to measure this from the actual UI.' },
    wrongSilentSelections: selection?.measured ? selection.wrongSilentSelections : null,
  };
}

describe('PlanShift 2.5 strict search benchmark', () => {
  it('runs the original 237 frozen queries with category-specific denominators', () => {
    expect(fixture.rows).toHaveLength(237);
    const results = fixture.rows.map(evaluate);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'search-benchmark-2.5.csv'), `${toCsv(results)}\n`);
    const summary = summarize(results);
    fs.writeFileSync(path.join(outDir, 'search-benchmark-2.5-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
    console.log(JSON.stringify(summary, null, 2));
    expect(summary.noResultIntegrity.denominator).toBeGreaterThan(0);
    expect(summary.noResultIntegrity.correct).toBe(summary.noResultIntegrity.denominator);
    expect(summary.intentAccuracy?.correct ?? 0).toBeGreaterThanOrEqual(Math.ceil((summary.intentAccuracy?.denominator ?? 0) * 0.8));
    expect(summary.stationTop1.denominator).toBeGreaterThan(0);
    expect(summary.serviceTop3.denominator).toBeGreaterThan(0);
    expect(results.filter((row) => row.forbidden_top)).toHaveLength(0);
  });

  it('runs the frozen 30-case independent holdout with the same rules', () => {
    expect(fixture.holdouts).toHaveLength(30);
    const results = fixture.holdouts.map(evaluate);
    fs.writeFileSync(path.join(outDir, 'search-holdout-2.5.csv'), `${toCsv(results)}\n`);
    const summary = summarize(results);
    fs.writeFileSync(path.join(outDir, 'search-holdout-2.5-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
    console.log('HOLDOUT', JSON.stringify(summary, null, 2));
    expect(summary.noResultIntegrity.correct).toBe(summary.noResultIntegrity.denominator);
    expect(summary.intentAccuracy?.correct ?? 0).toBeGreaterThanOrEqual(Math.ceil((summary.intentAccuracy?.denominator ?? 0) * 0.75));
  });
});
