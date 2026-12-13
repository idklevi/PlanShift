import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../src/domain/schemas';
import { SAMPLE_FIXTURES, buildSample, sampleDisruptionFor } from '../../src/data/seed';

describe('overlapping example fixtures', () => {
  it('surfaces the clearest overlapping examples first', () => {
    const featured = SAMPLE_FIXTURES.filter((fixture) => fixture.featured).map((fixture) => fixture.id);
    expect(featured).toContain('impossible');
    expect(featured).toContain('meeting-school-pickup');
  });

  it('builds a solvable prep-overrun collision without inventing a provider response', () => {
    let n = 0;
    const fixture = SAMPLE_FIXTURES.find((entry) => entry.id === 'meeting-school-pickup');
    expect(fixture).toBeTruthy();
    const plan = buildSample('meeting-school-pickup', '2026-12-13', Date.now(), () => `id-${++n}`, DEFAULT_PREFERENCES, 'Asia/Kolkata');
    expect(plan.activities.map((activity) => activity.title)).toEqual([
      'Client call',
      'Prepare slides',
      'School pickup',
      'Dinner',
    ]);
    const report = sampleDisruptionFor(fixture!, plan);
    expect(report?.kind).toBe('overrun');
    expect(report?.delayMin).toBe(25);
    expect(report?.affectedIds).toHaveLength(1);
    expect(plan.activities.find((activity) => activity.id === report?.affectedIds[0])?.title).toBe('Prepare slides');
  });
});
