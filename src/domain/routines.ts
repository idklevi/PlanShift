import type { Activity, ID, Plan, Resource, Routine, RoutineActivity } from './schemas';
import { LIMITS } from './schemas';
import { detectConflicts } from './validate';

export interface InstantiateResult {
  activities: Activity[];
  resources: Resource[];
  issues: string[];
}

/**
 * Turn a routine template into dated activities with fresh IDs.
 * Dependencies inside the template are remapped; nothing outside is reused.
 */
export function instantiateRoutine(
  routine: Routine,
  plan: Plan,
  now: number,
  idGen: () => string,
): InstantiateResult {
  const issues: string[] = [];
  const idMap = new Map<ID, ID>();
  for (const t of routine.activities) idMap.set(t.id, idGen());
  const resources: Resource[] = [];
  const resourceIdByName = new Map(plan.resources.map((r) => [r.name.toLowerCase(), r.id]));

  const resolveResource = (name: string): ID | null => {
    const key = name.toLowerCase();
    const existing = resourceIdByName.get(key);
    if (existing) return existing;
    if (plan.resources.length + resources.length >= LIMITS.resourcesPerPlan) {
      issues.push(`Resource limit reached; “${name}” was not added.`);
      return null;
    }
    const r: Resource = { id: idGen(), name, available: true, alternatives: [] };
    resources.push(r);
    resourceIdByName.set(key, r.id);
    return r.id;
  };

  const activities: Activity[] = routine.activities.map((t) => {
    const resourceIds = t.resourceNames.map(resolveResource).filter((x): x is ID => x !== null);
    return {
      id: idMap.get(t.id)!,
      planId: plan.id,
      title: t.title,
      notes: t.notes,
      category: t.category,
      status: 'planned',
      priority: t.priority,
      flexibility: t.flexibility,
      locked: t.locked,
      preferredStart: t.startOffsetMin !== null ? plan.horizon.start + t.startOffsetMin * 60000 : null,
      scheduled: t.startOffsetMin !== null ? { start: plan.horizon.start + t.startOffsetMin * 60000, end: plan.horizon.start + (t.startOffsetMin + t.durationMin) * 60000 } : null,
      durationMin: t.durationMin,
      minDurationMin: t.minDurationMin,
      remainingMin: t.durationMin,
      earliestStart: null,
      deadline: null,
      allowedWindows: [],
      canShorten: t.canShorten,
      canSplit: false,
      minChunkMin: Math.min(15, t.durationMin),
      dependencyIds: t.dependencyIds.map((d) => idMap.get(d)).filter((x): x is ID => Boolean(x)),
      resourceIds,
      alternatives: [],
      bufferBeforeMin: t.bufferBeforeMin,
      bufferAfterMin: t.bufferAfterMin,
      actualStart: null,
      actualEnd: null,
      blocks: [],
      source: 'routine',
      templateId: routine.id,
      createdAt: now,
      updatedAt: now,
    };
  });

  // Conflicts with existing activities and inside the routine.
  const probe: Plan = {
    ...plan,
    activities: [...plan.activities, ...activities],
    resources: [...plan.resources, ...resources],
  };
  for (const c of detectConflicts(probe)) {
    issues.push(`${c.message} You can still add the routine and adjust times.`);
  }
  return { activities, resources, issues };
}

export function routineFromPlan(plan: Plan, name: string, activityIds: ID[], now: number, idGen: () => string): Routine {
  const chosen = plan.activities.filter((a) => activityIds.includes(a.id));
  const used = new Set(chosen.map((a) => a.id));
  const idMap = new Map<ID, ID>();
  for (const a of chosen) idMap.set(a.id, idGen());
  const resourceName = new Map(plan.resources.map((r) => [r.id, r.name]));
  const activities: RoutineActivity[] = chosen.map((a) => ({
    id: idMap.get(a.id)!,
    title: a.title,
    notes: a.notes,
    category: a.category,
    priority: a.priority,
    flexibility: a.flexibility,
    locked: a.locked,
    durationMin: a.durationMin,
    minDurationMin: a.minDurationMin,
    canShorten: a.canShorten,
    dependencyIds: a.dependencyIds.filter((d) => used.has(d)).map((d) => idMap.get(d)!),
    resourceNames: a.resourceIds.map((r) => resourceName.get(r)).filter((x): x is string => Boolean(x)),
    bufferBeforeMin: a.bufferBeforeMin,
    bufferAfterMin: a.bufferAfterMin,
    startOffsetMin: a.scheduled ? Math.max(0, Math.round((a.scheduled.start - plan.horizon.start) / 60000)) : null,
  }));
  return { id: idGen(), name, description: '', activities, createdAt: now, updatedAt: now };
}

export const SAMPLE_ROUTINES: Array<Pick<Routine, 'name' | 'description'>> = [
  { name: 'Morning routine', description: 'A simple start to the day. Edit or delete it.' },
  { name: 'Study block', description: 'A focused work session with a break.' },
  { name: 'Trip out', description: 'Leave, travel, do the errand, come back.' },
];
