import type { Activity, Category, ID, Interval, Plan, Priority, TransportDetails } from './schemas';
import { canonicalizeTransportIdentity } from './trainIdentity';

export interface NewActivityInput {
  title: string;
  notes?: string;
  category?: Category;
  priority?: Priority;
  flexibility?: Activity['flexibility'];
  durationMin?: number;
  minDurationMin?: number;
  canShorten?: boolean;
  scheduled?: Interval | null;
  preferredStart?: number | null;
  earliestStart?: number | null;
  deadline?: number | null;
  allowedWindows?: Interval[];
  locked?: boolean;
  bufferBeforeMin?: number;
  bufferAfterMin?: number;
  dependencyIds?: ID[];
  resourceIds?: ID[];
  locationId?: string | null;
  source?: Activity['source'];
  transport?: TransportDetails;
  transportDownstreamIds?: ID[];
}

export function newActivity(plan: Plan, input: NewActivityInput, now: number, id: ID): Activity {
  const duration = Math.max(1, Math.round(input.durationMin ?? 30));
  const transport = input.transport ? canonicalizeTransportIdentity(input.transport) : undefined;
  return {
    id,
    planId: plan.id,
    title: input.title.trim().slice(0, 120),
    notes: (input.notes ?? '').slice(0, 2000),
    category: input.category ?? 'personal',
    status: 'planned',
    priority: input.priority ?? 'important',
    flexibility: input.flexibility ?? 'flexible',
    locked: input.locked ?? false,
    preferredStart: input.preferredStart ?? input.scheduled?.start ?? null,
    scheduled: input.scheduled ?? null,
    durationMin: duration,
    minDurationMin: Math.min(duration, input.minDurationMin ?? 0),
    remainingMin: duration,
    earliestStart: input.earliestStart ?? null,
    deadline: input.deadline ?? null,
    allowedWindows: input.allowedWindows ?? [],
    canShorten: input.canShorten ?? false,
    canSplit: false,
    minChunkMin: Math.min(15, duration),
    dependencyIds: input.dependencyIds ?? [],
    resourceIds: input.resourceIds ?? [],
    alternatives: [],
    locationId: input.locationId ?? null,
    bufferBeforeMin: input.bufferBeforeMin ?? 0,
    bufferAfterMin: input.bufferAfterMin ?? 0,
    actualStart: null,
    actualEnd: null,
    blocks: [],
    source: input.source ?? 'manual',
    ...(transport ? { transport } : {}),
    ...(input.transportDownstreamIds?.length ? { transportDownstreamIds: input.transportDownstreamIds } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

/** Empty plan for a day; the database assigns the final ID. */
export function blankPlan(localDate: string, timeZone: string, horizon: Interval, preferences: Plan['preferences'], now: number): Plan {
  return {
    id: 'pending',
    localDate,
    timeZone,
    horizon,
    revision: 0,
    activities: [],
    resources: [],
    preferences,
    createdAt: now,
    updatedAt: now,
  };
}
