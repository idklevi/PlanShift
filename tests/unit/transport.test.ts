import { beforeEach, describe, expect, it } from 'vitest';
import { add, at, makePlan, NOW, resetIds } from '../fixtures/build';
import { attentionFor, deriveAttention, primaryAttention, transportFreshness, unansweredTransportAttention } from '../../src/domain/attention';
import {
  catchability,
  crossesLocalDay,
  downstreamImpacts,
  rankAlternatives,
  runsOnWeekday,
  serviceDateContext,
  serviceDayOffset,
  validateSegment,
} from '../../src/domain/transport';
import type { Plan, TransportDetails, TransportLeg } from '../../src/domain/schemas';

function train(overrides: Partial<TransportDetails> = {}): TransportDetails {
  return {
    mode: 'train',
    from: { code: 'ERS', name: 'Ernakulam Junction' },
    to: { code: 'KTYM', name: 'Kottayam' },
    serviceNumber: '12625',
    serviceName: 'Kerala Express',
    serviceStartDate: '2026-12-12',
    scheduledDeparture: at('18:00'),
    scheduledArrival: at('20:30'),
    status: 'scheduled',
    provenance: 'manual',
    ...overrides,
  };
}

function planWithTrain(overrides: Partial<TransportDetails> = {}): { plan: Plan; id: string } {
  const plan = makePlan();
  const a = add(plan, {
    title: '12625 Train: Ernakulam → Kottayam',
    category: 'travel',
    flexibility: 'fixed',
    durationMin: 150,
    scheduled: { start: at('18:00'), end: at('20:30') },
    transport: train(overrides),
  });
  return { plan, id: a.id };
}

const legs: TransportLeg[] = [
  { id: '1', mode: 'train', from: { code: 'ERS', name: 'Ernakulam' }, to: { code: 'AWY', name: 'Aluva' }, scheduledDeparture: at('18:00'), scheduledArrival: at('18:20') },
  { id: '2', mode: 'train', from: { code: 'AWY', name: 'Aluva' }, to: { code: 'KTYM', name: 'Kottayam' }, scheduledDeparture: at('18:25'), scheduledArrival: at('20:30') },
];

beforeEach(() => resetIds());

describe('time-aware attention', () => {
  it('keeps an unanswered journey recoverable after its boarding window and arrival', () => {
    const { plan, id } = planWithTrain({
      scheduledDeparture: at('10:00'),
      scheduledArrival: at('10:30'),
    });
    for (const time of ['10:35', '10:45', '11:30']) {
      const item = unansweredTransportAttention(plan, at(time));
      expect(item?.activityId).toBe(id);
      expect(item?.title).toContain('What happened');
      expect(item?.actions.map((action) => action.label)).toEqual(
        expect.arrayContaining(['I boarded.', 'I missed it.', 'I’m still waiting.', 'It is delayed.', 'Answer later.']),
      );
    }
  });

  it('does not repeat a journey follow-up after an explicit boarding or missed report', () => {
    const { plan } = planWithTrain({ scheduledDeparture: at('10:00'), scheduledArrival: at('10:30') });
    plan.activities[0].checkin = { response: 'boarded', at: at('10:05') };
    expect(unansweredTransportAttention(plan, at('10:35'))).toBeNull();
    plan.activities[0].checkin = { response: 'missed', at: at('10:35') };
    expect(unansweredTransportAttention(plan, at('10:35'))).toBeNull();
  });

  it('does not raise a question hours before departure', () => {
    const { plan } = planWithTrain();
    expect(primaryAttention(plan, NOW)).toBeNull();
  });

  it('asks whether the person is on the way before a train', () => {
    const { plan, id } = planWithTrain();
    const item = attentionFor(plan.activities[0], at('17:10'));
    expect(item?.kind).toBe('transport-board');
    expect(item?.activityId).toBe(id);
    expect(item?.actions.map((a) => a.label)).toContain('I’m on my way.');
  });

  it('advances to a boarding question after an on-my-way check-in', () => {
    const { plan } = planWithTrain();
    plan.activities[0].checkin = { response: 'on-my-way', at: at('17:45') };
    const item = attentionFor(plan.activities[0], at('17:46'));
    expect(item?.title).toBe('Were you able to board your train?');
    expect(item?.actions.some((a) => a.response === 'boarded')).toBe(true);
  });

  it('does not change status from the clock alone after departure', () => {
    const { plan } = planWithTrain();
    const item = attentionFor(plan.activities[0], at('18:30'));
    expect(item?.kind).toBe('transport-catch');
    expect(plan.activities[0].status).toBe('planned');
  });

  it('prioritises a cancellation and offers recovery, not a fabricated alternative', () => {
    const { plan } = planWithTrain({ status: 'cancelled' });
    const item = primaryAttention(plan, at('12:00'));
    expect(item?.kind).toBe('transport-cancelled');
    expect(item?.urgency).toBe(100);
    expect(item?.actions.some((a) => a.kind === 'recovery')).toBe(true);
  });

  it('suppresses a dismissed question and respects a snooze', () => {
    const { plan } = planWithTrain();
    plan.activities[0].checkin = { response: 'waiting', at: at('17:10'), dismissedAt: at('17:10') };
    expect(attentionFor(plan.activities[0], at('17:12'))).toBeNull();
    plan.activities[0].checkin = { response: 'waiting', at: at('17:10'), snoozedUntil: at('17:30') };
    expect(attentionFor(plan.activities[0], at('17:12'))).toBeNull();
  });

  it('raises one generic question for overdue in-progress work', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'Assignment', durationMin: 60, scheduled: { start: at('09:00'), end: at('10:00') } });
    a.status = 'in-progress';
    a.actualStart = at('09:00');
    const item = attentionFor(a, at('10:15'));
    expect(item?.kind).toBe('activity-progress');
    expect(item?.actions.map((x) => x.label)).toContain('I need more time');
    expect(a.status).toBe('in-progress');
  });

  it('never questions completed work', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'Done thing', durationMin: 30, scheduled: { start: at('09:00'), end: at('09:30') } });
    a.status = 'completed';
    a.remainingMin = 0;
    a.actualStart = at('09:00');
    expect(attentionFor(a, at('12:00'))).toBeNull();
  });

  it('returns only the highest-priority item as primary', () => {
    const { plan } = planWithTrain({ status: 'cancelled' });
    const assignment = add(plan, { title: 'Assignment', priority: 'essential', durationMin: 60, scheduled: { start: at('09:00'), end: at('10:00') } });
    assignment.status = 'in-progress';
    assignment.actualStart = at('09:00');
    const all = deriveAttention(plan, at('10:15'));
    expect(all.length).toBe(2);
    expect(primaryAttention(plan, at('10:15'))?.kind).toBe('transport-cancelled');
  });

  it('labels provider freshness and never calls manual data live', () => {
    expect(transportFreshness(train(), NOW).label).toMatch(/Entered by you/);
    expect(transportFreshness(train({ provenance: 'live-provider', fetchedAt: NOW - 10 * 60000 }), NOW).stale).toBe(false);
    expect(transportFreshness(train({ provenance: 'cached-provider', fetchedAt: NOW - 60 * 60000 }), NOW).stale).toBe(true);
  });
});

describe('service dates and segments', () => {
  it('keeps the origin date distinct from an overnight boarding date', () => {
    expect(serviceDayOffset('2026-12-12', '2026-12-13', 'Asia/Kolkata')).toBe(1);
    const ctx = serviceDateContext('2026-12-12', at('23:30'), at('02:00', '2026-12-13'), 'Asia/Kolkata');
    expect(ctx.overnight).toBe(true);
    expect(ctx.offsetDays).toBe(0);
    expect(ctx.valid).toBe(true);
  });

  it('validates station order instead of trusting a search hit', () => {
    expect(validateSegment(legs, 'ERS', 'KTYM').valid).toBe(true);
    expect(validateSegment(legs, 'KTYM', 'ERS').valid).toBe(false);
    expect(validateSegment(legs, 'ERS', 'NDLS').valid).toBe(false);
  });

  it('checks weekly running days', () => {
    expect(runsOnWeekday([], '2026-12-12', 'Asia/Kolkata')).toBe(true);
    expect(runsOnWeekday([6], '2026-12-12', 'Asia/Kolkata')).toBe(true);
    expect(runsOnWeekday([1], '2026-12-12', 'Asia/Kolkata')).toBe(false);
  });

  it('detects a cross-day arrival', () => {
    const plan = makePlan();
    expect(crossesLocalDay(plan, train({ scheduledArrival: at('01:30', '2026-12-13') }))).toBe(true);
    expect(crossesLocalDay(plan, train())).toBe(false);
  });
});

describe('catchability and downstream impact', () => {
  it('classifies comfortable, tight and departed journeys without changing status', () => {
    expect(catchability(train(), at('16:30')).state).toBe('comfortable');
    expect(catchability(train(), at('17:45')).state).toBe('tight');
    expect(catchability(train(), at('17:52')).state).toBe('at-risk');
    expect(catchability(train(), at('18:10')).state).toBe('departed');
    expect(catchability(train({ scheduledDeparture: null }), NOW).state).toBe('unknown');
  });

  it('identifies late and protected downstream commitments', () => {
    const { plan, id } = planWithTrain();
    const late = add(plan, { title: 'Dinner', durationMin: 60, scheduled: { start: at('20:00'), end: at('21:00') } });
    late.dependencyIds = [id];
    const fixed = add(plan, { title: 'Fixed meeting', flexibility: 'fixed', locked: true, durationMin: 30, scheduled: { start: at('20:15'), end: at('20:45') } });
    fixed.dependencyIds = [id];
    plan.activities.find((a) => a.id === id)!.transport!.transferBufferMin = 15;
    const impacts = downstreamImpacts(plan, plan.activities.find((a) => a.id === id)!);
    expect(impacts.find((i) => i.activityId === late.id)?.state).toBe('late');
    expect(impacts.find((i) => i.activityId === fixed.id)?.state).toBe('protected');
  });

  it('does not invent a connection margin when arrival is unknown', () => {
    const { plan, id } = planWithTrain({ scheduledArrival: null });
    const next = add(plan, { title: 'Next', durationMin: 30, scheduled: { start: at('21:00'), end: at('21:30') } });
    next.dependencyIds = [id];
    const impacts = downstreamImpacts(plan, plan.activities.find((a) => a.id === id)!);
    expect(impacts[0].state).toBe('unknown');
    expect(impacts[0].marginMin).toBeNull();
  });
});

describe('alternative ranking', () => {
  const base = {
    provider: 'railradar',
    mode: 'train' as const,
    verified: true,
    provenance: 'live-provider' as const,
  };
  const candidates = [
    { ...base, id: 'early', serviceNumber: '1', departure: at('19:00'), arrival: at('21:00') },
    { ...base, id: 'late', serviceNumber: '2', departure: at('19:30'), arrival: at('22:00') },
    { ...base, id: 'unknown-arrival', serviceNumber: '3', departure: at('19:15'), arrival: null },
    { ...base, id: 'past', serviceNumber: '4', departure: at('17:00'), arrival: at('19:00') },
    { ...base, id: 'cached', serviceNumber: '5', departure: at('18:30'), arrival: at('20:45'), provenance: 'cached-provider' as const },
  ];

  it('excludes past, cached and unknown-arrival services when a deadline is hard', () => {
    const ranked = rankAlternatives(candidates, { now: at('17:30'), mustArriveBy: at('21:30'), boardingBufferMin: 20 });
    expect(ranked.filter((r) => r.feasible).map((r) => r.id)).toEqual(['early']);
    expect(ranked.find((r) => r.id === 'cached')?.feasible).toBe(false);
    expect(ranked.find((r) => r.id === 'unknown-arrival')?.feasible).toBe(false);
  });

  it('can explicitly allow cached data but still labels it', () => {
    const ranked = rankAlternatives(candidates, { now: at('17:30'), mustArriveBy: at('21:30'), allowCached: true });
    expect(ranked.find((r) => r.id === 'cached')?.feasible).toBe(true);
  });
});
