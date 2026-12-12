import { newActivity, blankPlan, type NewActivityInput } from '../../src/domain/factory';
import { DEFAULT_PREFERENCES, type Activity, type Disruption, type Plan } from '../../src/domain/schemas';
import { dayHorizon, wallToEpoch } from '../../src/domain/time';

export const TZ = 'Asia/Kolkata';
export const DATE = '2026-12-12';

let idCounter = 0;
export function resetIds(): void {
  idCounter = 0;
}
export function testId(prefix = 'id'): string {
  idCounter++;
  return `${prefix}-${idCounter}`;
}

export function at(hhmm: string, date = DATE): number {
  const r = wallToEpoch(date, hhmm, TZ);
  if (r.epoch === null) throw new Error(`bad test time ${hhmm}`);
  return r.epoch;
}

/** Fixed "now" at 10:30 local, so tests never depend on wall time. */
export const NOW = at('10:30');

export function makePlan(overrides: Partial<Plan> = {}): Plan {
  const plan = blankPlan(DATE, TZ, dayHorizon(DATE, TZ, '08:00', '18:00'), { ...DEFAULT_PREFERENCES }, NOW);
  plan.id = 'plan-1';
  return { ...plan, ...overrides };
}

export function add(plan: Plan, input: NewActivityInput & { id?: string }): Activity {
  const activity = newActivity(plan, input, NOW, input.id ?? testId('act'));
  plan.activities.push(activity);
  return activity;
}

export function complete(a: Activity, start: number, end: number): Activity {
  a.status = 'completed';
  a.actualStart = start;
  a.actualEnd = end;
  a.remainingMin = 0;
  return a;
}

export function disruption(plan: Plan, partial: Partial<Disruption> & Pick<Disruption, 'kind'>): Disruption {
  return {
    id: testId('dis'),
    planId: plan.id,
    baseRevision: plan.revision,
    affectedIds: [],
    occurredAt: NOW,
    source: 'manual',
    ...partial,
  };
}

/** Fixture A from the specification, built deterministically. */
export function lectureOverrunPlan(): { plan: Plan; lectureId: string; lunchId: string; meetingId: string; assignmentId: string; laptopId: string } {
  const plan = makePlan();
  const laptopId = testId('res');
  plan.resources.push({ id: laptopId, name: 'Laptop', available: true, alternatives: ['Library computer'] });
  const breakfast = add(plan, {
    title: 'Breakfast',
    priority: 'important',
    durationMin: 30,
    scheduled: { start: at('08:00'), end: at('08:30') },
  });
  complete(breakfast, at('08:00'), at('08:30'));
  const lecture = add(plan, {
    title: 'Lecture',
    priority: 'essential',
    flexibility: 'fixed',
    durationMin: 120,
    scheduled: { start: at('09:00'), end: at('11:00') },
  });
  lecture.status = 'in-progress';
  lecture.actualStart = at('09:00');
  const lunch = add(plan, {
    title: 'Lunch',
    category: 'rest',
    priority: 'essential',
    flexibility: 'fixed',
    locked: true,
    durationMin: 45,
    scheduled: { start: at('12:00'), end: at('12:45') },
  });
  const assignment = add(plan, {
    title: 'Assignment',
    priority: 'essential',
    durationMin: 90,
    minDurationMin: 45,
    canShorten: true,
    deadline: at('15:30'),
    scheduled: { start: at('13:00'), end: at('14:30') },
    resourceIds: [laptopId],
  });
  add(plan, {
    title: 'Walk',
    priority: 'optional',
    category: 'health',
    durationMin: 30,
    scheduled: { start: at('15:00'), end: at('15:30') },
  });
  const meeting = add(plan, {
    title: 'Team meeting',
    priority: 'essential',
    flexibility: 'fixed',
    durationMin: 30,
    scheduled: { start: at('16:00'), end: at('16:30') },
  });
  add(plan, {
    title: 'Leave for the station',
    category: 'travel',
    priority: 'important',
    flexibility: 'fixed',
    durationMin: 20,
    scheduled: { start: at('17:20'), end: at('17:40') },
  });
  return { plan, lectureId: lecture.id, lunchId: lunch.id, meetingId: meeting.id, assignmentId: assignment.id, laptopId };
}
