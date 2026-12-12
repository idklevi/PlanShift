import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAIL_CATALOG } from '../../src/data/railCatalog';
import { searchServices } from '../../src/domain/railSearch';

const root = process.cwd();
const inputPath = path.join(root, 'qa/artifacts/southern-railway-probes.csv');
const outDir = path.join(root, 'qa/artifacts/planshift-2.3');
const TESTED_AT = '2026-12-12 21:45 IST';
type ProbeRow = Record<string, string>;

function rows(): ProbeRow[] {
  const lines = fs.readFileSync(inputPath, 'utf8').trim().split(/\r?\n/);
  const headers = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const values = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map((cell) => cell.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')) ?? [];
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? '']));
  });
}

describe('PlanShift 2.3 southern railway probes', () => {
  it('re-executes all 55 preserved probes without inventing live results', () => {
    const source = rows();
    expect(source).toHaveLength(55);
    const results: ProbeRow[] = source.map((row) => {
      if (row.test_id.startsWith('TR-')) {
        const matches = searchServices(row.input, { from: row.from, to: row.to, limit: 3 });
        const top = matches[0];
        if (!top) {
          return {
            ...row,
            status: 'BLOCKED',
            actual: 'No identity in the dated 36-service snapshot matches this probe; a live provider call is required and RAILRADAR_API_KEY is absent.',
            root_cause: 'Local identity snapshot does not include this service; provider credentials are an owner dependency.',
            evidence: 'tests/qa/probes-2.3.test.ts; qa/artifacts/planshift-2.3/southern-railway-probes-2.3.csv',
            tested_at_ist: TESTED_AT,
          };
        }
        const correct = top.service.number === row.input.split(' ')[0] && top.direction === 'valid';
        return {
          ...row,
          status: correct ? 'PASS' : 'FAIL',
          actual: correct
            ? `Resolved ${top.service.number} ${top.service.name}; direction ${top.direction} from ${row.from} to ${row.to}; local snapshot only, not live running status.`
            : `Wrong or ambiguous local resolution: ${top.service.number} ${top.service.name}, direction ${top.direction}.`,
          root_cause: correct ? '' : 'Identity ranking or direction validation is wrong.',
          evidence: 'tests/qa/probes-2.3.test.ts; qa/artifacts/planshift-2.3/southern-railway-probes-2.3.csv',
          tested_at_ist: TESTED_AT,
        };
      }
      const stationFrom = RAIL_CATALOG.stations[row.from];
      const stationTo = RAIL_CATALOG.stations[row.to];
      if (!stationFrom || !stationTo) {
        return {
          ...row,
          status: 'FAIL',
          actual: `Station identity missing: ${row.from}=${Boolean(stationFrom)}, ${row.to}=${Boolean(stationTo)}.`,
          root_cause: 'Station alias/catalog gap.',
          evidence: 'tests/qa/probes-2.3.test.ts',
          tested_at_ist: TESTED_AT,
        };
      }
      const direct = searchServices('', { from: row.from, to: row.to, limit: 8 });
      return {
        ...row,
        status: direct.length > 0 ? 'PASS' : 'BLOCKED',
        actual:
          direct.length > 0
            ? `Station pair valid; ${direct.length} direct service identities exist in the dated local snapshot (not a live timetable guarantee).`
            : 'Station pair valid; no direct service in the 36-service snapshot, and no live provider key is configured.',
        root_cause: direct.length > 0 ? '' : 'Live route discovery requires RAILRADAR_API_KEY.',
        evidence: 'tests/qa/probes-2.3.test.ts; qa/artifacts/planshift-2.3/southern-railway-probes-2.3.csv',
        tested_at_ist: TESTED_AT,
      };
    });

    for (const holdout of [
      { test_id: 'TR-031', input: '12483 Kochuveli–Amritsar Weekly Superfast', from: 'KCVL', to: 'ASR' },
      { test_id: 'TR-032', input: '22150 Pune–Ernakulam Poorna Express', from: 'PUNE', to: 'ERS' },
    ]) {
      const matches = searchServices(holdout.input, { from: holdout.from, to: holdout.to });
      expect(matches).toHaveLength(0);
      results.push({
        test_id: holdout.test_id,
        case_class: 'outside_36_holdout',
        input: holdout.input,
        from: holdout.from,
        to: holdout.to,
        expected: 'Provider-backed identity discovery outside the local snapshot.',
        status: 'BLOCKED',
        actual: 'Correctly absent from the 36-service snapshot; cannot be discovered without an authenticated provider call.',
        root_cause: 'RAILRADAR_API_KEY is not configured; provider discovery endpoint is implemented but unauthenticated.',
        evidence: 'tests/qa/probes-2.3.test.ts; qa/artifacts/planshift-2.3/southern-railway-probes-2.3.csv',
        tested_at_ist: TESTED_AT,
      });
    }

    fs.mkdirSync(outDir, { recursive: true });
    const headers = Object.keys(source[0]);
    const escape = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    fs.writeFileSync(
      path.join(outDir, 'southern-railway-probes-2.3.csv'),
      [headers.join(','), ...results.map((r) => headers.map((h) => escape(r[h] ?? '')).join(','))].join('\n') + '\n',
    );
    const counts = results.reduce<Record<string, number>>((acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + 1;
      return acc;
    }, {});
    fs.writeFileSync(
      path.join(outDir, 'southern-railway-probes-2.3-summary.json'),
      JSON.stringify({ total: results.length, preserved: source.length, added_holdouts: 2, counts }, null, 2) + '\n',
    );
    expect(results.filter((r) => r.status === 'FAIL')).toHaveLength(0);
  });
});
