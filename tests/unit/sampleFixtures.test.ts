import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, type Disruption } from '../../src/domain/schemas';
import { explainProposal, recommendationReason } from '../../src/domain/explain';
import { computeRecovery } from '../../src/domain/planner';
import { SAMPLE_FIXTURES, buildSample, sampleDisruptionFor, sampleRailAlternatives } from '../../src/data/seed';

describe('overlapping example fixtures', () => {
  it('offers a broad, labelled example library', () => {
    expect(SAMPLE_FIXTURES).toHaveLength(13);
    expect(SAMPLE_FIXTURES.every((fixture) => Boolean(fixture.tag))).toBe(true);
    expect(SAMPLE_FIXTURES.map((fixture) => fixture.id)).toEqual(expect.arrayContaining([
      'train-missed-preloaded',
      'train-delay',
      'train-cancelled-preloaded',
      'dentist-rescheduled',
      'urgent-errand',
      'assignment-interrupted',
      'resource-unknown',
      'impossible',
    ]));
  });

  it('surfaces the clearest overlapping examples first', () => {
    const featured = SAMPLE_FIXTURES.filter((fixture) => fixture.featured).map((fixture) => fixture.id);
    expect(featured).toContain('impossible');
    expect(featured).toContain('meeting-school-pickup');
    const ranked = [...SAMPLE_FIXTURES]
      .filter((fixture) => fixture.featured)
      .sort((a, b) => (a.featuredRank ?? 99) - (b.featuredRank ?? 99))
      .map((fixture) => fixture.id);
    expect(ranked.slice(0, 3)).toEqual(['train-missed-preloaded', 'meeting-school-pickup', 'impossible']);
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

  it('preloads a later replacement train for the missed-train example', () => {
    let n = 0;
    const now = new Date('2026-12-13T16:40:00+05:30').getTime();
    const fixture = SAMPLE_FIXTURES.find((entry) => entry.id === 'train-missed-preloaded');
    expect(fixture).toBeTruthy();
    const plan = buildSample('train-missed-preloaded', '2026-12-13', now, () => `id-${++n}`, DEFAULT_PREFERENCES, 'Asia/Kolkata');
    const report = sampleDisruptionFor(fixture!, plan);
    expect(report?.kind).toBe('missed');
    expect(plan.activities.find((activity) => activity.id === report?.affectedIds[0])?.transport?.serviceNumber).toBe('12625');

    const alternatives = sampleRailAlternatives(plan);
    expect(alternatives).toHaveLength(1);
    expect(alternatives[0].serviceNumber).toBe('16629');
    expect(alternatives[0].serviceName).toBe('Malabar Express');
    expect(Date.parse(alternatives[0].departure!)).toBeLessThan(Date.parse(alternatives[0].arrival!));
    expect(alternatives[0].verified).toBe(false);
    expect(alternatives[0].provider).toBe('PlanShift example');
  });

  it('preloads a replacement train for the delayed-train example', () => {
    let n = 0;
    const now = new Date('2026-12-13T16:00:00+05:30').getTime();
    const fixture = SAMPLE_FIXTURES.find((entry) => entry.id === 'train-delay');
    expect(fixture).toBeTruthy();
    const plan = buildSample('train-delay', '2026-12-13', now, () => `id-${++n}`, DEFAULT_PREFERENCES, 'Asia/Kolkata');
    const train = plan.activities.find((activity) => activity.transport?.mode === 'train');
    expect(train?.transport?.serviceNumber).toBe('12625');
    expect(train?.transport?.expectedArrival).toBe(new Date('2026-12-13T18:55:00+05:30').getTime());

    const alternatives = sampleRailAlternatives(plan);
    expect(alternatives).toHaveLength(1);
    expect(alternatives[0].serviceNumber).toBe('16629');
    expect(alternatives[0].serviceName).toBe('Malabar Express');
    expect(alternatives[0].provider).toBe('PlanShift example');
    expect(alternatives[0].verified).toBe(false);
    expect(new Date(alternatives[0].departure!).toISOString()).toBe(new Date('2026-12-13T16:45:00+05:30').toISOString());
    expect(new Date(alternatives[0].arrival!).toISOString()).toBe(new Date('2026-12-13T18:20:00+05:30').toISOString());
  });

  it('preloads a replacement train for the cancelled-train example', () => {
    let n = 0;
    const now = new Date('2026-12-13T16:05:00+05:30').getTime();
    const fixture = SAMPLE_FIXTURES.find((entry) => entry.id === 'train-cancelled-preloaded');
    expect(fixture).toBeTruthy();
    const plan = buildSample('train-cancelled-preloaded', '2026-12-13', now, () => `id-${++n}`, DEFAULT_PREFERENCES, 'Asia/Kolkata');
    const report = sampleDisruptionFor(fixture!, plan);
    expect(report?.kind).toBe('cancelled');
    expect(report?.affectedIds).toHaveLength(1);
    const alternatives = sampleRailAlternatives(plan);
    expect(alternatives).toHaveLength(1);
    expect(alternatives[0].serviceNumber).toBe('16629');
    expect(alternatives[0].serviceName).toBe('Malabar Express');
    expect(new Date(alternatives[0].departure!).toISOString()).toBe(new Date('2026-12-13T17:30:00+05:30').toISOString());
  });

  it('builds a known rescheduled appointment example', () => {
    let n = 0;
    const now = new Date('2026-12-13T13:15:00+05:30').getTime();
    const fixture = SAMPLE_FIXTURES.find((entry) => entry.id === 'dentist-rescheduled');
    expect(fixture).toBeTruthy();
    const plan = buildSample('dentist-rescheduled', '2026-12-13', now, () => `id-${++n}`, DEFAULT_PREFERENCES, 'Asia/Kolkata');
    const report = sampleDisruptionFor(fixture!, plan);
    expect(report?.kind).toBe('rescheduled');
    expect(report?.affectedIds).toHaveLength(1);
    expect(report?.newInterval).toEqual({
      start: new Date('2026-12-13T16:30:00+05:30').getTime(),
      end: new Date('2026-12-13T17:15:00+05:30').getTime(),
    });
  });

  it('builds an urgent new-commitment example at 2:00 PM', () => {
    let n = 0;
    const now = new Date('2026-12-13T13:40:00+05:30').getTime();
    const fixture = SAMPLE_FIXTURES.find((entry) => entry.id === 'urgent-errand');
    expect(fixture).toBeTruthy();
    const plan = buildSample('urgent-errand', '2026-12-13', now, () => `id-${++n}`, DEFAULT_PREFERENCES, 'Asia/Kolkata');
    const report = sampleDisruptionFor(fixture!, plan);
    expect(report?.kind).toBe('new-commitment');
    expect(report?.newActivity?.title).toBe('Urgent errand');
    expect(report?.newActivity?.scheduled).toEqual({
      start: new Date('2026-12-13T14:00:00+05:30').getTime(),
      end: new Date('2026-12-13T14:45:00+05:30').getTime(),
    });
  });

  it('builds an interrupted-assignment example with 60 minutes remaining', () => {
    let n = 0;
    const now = new Date('2026-12-13T10:30:00+05:30').getTime();
    const fixture = SAMPLE_FIXTURES.find((entry) => entry.id === 'assignment-interrupted');
    expect(fixture).toBeTruthy();
    const plan = buildSample('assignment-interrupted', '2026-12-13', now, () => `id-${++n}`, DEFAULT_PREFERENCES, 'Asia/Kolkata');
    const report = sampleDisruptionFor(fixture!, plan);
    expect(report?.kind).toBe('interrupted');
    expect(report?.affectedIds).toHaveLength(1);
    expect(report?.replacementDurationMin).toBe(60);
  });
});
