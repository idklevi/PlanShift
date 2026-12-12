import type { Activity, Disruption, DisruptionKind, ID, Plan } from './schemas';
import { DisruptionSchema } from './schemas';

export interface DisruptionCheck {
  ok: boolean;
  errors: string[];
}

const TARGET_REQUIRED: DisruptionKind[] = [
  'missed',
  'cancelled',
  'rescheduled',
  'overrun',
  'interrupted',
  'delay',
  'location-change',
];

/** Semantic checks for a structured disruption before planning. */
export function validateDisruption(plan: Plan, disruption: Disruption): DisruptionCheck {
  const errors: string[] = [];
  const parsed = DisruptionSchema.safeParse(disruption);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.') || 'report'}: ${i.message}`) };
  }
  if (disruption.planId !== plan.id) errors.push('This report belongs to a different day.');
  if (disruption.baseRevision !== plan.revision) errors.push('The plan changed since this report was prepared. Please try again.');
  const byId = new Map(plan.activities.map((a) => [a.id, a]));

  if (TARGET_REQUIRED.includes(disruption.kind) && disruption.affectedIds.length === 0) {
    errors.push('Choose the activity this change affects.');
  }
  for (const id of disruption.affectedIds) {
    const a = byId.get(id);
    if (!a) {
      errors.push('The activity you chose no longer exists.');
    } else if (a.status === 'cancelled' || a.status === 'skipped') {
      errors.push(`“${a.title}” is already ${a.status}. Choose another activity.`);
    } else if (a.status === 'completed') {
      errors.push(`“${a.title}” is already completed. Completed work is kept as it is.`);
    }
  }
  if (disruption.kind === 'delay') {
    if (!disruption.durationUnknown && (disruption.delayMin === undefined || disruption.delayMin <= 0)) {
      errors.push('Enter how many minutes late, or say that you do not know yet.');
    }
  }
  if (disruption.kind === 'rescheduled') {
    if (!disruption.newInterval) errors.push('Enter the new start and end time.');
  }
  if (disruption.kind === 'overrun') {
    if (!disruption.durationUnknown && (disruption.delayMin === undefined || disruption.delayMin <= 0)) {
      errors.push('Enter how many minutes over, or say that you do not know yet.');
    }
  }
  if (disruption.kind === 'interrupted') {
    if (disruption.replacementDurationMin === undefined) errors.push('Enter how much time is still needed.');
  }
  if (disruption.kind === 'resource-unavailable') {
    if (!disruption.resourceId) errors.push('Choose the resource that is unavailable.');
    else if (!plan.resources.some((r) => r.id === disruption.resourceId)) errors.push('That resource is not part of this plan.');
  }
  if (disruption.kind === 'new-commitment') {
    if (!disruption.newActivity) {
      errors.push('Enter the new commitment.');
    } else {
      const na = disruption.newActivity;
      if (na.planId !== plan.id) errors.push('The new commitment is attached to the wrong plan.');
      if (byId.has(na.id)) errors.push('The new commitment uses an existing activity ID.');
      if (na.scheduled && (na.scheduled.start < plan.horizon.start || na.scheduled.end > plan.horizon.end)) {
        errors.push('The new commitment falls outside this day.');
      }
    }
  }
  if (disruption.kind === 'reduced-capacity') {
    if (disruption.capacityEnd === undefined) errors.push('Choose when you want to stop today.');
    else if (disruption.capacityEnd <= disruption.occurredAt) errors.push('The stop time must be later than now.');
  }
  if (disruption.kind === 'location-change') {
    if (!disruption.newLocationId) errors.push('Enter the new place.');
  }
  if (disruption.kind === 'other' && disruption.affectedIds.length === 0) {
    errors.push('Choose the activity that changed, or describe it.');
  }
  return { ok: errors.length === 0, errors };
}

/** Deep clone a plan so planning never mutates the stored revision. */
export function clonePlan(plan: Plan): Plan {
  return structuredClone(plan);
}

export function cloneActivity(a: Activity): Activity {
  return structuredClone(a);
}

export interface ApplyResult {
  working: Plan;
  /** Activities whose planned times changed because of the report. */
  changedIds: Set<ID>;
  capacityEnd: number | null;
}

/**
 * Apply a validated disruption to a working copy of the plan. This only
 * encodes the user's explicit report; it never silently resolves conflicts.
 */
export function applyDisruption(plan: Plan, disruption: Disruption, now: number): ApplyResult {
  const working = clonePlan(plan);
  const changedIds = new Set<ID>();
  const byId = new Map(working.activities.map((a) => [a.id, a]));
  let capacityEnd: number | null = null;

  const targets = disruption.affectedIds.map((id) => byId.get(id)).filter((a): a is Activity => Boolean(a));

  switch (disruption.kind) {
    case 'missed': {
      for (const a of targets) {
        a.status = 'skipped';
        changedIds.add(a.id);
      }
      break;
    }
    case 'cancelled': {
      for (const a of targets) {
        a.status = 'cancelled';
        changedIds.add(a.id);
      }
      break;
    }
    case 'delay': {
      const delay = (disruption.delayMin ?? 0) * 60000;
      for (const a of targets) {
        if (a.status === 'in-progress') {
          if (a.scheduled) a.scheduled = { start: a.scheduled.start, end: a.scheduled.end + delay };
          else if (a.actualStart !== null) a.scheduled = { start: a.actualStart, end: now + delay };
        } else if (a.scheduled) {
          a.scheduled = { start: a.scheduled.start + delay, end: a.scheduled.end + delay };
        } else {
          a.scheduled = { start: now + delay, end: now + delay + a.remainingMin * 60000 };
        }
        changedIds.add(a.id);
      }
      break;
    }
    case 'overrun': {
      const extra = (disruption.delayMin ?? 0) * 60000;
      for (const a of targets) {
        const start = a.actualStart ?? a.scheduled?.start ?? now;
        const end = (a.scheduled?.end ?? start + a.remainingMin * 60000) + extra;
        a.scheduled = { start, end };
        changedIds.add(a.id);
      }
      break;
    }
    case 'rescheduled': {
      if (disruption.newInterval) {
        for (const a of targets) {
          a.scheduled = { ...disruption.newInterval };
          changedIds.add(a.id);
        }
      }
      break;
    }
    case 'interrupted': {
      for (const a of targets) {
        const start = a.actualStart ?? a.scheduled?.start ?? now;
        const elapsed = Math.max(0, Math.round((now - start) / 60000));
        const remaining = disruption.replacementDurationMin ?? Math.max(0, a.remainingMin - elapsed);
        a.remainingMin = remaining;
        a.status = 'planned';
        a.scheduled = { start, end: now };
        changedIds.add(a.id);
      }
      break;
    }
    case 'resource-unavailable': {
      const r = working.resources.find((x) => x.id === disruption.resourceId);
      if (r) {
        r.available = false;
        r.unavailableUntil = disruption.unavailableUntil ?? null;
        for (const a of working.activities) {
          if (a.resourceIds.includes(r.id)) changedIds.add(a.id);
        }
      }
      break;
    }
    case 'new-commitment': {
      if (disruption.newActivity) {
        const added = cloneActivity(disruption.newActivity);
        added.planId = working.id;
        working.activities.push(added);
        changedIds.add(added.id);
      }
      break;
    }
    case 'reduced-capacity': {
      capacityEnd = disruption.capacityEnd ?? now;
      break;
    }
    case 'location-change': {
      for (const a of targets) {
        if (disruption.newLocationId) a.locationId = disruption.newLocationId;
        changedIds.add(a.id);
      }
      break;
    }
    case 'other':
      break;
  }

  working.updatedAt = now;
  return { working, changedIds, capacityEnd };
}

export const DISRUPTION_LABELS: Record<DisruptionKind, string> = {
  missed: 'I missed something',
  delay: 'I am running late',
  cancelled: 'Something was cancelled',
  rescheduled: 'Something moved to a new time',
  overrun: 'Something is taking longer',
  'resource-unavailable': "I can't use something I need",
  'new-commitment': 'Something new came up',
  'reduced-capacity': 'I need a lighter day',
  'location-change': 'The place changed',
  interrupted: 'I had to stop part-way',
  other: 'Something else changed',
};
