import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, type Disruption } from '../../src/domain/schemas';
import { explainProposal, recommendationReason } from '../../src/domain/explain';
import { computeRecovery } from '../../src/domain/planner';
import { SAMPLE_FIXTURES, buildSample, sampleDisruptionFor } from '../../src/data/seed';

describe('overlapping example fixtures', () => {
  it('surfaces the clearest overlapping examples first', () => {
    const featured = SAMPLE_FIXTURES.filter((fixture) => fixture.featured).map((fixture) => fixture.id);
    expect(featured).toContain('impossible');
    expect(featured).toContain('meeting-school-pickup');
    const ranked = [...SAMPLE_FIXTURES]
      .filter((fixture) => fixture.featured)
      .sort((a, b) => (a.featuredRank ?? 99) - (b.featuredRank ?? 99))
      .map((fixture) => fixture.id);
    expect(ranked.slice(0, 2)).toEqual(['meeting-school-pickup', 'impossible']);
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

  it('describes an impossible overlap as a decision, not as a plan that still fits', () => {
    let n = 0;
    const now = new Date('2026-12-13T13:45:00+05:30').getTime();
    const fixture = SAMPLE_FIXTURES.find((entry) => entry.id === 'impossible');
    expect(fixture).toBeTruthy();
    const plan = buildSample('impossible', '2026-12-13', now, () => `id-${++n}`, DEFAULT_PREFERENCES, 'Asia/Kolkata');
    const report = sampleDisruptionFor(fixture!, plan);
    expect(report).toBeTruthy();
    const disruption: Disruption = {
      id: 'disruption-1',
      planId: plan.id,
      baseRevision: plan.revision,
      kind: report!.kind,
      affectedIds: report!.affectedIds,
      occurredAt: now,
      source: 'manual',
      ...(report!.newInterval ? { newInterval: report!.newInterval } : {}),
    };
    const result = computeRecovery({ base: plan, disruption, now, idGen: () => `proposal-${++n}` });
    const proposal = result.proposals[0];
    expect(proposal).toBeTruthy();
    expect(proposal.status).toBe('infeasible');
    expect(proposal.changes.some((change) => change.kind === 'conflict')).toBe(true);

    const reason = recommendationReason(proposal);
    expect(reason).not.toContain('Nothing needs to move');
    expect(reason).toMatch(/double-booked|fixed commitment/i);

    const explanation = explainProposal(proposal, plan.timeZone);
    expect(explanation.facts.join(' ')).not.toContain('Nothing needs to move');
    expect(explanation.facts.join(' ')).toMatch(/overlap/i);
  });
});
