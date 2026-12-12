import { beforeEach, describe, expect, it } from 'vitest';
import { add, at, disruption, lectureOverrunPlan, makePlan, NOW, resetIds, testId } from '../fixtures/build';
import { computeRecovery } from '../../src/domain/planner';
import { diffPlans } from '../../src/domain/diff';
import { interpretOffline } from '../../src/domain/interpret';
import { unknownDurationGuidance, unknownResourceGuidance } from '../../src/domain/guidance';
import { buildSample, SAMPLE_FIXTURES, sampleDisruptionFor } from '../../src/data/seed';
import { DEFAULT_PREFERENCES, type Plan } from '../../src/domain/schemas';

let counter = 0;
function recover(plan: Plan, d: ReturnType<typeof disruption>) {
  counter = 0;
  return computeRecovery({ base: plan, disruption: d, now: NOW, idGen: () => `p-${++counter}`, options: { timeoutMs: 5000, maxCandidateChecks: 500 } });
}

beforeEach(() => resetIds());

describe('offline phrase checker', () => {
  it('recognises a cancelled activity and names it', () => {
    const { plan, meetingId } = lectureOverrunPlan();
    const parsed = interpretOffline('The team meeting was cancelled', plan);
    expect(parsed?.kind).toBe('cancelled');
    expect(parsed?.targetIds).toEqual([meetingId]);
    expect(parsed?.confidence).toBe('high');
  });

  it('reads an overrun duration and leaves unknown durations unknown', () => {
    const { plan, lectureId } = lectureOverrunPlan();
    const known = interpretOffline('Lecture is running 45 minutes over', plan);
    expect(known?.kind).toBe('overrun');
    expect(known?.targetIds).toEqual([lectureId]);
    expect(known?.delayMin).toBe(45);
    expect(known?.durationUnknown).toBe(false);

    const unknown = interpretOffline('The lecture is taking longer', plan);
    expect(unknown?.kind).toBe('overrun');
    expect(unknown?.delayMin).toBeNull();
    expect(unknown?.durationUnknown).toBe(true);
    expect(unknown?.missing.join(' ')).toMatch(/minutes/i);
  });

  it('recognises an unavailable resource and asks for the return time', () => {
    const { plan, laptopId } = lectureOverrunPlan();
    const parsed = interpretOffline('The laptop is not available until 2 pm', plan);
    expect(parsed?.kind).toBe('resource-unavailable');
    expect(parsed?.resourceId).toBe(laptopId);
    expect(parsed?.unavailableUntil).toBe(at('14:00'));
  });

  it('returns nothing for vague text instead of guessing', () => {
    const { plan } = lectureOverrunPlan();
    expect(interpretOffline('I feel a bit odd today', plan)).toBeNull();
  });
});

describe('change descriptions', () => {
  it('describes a longer activity as an extension, not a move', () => {
    const { plan, lectureId } = lectureOverrunPlan();
    const after: Plan = {
      ...plan,
      activities: plan.activities.map((a) => (a.id === lectureId ? { ...a, scheduled: { start: at('09:00'), end: at('11:45') } } : a)),
    };
    const change = diffPlans(plan, after).find((c) => c.activityId === lectureId);
    expect(change?.kind).toBe('extend');
    expect(change?.before?.scheduled?.end).toBe(at('11:00'));
    expect(change?.after?.scheduled?.end).toBe(at('11:45'));
  });

  it('describes a later start as a move, not a length change', () => {
    const { plan, lectureId } = lectureOverrunPlan();
    const after: Plan = {
      ...plan,
      activities: plan.activities.map((a) => (a.id === lectureId ? { ...a, scheduled: { start: at('09:20'), end: at('11:20') } } : a)),
    };
    const change = diffPlans(plan, after).find((c) => c.activityId === lectureId);
    expect(change?.kind).toBe('move');
  });
});

describe('planner stability and uncertainty', () => {
  it('extends the lecture and leaves lunch and the fixed meeting where they are', () => {
    const { plan, lectureId, lunchId, meetingId } = lectureOverrunPlan();
    const d = disruption(plan, { kind: 'overrun', affectedIds: [lectureId], delayMin: 45 });
    const result = recover(plan, d);
    const proposal = result.proposals.find((p) => p.status !== 'infeasible') ?? result.proposals[0];
    expect(proposal).toBeTruthy();
    const lecture = proposal.candidate.activities.find((a) => a.id === lectureId);
    expect(lecture?.scheduled?.end).toBe(at('11:45'));
    expect(proposal.candidate.activities.find((a) => a.id === lunchId)?.scheduled).toEqual(plan.activities.find((a) => a.id === lunchId)?.scheduled);
    expect(proposal.candidate.activities.find((a) => a.id === meetingId)?.scheduled).toEqual(plan.activities.find((a) => a.id === meetingId)?.scheduled);
  });

  it('does not invent an end time when the overrun duration is unknown', () => {
    const { plan, lectureId } = lectureOverrunPlan();
    const d = disruption(plan, { kind: 'overrun', affectedIds: [lectureId], durationUnknown: true });
    const result = recover(plan, d);
    expect(result.proposals.length).toBeGreaterThan(0);
    for (const p of result.proposals) {
      const lecture = p.candidate.activities.find((a) => a.id === lectureId);
      expect(lecture?.scheduled?.end).toBe(at('11:00'));
    }
  });

  it('keeps a laptop-dependent activity unresolved when availability is unknown', () => {
    const { plan, laptopId, assignmentId } = lectureOverrunPlan();
    plan.resources = plan.resources.map((r) => ({ ...r, available: false }));
    const d = disruption(plan, { kind: 'resource-unavailable', resourceId: laptopId, availabilityUnknown: true });
    const result = recover(plan, d);
    expect(result.proposals.length).toBeGreaterThan(0);
    const unresolved = result.proposals.flatMap((p) => p.unresolved);
    expect(unresolved.some((u) => u.activityId === assignmentId && u.reason === 'resource_unknown')).toBe(true);
  });
});

describe('conditional guidance', () => {
  it('names what is still going and what is at risk without inventing a finish', () => {
    const { plan, lectureId } = lectureOverrunPlan();
    const d = disruption(plan, { kind: 'overrun', affectedIds: [lectureId], durationUnknown: true });
    const guidance = unknownDurationGuidance(plan, d, NOW);
    expect(guidance.title).toContain('Lecture');
    expect(guidance.title).toContain('still in progress');
    expect(guidance.affected.some((a) => a.activity.title === 'Lunch')).toBe(true);
    expect(guidance.canStay.length).toBeGreaterThan(0);
    expect(guidance.resumeHint).toMatch(/when it ends/i);
  });

  it('names dependants of an unavailable resource and says when to resume', () => {
    const { plan, laptopId } = lectureOverrunPlan();
    plan.resources = plan.resources.map((r) => ({ ...r, available: false }));
    const d = disruption(plan, { kind: 'resource-unavailable', resourceId: laptopId, availabilityUnknown: true });
    const guidance = unknownResourceGuidance(plan, d, NOW);
    expect(guidance.title).toContain('Laptop');
    expect(guidance.affected.some((a) => a.activity.title === 'Assignment')).toBe(true);
    expect(guidance.resumeHint).toMatch(/when you know/i);
  });
});

describe('sample days', () => {
  it('uses a fixed example clock for every fixture', () => {
    for (const fixture of SAMPLE_FIXTURES) {
      const sample = buildSample(fixture.id, '2026-12-12', NOW, () => testId('sample'), { ...DEFAULT_PREFERENCES }, 'Asia/Kolkata');
      expect(sample.synthetic).toBe(true);
      expect(sample.demoNow).toBe(at(fixture.simulatedTime));
      const plan = makePlan({ activities: sample.activities, resources: sample.resources, demoNow: sample.demoNow, synthetic: true, demoScenario: fixture.id });
      const spec = sampleDisruptionFor(fixture, plan);
      expect(spec, fixture.id).toBeTruthy();
      if (spec!.kind !== 'new-commitment' && spec!.kind !== 'reduced-capacity' && spec!.kind !== 'resource-unavailable') {
        expect(spec!.affectedIds.length, fixture.id).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the water example from scheduling a dependent activity before the water returns', () => {
    const fixture = SAMPLE_FIXTURES.find((f) => f.id === 'household-resource')!;
    const sample = buildSample(fixture.id, '2026-12-12', NOW, () => testId('sample'), { ...DEFAULT_PREFERENCES }, 'Asia/Kolkata');
    const plan = makePlan({ activities: sample.activities, resources: sample.resources, demoNow: sample.demoNow, synthetic: true, demoScenario: fixture.id });
    const d = sampleDisruptionFor(fixture, plan)!;
    const disruptionRecord = disruption(plan, {
      kind: d.kind,
      affectedIds: d.affectedIds,
      resourceId: d.resourceId,
      unavailableUntil: d.unavailableUntil,
      availabilityUnknown: d.availabilityUnknown,
      occurredAt: plan.demoNow ?? NOW,
    });
    const result = computeRecovery({ base: plan, disruption: disruptionRecord, now: plan.demoNow ?? NOW, idGen: () => testId('p'), options: { timeoutMs: 5000 } });
    const waterId = d.resourceId!;
    const dependentIds = plan.activities.filter((a) => a.resourceIds.includes(waterId)).map((a) => a.id);
    for (const p of result.proposals) {
      for (const id of dependentIds) {
        const activity = p.candidate.activities.find((a) => a.id === id);
        if (activity?.scheduled) expect(activity.scheduled.start).toBeGreaterThanOrEqual(d.unavailableUntil ?? 0);
      }
    }
  });
});
