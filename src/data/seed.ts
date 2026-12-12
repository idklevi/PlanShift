import { newActivity, type NewActivityInput } from '../domain/factory';
import type { Activity, Plan, Preferences } from '../domain/schemas';
import { dayHorizon, wallToEpoch } from '../domain/time';

export interface SampleFixture {
  id: string;
  name: string;
  description: string;
  build: (localDate: string, tz: string, now: number, idGen: () => string, prefs: Preferences) => Plan;
}

const DEMO_TZ = 'Asia/Kolkata';

function at(localDate: string, tz: string, hhmm: string): number {
  const r = wallToEpoch(localDate, hhmm, tz);
  if (r.epoch === null) throw new Error(`Bad sample time ${hhmm}`);
  return r.epoch;
}

function planFor(
  localDate: string,
  tz: string,
  now: number,
  idGen: () => string,
  prefs: Preferences,
  label: string,
  activities: NewActivityInput[],
  resources: Plan['resources'] = [],
): Plan {
  const horizon = dayHorizon(localDate, tz, prefs.dayStartLocal, prefs.dayEndLocal);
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
  };
  base.activities = activities.map((a) => newActivity(base, a, now, idGen()));
  return base;
}

function withTimes(localDate: string, tz: string, start: string, end: string) {
  return { start: at(localDate, tz, start), end: at(localDate, tz, end) };
}

/**
 * Sample days are synthetic and labelled. They exist to demonstrate the
 * workflow; the planner runs on arbitrary user input.
 */
export const SAMPLE_FIXTURES: SampleFixture[] = [
  {
    id: 'lecture-overrun',
    name: 'Lecture overrun',
    description: 'A class runs 45 minutes over. Lunch, a meeting and completed breakfast must stay.',
    build: (localDate, tz, now, idGen, prefs) => {
      const laptopId = idGen();
      const classStart = at(localDate, tz, '09:00');
      const classEnd = at(localDate, tz, '11:00');
      const plan = planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Synthetic sample day: lecture overrun',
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
            scheduled: { start: classStart, end: classEnd },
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
      breakfast.actualStart = plan.activities[0].scheduled!.start;
      breakfast.actualEnd = plan.activities[0].scheduled!.end;
      breakfast.remainingMin = 0;
      const lecture = plan.activities[1];
      lecture.status = 'in-progress';
      lecture.actualStart = classStart;
      return plan;
    },
  },
  {
    id: 'household-resource',
    name: 'No water',
    description: 'Washing needs water that is off until 14:00; hanging laundry depends on the wash.',
    build: (localDate, tz, now, idGen, prefs) => {
      const waterId = idGen();
      const washId = idGen();
      const wash: Activity | null = null;
      void wash;
      const plan = planFor(
        localDate,
        tz,
        now,
        idGen,
        prefs,
        'Synthetic sample day: household resource failure',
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
            scheduled: withTimes(localDate, tz, '10:00', '10:45'),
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
      void washId;
      return plan;
    },
  },
  {
    id: 'appointment-cancelled',
    name: 'Appointment cancelled',
    description: 'A 14:00 appointment is cancelled. Free time is allowed to stay free.',
    build: (localDate, tz, now, idGen, prefs) =>
      planFor(localDate, tz, now, idGen, prefs, 'Synthetic sample day: cancelled appointment', [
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
      ]),
  },
  {
    id: 'impossible',
    name: 'Impossible constraints',
    description: 'A reschedule creates two overlapping fixed commitments. The app must not invent a fix.',
    build: (localDate, tz, now, idGen, prefs) =>
      planFor(localDate, tz, now, idGen, prefs, 'Synthetic sample day: impossible constraints', [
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
      ]),
  },
];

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
