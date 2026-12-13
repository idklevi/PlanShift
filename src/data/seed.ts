import { newActivity, type NewActivityInput } from '../domain/factory';
import type { Activity, DisruptionKind, Plan, Preferences } from '../domain/schemas';
import { dayHorizon, wallToEpoch } from '../domain/time';
import type { TrainService } from '../integrations/transport';

/** A report the example starts from, expressed against the built plan. */
export interface SampleDisruption {
  kind: DisruptionKind;
  targetTitle?: string;
  delayMin?: number;
  durationUnknown?: boolean;
  resourceName?: string;
  /** Local wall time when the resource returns, e.g. "14:00". */
  unavailableUntilLocal?: string;
  availabilityUnknown?: boolean;
}

export interface SampleFixture {
  id: string;
  name: string;
  description: string;
  /** Short, concrete outcome shown before the example starts. */
  outcomeHint: string;
  /** Surface the clearest teaching examples first in the picker. */
  featured?: boolean;
  /** Lower ranks appear before other featured examples. */
  featuredRank?: number;
  /** The fixed example clock, in local wall time. */
  simulatedTime: string;
  disruption: SampleDisruption;
  build: (localDate: string, tz: string, now: number, idGen: () => string, prefs: Preferences) => Plan;
}

const DEMO_TZ = 'Asia/Kolkata';

function at(localDate: string, tz: string, hhmm: string): number {
  const r = wallToEpoch(localDate, hhmm, tz);
  if (r.epoch === null) throw new Error(`Bad sample time ${hhmm}`);
  return r.epoch;
}

function withTimes(localDate: string, tz: string, start: string, end: string) {
  return { start: at(localDate, tz, start), end: at(localDate, tz, end) };
}

function planFor(
  localDate: string,
  tz: string,
  now: number,
  idGen: () => string,
  prefs: Preferences,
  label: string,
  scenario: string,
  simulatedTime: string,
  activities: NewActivityInput[],
  resources: Plan['resources'] = [],
): Plan {
  const horizon = dayHorizon(localDate, tz, prefs.dayStartLocal, prefs.dayEndLocal);
  const demoNow = at(localDate, tz, simulatedTime);
  const base: Plan = {
    id: idGen(),
    localDate,
    timeZone: tz,
    horizon,
    revision: 0,
    activities: [],
    resources,
    preferences: prefs,
    createdAt: now,
    updatedAt: now,
    synthetic: true,
    syntheticLabel: label,
    demoNow,
    demoScenario: scenario,
  };
  base.activities = activities.map((a) => newActivity(base, a, now, idGen()));
  return base;
}

/**
 * Sample days are synthetic and labelled. They run on their own fixed clock so
 * an in-progress example is never contradicted by the real time of day. The
 * clock never affects ordinary plans, and every result still comes from the
 * real deterministic planner.
 */
export const SAMPLE_FIXTURES: SampleFixture[] = [
  {
    id: 'lecture-overrun',
    name: 'Lecture runs 45 minutes over',
    description: 'A 9:00 lecture is still going at 11:15. Lunch and a fixed meeting must stay.',
    outcomeHint: 'The lecture ends at 11:45. Lunch stays at 12:00.',
    simulatedTime: '11:15',
    disruption: { kind: 'overrun', targetTitle: 'Lecture', delayMin: 45 },
    build: (localDate, tz, now, idGen, prefs) => {
      const laptopId = idGen();
      const classStart = at(localDate, tz, '09:00');
      const plan = planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Example day: lecture overrun',
        'lecture-overrun',
        '11:15',
        [
          {
            title: 'Breakfast',
            category: 'personal',
            priority: 'important',
            flexibility: 'flexible',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '08:00', '08:30'),
          },
          {
            title: 'Lecture',
            category: 'study',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 120,
            scheduled: { start: classStart, end: at(localDate, tz, '11:00') },
          },
          {
            title: 'Lunch',
            category: 'rest',
            priority: 'essential',
            flexibility: 'fixed',
            locked: true,
            durationMin: 45,
            scheduled: withTimes(localDate, tz, '12:00', '12:45'),
          },
          {
            title: 'Assignment',
            category: 'study',
            priority: 'essential',
            flexibility: 'flexible',
            durationMin: 90,
            minDurationMin: 45,
            canShorten: true,
            deadline: at(localDate, tz, '15:30'),
            scheduled: withTimes(localDate, tz, '13:00', '14:30'),
            resourceIds: [laptopId],
          },
          {
            title: 'Walk',
            category: 'health',
            priority: 'optional',
            flexibility: 'flexible',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '15:00', '15:30'),
          },
          {
            title: 'Team meeting',
            category: 'work',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '16:00', '16:30'),
          },
          {
            title: 'Leave for the station',
            category: 'travel',
            priority: 'important',
            flexibility: 'fixed',
            durationMin: 20,
            scheduled: withTimes(localDate, tz, '17:20', '17:40'),
          },
        ],
        [{ id: laptopId, name: 'Laptop', available: true, alternatives: ['Library computer'] }],
      );
      const breakfast = plan.activities[0];
      breakfast.status = 'completed';
      breakfast.actualStart = breakfast.scheduled!.start;
      breakfast.actualEnd = breakfast.scheduled!.end;
      breakfast.remainingMin = 0;
      const lecture = plan.activities[1];
      lecture.status = 'in-progress';
      lecture.actualStart = classStart;
      return plan;
    },
  },
  {
    id: 'lecture-knock-on',
    name: 'Lecture overrun moves two things',
    description: 'A lecture runs 45 minutes over and pushes a flexible assignment and a walk, while lunch and a meeting stay fixed.',
    outcomeHint: 'The assignment moves after lunch. Lunch and the 4:00 meeting stay put.',
    simulatedTime: '11:00',
    disruption: { kind: 'overrun', targetTitle: 'Lecture', delayMin: 45 },
    build: (localDate, tz, now, idGen, prefs) => {
      const classStart = at(localDate, tz, '09:00');
      const plan = planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Example day: lecture overrun with knock-on changes',
        'lecture-knock-on',
        '11:00',
        [
          {
            title: 'Lecture',
            category: 'study',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 105,
            scheduled: { start: classStart, end: at(localDate, tz, '10:45') },
          },
          {
            title: 'Assignment',
            category: 'study',
            priority: 'essential',
            flexibility: 'flexible',
            durationMin: 60,
            minDurationMin: 30,
            canShorten: true,
            deadline: at(localDate, tz, '15:00'),
            scheduled: withTimes(localDate, tz, '11:00', '12:00'),
          },
          {
            title: 'Lunch',
            category: 'rest',
            priority: 'essential',
            flexibility: 'fixed',
            locked: true,
            durationMin: 45,
            scheduled: withTimes(localDate, tz, '12:00', '12:45'),
          },
          {
            title: 'Walk',
            category: 'health',
            priority: 'optional',
            flexibility: 'flexible',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '12:45', '13:15'),
          },
          {
            title: 'Team meeting',
            category: 'work',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '16:00', '16:30'),
          },
        ],
      );
      const lecture = plan.activities[0];
      lecture.status = 'in-progress';
      lecture.actualStart = classStart;
      return plan;
    },
  },
  {
    id: 'household-resource',
    name: 'Water is off until 2:00 PM',
    description: 'Washing clothes needs water. Hanging laundry depends on the wash; lunch is protected.',
    outcomeHint: 'Wash starts after 2:00 PM, then laundry. Lunch stays at 1:00 PM.',
    simulatedTime: '10:15',
    disruption: {
      kind: 'resource-unavailable',
      resourceName: 'Water supply',
      unavailableUntilLocal: '14:00',
    },
    build: (localDate, tz, now, idGen, prefs) => {
      const waterId = idGen();
      const plan = planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Example day: water unavailable until 2:00 PM',
        'household-resource',
        '10:15',
        [
          {
            title: 'Wash clothes',
            category: 'personal',
            priority: 'important',
            flexibility: 'flexible',
            durationMin: 60,
            scheduled: withTimes(localDate, tz, '10:00', '11:00'),
            resourceIds: [waterId],
          },
          {
            title: 'Hang laundry',
            category: 'personal',
            priority: 'important',
            flexibility: 'flexible',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '11:00', '11:30'),
          },
          {
            title: 'Call friend',
            category: 'social',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '11:30', '12:00'),
          },
          {
            title: 'Organise desk',
            category: 'personal',
            priority: 'optional',
            flexibility: 'flexible',
            durationMin: 45,
            scheduled: withTimes(localDate, tz, '09:00', '09:45'),
          },
          {
            title: 'Lunch',
            category: 'rest',
            priority: 'essential',
            flexibility: 'fixed',
            locked: true,
            durationMin: 45,
            scheduled: withTimes(localDate, tz, '13:00', '13:45'),
          },
        ],
        [{ id: waterId, name: 'Water supply', available: true, alternatives: [] }],
      );
      plan.activities[1].dependencyIds = [plan.activities[0].id];
      return plan;
    },
  },
  {
    id: 'resource-unknown',
    name: 'Water is off, return time unknown',
    description: 'Water is unavailable and nobody knows when it returns. PlanShift must not invent a time.',
    outcomeHint: 'Washing stays unresolved. Everything that does not need water can stay.',
    simulatedTime: '10:15',
    disruption: {
      kind: 'resource-unavailable',
      resourceName: 'Water supply',
      availabilityUnknown: true,
    },
    build: (localDate, tz, now, idGen, prefs) => {
      const waterId = idGen();
      const plan = planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Example day: water unavailable, return time unknown',
        'resource-unknown',
        '10:15',
        [
          {
            title: 'Wash clothes',
            category: 'personal',
            priority: 'important',
            flexibility: 'flexible',
            durationMin: 60,
            scheduled: withTimes(localDate, tz, '10:00', '11:00'),
            resourceIds: [waterId],
          },
          {
            title: 'Hang laundry',
            category: 'personal',
            priority: 'important',
            flexibility: 'flexible',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '11:00', '11:30'),
          },
          {
            title: 'Read a chapter',
            category: 'study',
            priority: 'important',
            flexibility: 'flexible',
            durationMin: 40,
            scheduled: withTimes(localDate, tz, '11:30', '12:10'),
          },
          {
            title: 'Lunch',
            category: 'rest',
            priority: 'essential',
            flexibility: 'fixed',
            locked: true,
            durationMin: 45,
            scheduled: withTimes(localDate, tz, '13:00', '13:45'),
          },
        ],
        [{ id: waterId, name: 'Water supply', available: true, alternatives: [] }],
      );
      plan.activities[1].dependencyIds = [plan.activities[0].id];
      return plan;
    },
  },
  {
    id: 'appointment-cancelled',
    name: 'Appointment is cancelled',
    description: 'A 2:00 PM appointment is cancelled. The free hour is allowed to stay free.',
    outcomeHint: 'The 2:00 PM hour becomes free. Nothing else is rearranged.',
    simulatedTime: '13:30',
    disruption: { kind: 'cancelled', targetTitle: 'Doctor appointment' },
    build: (localDate, tz, now, idGen, prefs) =>
      planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Example day: cancelled appointment',
        'appointment-cancelled',
        '13:30',
        [
          {
            title: 'Doctor appointment',
            category: 'health',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 60,
            scheduled: withTimes(localDate, tz, '14:00', '15:00'),
          },
          {
            title: 'Protected rest',
            category: 'rest',
            priority: 'essential',
            flexibility: 'fixed',
            locked: true,
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '15:00', '15:30'),
          },
          {
            title: 'Errands',
            category: 'personal',
            priority: 'optional',
            flexibility: 'flexible',
            durationMin: 60,
            scheduled: withTimes(localDate, tz, '16:00', '17:00'),
          },
        ],
      ),
  },
  {
    id: 'impossible',
    name: 'Two fixed commitments overlap',
    description: 'A rescheduled appointment lands on top of a client meeting. PlanShift must not invent a fix.',
    outcomeHint: 'The overlap is shown clearly. You choose what to change, or record it as it is.',
    featured: true,
    featuredRank: 2,
    simulatedTime: '13:45',
    disruption: { kind: 'rescheduled', targetTitle: 'Doctor appointment' },
    build: (localDate, tz, now, idGen, prefs) =>
      planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Example day: two fixed commitments overlap',
        'impossible',
        '13:45',
        [
          {
            title: 'Client meeting',
            category: 'work',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 60,
            scheduled: withTimes(localDate, tz, '14:00', '15:00'),
          },
          {
            title: 'Doctor appointment',
            category: 'health',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 60,
            scheduled: withTimes(localDate, tz, '14:30', '15:30'),
          },
          {
            title: 'Evening walk',
            category: 'health',
            priority: 'optional',
            flexibility: 'flexible',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '17:00', '17:30'),
          },
        ],
      ),
  },
  {
    id: 'meeting-school-pickup',
    name: 'Prep runs over into school pickup',
    description: 'A 3:00 PM presentation prep block runs 25 minutes over and collides with the 3:30 PM school pickup.',
    outcomeHint: 'The pickup stays at 3:30. PlanShift moves the flexible prep after it and keeps dinner unchanged.',
    featured: true,
    featuredRank: 1,
    simulatedTime: '15:35',
    disruption: { kind: 'overrun', targetTitle: 'Prepare slides', delayMin: 25 },
    build: (localDate, tz, now, idGen, prefs) =>
      planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Example day: meeting overruns into school pickup',
        'meeting-school-pickup',
        '15:35',
        [
          {
            title: 'Client call',
            category: 'work',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 60,
            scheduled: withTimes(localDate, tz, '14:00', '15:00'),
          },
          {
            title: 'Prepare slides',
            category: 'work',
            priority: 'important',
            flexibility: 'flexible',
            durationMin: 30,
            scheduled: withTimes(localDate, tz, '15:00', '15:30'),
          },
          {
            title: 'School pickup',
            category: 'social',
            priority: 'essential',
            flexibility: 'fixed',
            locked: true,
            durationMin: 20,
            scheduled: withTimes(localDate, tz, '15:30', '15:50'),
          },
          {
            title: 'Dinner',
            category: 'rest',
            priority: 'essential',
            flexibility: 'fixed',
            locked: true,
            durationMin: 45,
            scheduled: withTimes(localDate, tz, '19:00', '19:45'),
          },
        ],
      ),
  },
  {
    id: 'train-missed-preloaded',
    name: 'Missed train, replacement preloaded',
    description: 'You miss the 12625 Kerala Express. A later 16629 Malabar Express is already loaded as an example replacement; no network lookup is needed.',
    outcomeHint: 'Review the preloaded replacement. The 19:00 dinner stays fixed, and nothing changes until you approve it.',
    featured: true,
    featuredRank: 0,
    simulatedTime: '16:40',
    disruption: { kind: 'missed', targetTitle: '12625 Train: Ernakulam → Kottayam' },
    build: (localDate, tz, now, idGen, prefs) => {
      const plan = planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Example day: missed train with a preloaded replacement',
        'train-missed-preloaded',
        '16:40',
        [
          {
            title: '12625 Train: Ernakulam → Kottayam',
            category: 'travel',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 120,
            scheduled: withTimes(localDate, tz, '16:30', '18:30'),
            transport: {
              mode: 'train',
              from: { code: 'ERS', name: 'Ernakulam Junction' },
              to: { code: 'KTYM', name: 'Kottayam' },
              serviceNumber: '12625',
              serviceName: 'Kerala Express',
              serviceStartDate: localDate,
              scheduledDeparture: at(localDate, tz, '16:30'),
              scheduledArrival: at(localDate, tz, '18:30'),
              status: 'scheduled',
              reservation: { status: 'confirmed', coach: 'S4', seat: '32' },
              provenance: 'synthetic',
              boardingBufferMin: 30,
              transferBufferMin: 15,
            },
          },
          {
            title: 'Dinner with family',
            category: 'social',
            priority: 'essential',
            flexibility: 'fixed',
            locked: true,
            durationMin: 60,
            scheduled: withTimes(localDate, tz, '19:00', '20:00'),
          },
        ],
      );
      const train = plan.activities[0];
      const dinner = plan.activities[1];
      train.transportDownstreamIds = [dinner.id];
      dinner.dependencyIds = [train.id];
      return plan;
    },
  },
  {
    id: 'train-delay',
    name: 'Train delayed before boarding',
    description: 'A reported 25-minute train delay leaves a fixed dinner connection too tight. A 16629 Malabar Express replacement is preloaded as an example; no network lookup is needed.',
    outcomeHint: 'The check-in flags the fixed connection and shows a preloaded replacement. Nothing moves until you approve it.',
    simulatedTime: '16:00',
    disruption: { kind: 'delay', targetTitle: '12625 Train: Ernakulam → Kottayam', delayMin: 25 },
    build: (localDate, tz, now, idGen, prefs) => {
      const plan = planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Example day: train delay',
        'train-delay',
        '16:00',
        [
          {
            title: '12625 Train: Ernakulam → Kottayam',
            category: 'travel',
            priority: 'essential',
            flexibility: 'fixed',
            durationMin: 120,
            scheduled: withTimes(localDate, tz, '16:30', '18:30'),
            transport: {
              mode: 'train',
              from: { code: 'ERS', name: 'Ernakulam Junction' },
              to: { code: 'KTYM', name: 'Kottayam' },
              serviceNumber: '12625',
              serviceName: 'Kerala Express',
              serviceStartDate: localDate,
              scheduledDeparture: at(localDate, tz, '16:30'),
              scheduledArrival: at(localDate, tz, '18:30'),
              expectedDeparture: at(localDate, tz, '16:55'),
              expectedArrival: at(localDate, tz, '18:55'),
              status: 'delayed',
              delayMin: 25,
              reservation: { status: 'confirmed', coach: 'S4', seat: '32' },
              provenance: 'synthetic',
              boardingBufferMin: 30,
              transferBufferMin: 15,
            },
          },
          {
            title: 'Dinner with family',
            category: 'social',
            priority: 'essential',
            flexibility: 'fixed',
            locked: true,
            durationMin: 60,
            scheduled: withTimes(localDate, tz, '19:00', '20:00'),
          },
        ],
      );
      const train = plan.activities[0];
      const dinner = plan.activities[1];
      train.transportDownstreamIds = [dinner.id];
      dinner.dependencyIds = [train.id];
      return plan;
    },
  },
];

/**
 * Preloaded demonstration data for the missed-train example. This is
 * deliberately synthetic and never presented as a live provider response.
 */
export function sampleRailAlternatives(plan: Plan): TrainService[] {
  if (plan.demoScenario !== 'train-missed-preloaded' && plan.demoScenario !== 'train-delay') return [];
  const delayed = plan.demoScenario === 'train-delay';
  const departure = at(plan.localDate, plan.timeZone, delayed ? '16:45' : '17:30');
  const arrival = at(plan.localDate, plan.timeZone, delayed ? '18:20' : '18:30');
  return [
    {
      id: `example-16629-${plan.localDate}`,
      provider: 'PlanShift example',
      mode: 'train',
      serviceNumber: '16629',
      serviceName: 'Malabar Express',
      runDays: ['daily'],
      from: { code: 'ERS', name: 'Ernakulam Junction' },
      to: { code: 'KTYM', name: 'Kottayam' },
      boardingDate: plan.localDate,
      serviceStartDate: plan.localDate,
      departure: new Date(departure).toISOString(),
      arrival: new Date(arrival).toISOString(),
      durationMin: 60,
      distanceKm: null,
      verified: false,
      provenance: 'cached-provider',
      feasible: true,
      serviceOriginDateConfirmed: true,
      dataQuality: 'schedule',
    },
  ];
}

export function buildSample(
  fixtureId: string,
  localDate: string,
  now: number,
  idGen: () => string,
  prefs: Preferences,
  tz = DEMO_TZ,
): Plan {
  const fixture = SAMPLE_FIXTURES.find((f) => f.id === fixtureId);
  if (!fixture) throw new Error('Unknown sample day');
  return fixture.build(localDate, tz, now, idGen, prefs);
}

/** Resolve a fixture's report against the plan it just built. */
export function sampleDisruptionFor(fixture: SampleFixture, plan: Plan): {
  kind: DisruptionKind;
  affectedIds: string[];
  delayMin?: number;
  durationUnknown?: boolean;
  resourceId?: string;
  unavailableUntil?: number;
  availabilityUnknown?: boolean;
  newInterval?: { start: number; end: number };
} | null {
  const d = fixture.disruption;
  const target = d.targetTitle ? plan.activities.find((a) => a.title === d.targetTitle) : undefined;
  if (d.targetTitle && !target) return null;
  if (fixture.id === 'impossible') {
    const appointment = plan.activities.find((a) => a.title === 'Doctor appointment');
    const client = plan.activities.find((a) => a.title === 'Client meeting');
    if (!appointment || !client) return null;
    return {
      kind: 'rescheduled',
      affectedIds: [appointment.id],
      newInterval: { start: client.scheduled!.start + 30 * 60000, end: client.scheduled!.end + 30 * 60000 },
    };
  }
  const resource = d.resourceName ? plan.resources.find((r) => r.name === d.resourceName) : undefined;
  if (d.resourceName && !resource) return null;
  return {
    kind: d.kind,
    affectedIds: target ? [target.id] : [],
    delayMin: d.delayMin,
    durationUnknown: d.durationUnknown,
    resourceId: resource?.id,
    unavailableUntil: d.unavailableUntilLocal
      ? wallToEpoch(plan.localDate, d.unavailableUntilLocal, plan.timeZone).epoch ?? undefined
      : undefined,
    availabilityUnknown: d.availabilityUnknown,
  };
}
