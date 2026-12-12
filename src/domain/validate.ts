import { findDependencyCycle } from './dependencies';
import { PlanSchema, type Activity, type Disruption, type ID, type Interval, type Plan } from './schemas';
import { freeGaps, mergeIntervals, overlaps } from './time';

export interface ValidationIssue {
  code: string;
  message: string;
  activityIds: ID[];
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

export function isClosed(a: Activity): boolean {
  return a.status === 'completed' || a.status === 'skipped' || a.status === 'cancelled';
}

export function isImmovable(a: Activity): boolean {
  return a.flexibility === 'fixed' || a.locked;
}

/** The interval an activity actually occupies (history-aware). */
export function reservationOf(a: Activity): Interval | null {
  if (a.status === 'cancelled' || a.status === 'skipped') return null;
  if (a.status === 'completed') {
    if (a.actualStart !== null && a.actualEnd !== null) return { start: a.actualStart, end: a.actualEnd };
    return a.scheduled;
  }
  if (a.status === 'in-progress') {
    const start = a.actualStart ?? a.scheduled?.start;
    if (start === undefined || start === null) return null;
    const end = a.scheduled?.end ?? start + a.remainingMin * 60000;
    return { start, end };
  }
  return a.scheduled;
}

export function bufferedReservation(a: Activity): Interval | null {
  const r = reservationOf(a);
  if (!r) return null;
  return { start: r.start - a.bufferBeforeMin * 60000, end: r.end + a.bufferAfterMin * 60000 };
}

export function scheduledMinutes(a: Activity): number {
  const r = reservationOf(a);
  return r ? Math.round((r.end - r.start) / 60000) : 0;
}

function eq(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Structural checks used by the editor before saving. */
export function validatePlanStructure(plan: Plan): ValidationResult {
  const issues: ValidationIssue[] = [];
  const parsed = PlanSchema.safeParse(plan);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({
        code: 'schema',
        message: `${issue.path.join('.') || 'plan'}: ${issue.message}`,
        activityIds: [],
      });
    }
    return { ok: false, issues };
  }
  const cycle = findDependencyCycle(plan.activities);
  if (cycle) {
    issues.push({
      code: 'dependency_cycle',
      message: 'Some activities depend on each other in a loop. Break the loop before saving.',
      activityIds: cycle.cycle,
    });
  }
  for (const a of plan.activities) {
    if (a.scheduled) {
      if (a.scheduled.start < plan.horizon.start || a.scheduled.end > plan.horizon.end) {
        issues.push({
          code: 'outside_horizon',
          message: `“${a.title}” is outside the day you are planning.`,
          activityIds: [a.id],
        });
      }
      if (a.deadline !== null && a.scheduled.end > a.deadline) {
        issues.push({
          code: 'after_deadline',
          message: `“${a.title}” finishes after its deadline.`,
          activityIds: [a.id],
        });
      }
      if (a.allowedWindows.length > 0 && !a.allowedWindows.some((w) => a.scheduled!.start >= w.start && a.scheduled!.end <= w.end)) {
        issues.push({
          code: 'outside_window',
          message: `“${a.title}” is outside its allowed time windows.`,
          activityIds: [a.id],
        });
      }
    }
    if (a.status === 'completed' && (a.actualStart === null || a.actualEnd === null)) {
      issues.push({
        code: 'completed_without_times',
        message: `“${a.title}” is marked complete but has no actual start and end time.`,
        activityIds: [a.id],
      });
    }
  }
  issues.push(...detectConflicts(plan));
  return { ok: issues.length === 0, issues };
}

/** Overlapping commitments in the current plan (used to surface conflicts, never to auto-move). */
export function detectConflicts(plan: Plan): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const reserved = plan.activities
    .map((a) => ({ a, interval: reservationOf(a) }))
    .filter((x): x is { a: Activity; interval: Interval } => x.interval !== null)
    .sort((x, y) => x.interval.start - y.interval.start);
  for (let i = 0; i < reserved.length; i++) {
    for (let j = i + 1; j < reserved.length; j++) {
      if (reserved[j].interval.start >= reserved[i].interval.end) break;
      if (overlaps(reserved[i].interval, reserved[j].interval)) {
        issues.push({
          code: 'overlap',
          message: `“${reserved[i].a.title}” and “${reserved[j].a.title}” overlap.`,
          activityIds: [reserved[i].a.id, reserved[j].a.id],
        });
      }
    }
  }
  return issues;
}

export interface CandidateValidation {
  ok: boolean;
  violations: string[];
}

/**
 * Independent hard-constraint validation of a proposal candidate.
 * The planner must not be trusted to validate itself: this runs before
 * presentation and again at commit time.
 */
export function validateCandidate(
  base: Plan,
  disruption: Disruption | null,
  candidate: Plan,
  now: number,
): CandidateValidation {
  const violations: string[] = [];
  const parsed = PlanSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, violations: parsed.error.issues.slice(0, 10).map((i) => `Invalid data at ${i.path.join('.')}: ${i.message}`) };
  }
  if (candidate.id !== base.id) violations.push('Candidate belongs to a different plan');
  if (candidate.revision !== base.revision) violations.push('Candidate was generated from a different revision');
  if (candidate.localDate !== base.localDate || candidate.timeZone !== base.timeZone) {
    violations.push('Candidate changed the plan date or time zone');
  }
  const cycle = findDependencyCycle(candidate.activities);
  if (cycle) violations.push('Candidate contains a dependency loop');

  const baseById = new Map(base.activities.map((a) => [a.id, a]));
  const candById = new Map(candidate.activities.map((a) => [a.id, a]));
  const targeted = new Set(disruption?.affectedIds ?? []);
  const added = disruption?.newActivity ? new Set([disruption.newActivity.id]) : new Set<string>();

  for (const id of baseById.keys()) {
    if (!candById.has(id)) violations.push('An existing activity was removed');
  }
  for (const id of candById.keys()) {
    if (!baseById.has(id) && !added.has(id)) violations.push('Candidate contains an unknown new activity');
  }

  for (const before of base.activities) {
    const after = candById.get(before.id);
    if (!after) continue;
    const explicitlyChanged = targeted.has(before.id);
    if (before.status === 'completed') {
      if (
        after.status !== 'completed' ||
        after.actualStart !== before.actualStart ||
        after.actualEnd !== before.actualEnd ||
        !eq(after.scheduled, before.scheduled) ||
        after.remainingMin !== before.remainingMin ||
        after.durationMin !== before.durationMin
      ) {
        violations.push(`Completed work “${before.title}” was changed`);
      }
    } else if (before.status === 'in-progress') {
      const allowed = explicitlyChanged && disruption && (disruption.kind === 'overrun' || disruption.kind === 'interrupted');
      if (!allowed && !eq(after.scheduled, before.scheduled)) {
        violations.push(`Work in progress “${before.title}” was moved`);
      }
      if (!allowed && after.remainingMin !== before.remainingMin) {
        violations.push(`Remaining time for “${before.title}” changed without an interruption report`);
      }
    } else if (isImmovable(before) && !explicitlyChanged) {
      if (!eq(after.scheduled, before.scheduled) || after.status !== before.status) {
        violations.push(`Protected commitment “${before.title}” was changed without an explicit report`);
      }
    }
    if (before.status === 'cancelled' || before.status === 'skipped') {
      if (after.status !== before.status && !explicitlyChanged) {
        violations.push(`“${before.title}” was reopened without an explicit report`);
      }
    }
  }

  // Interval, duration and window checks for every scheduled candidate activity.
  for (const a of candidate.activities) {
    if (isClosed(a)) continue;
    const interval = reservationOf(a);
    if (!interval) {
      if (a.flexibility !== 'anytime' && a.status !== 'deferred' && a.flexibility !== 'flexible') {
        // A flexible activity may be left unresolved; that is reported separately.
      }
      continue;
    }
    if (interval.end <= interval.start) violations.push(`“${a.title}” has an empty time block`);
    if (interval.start < candidate.horizon.start || interval.end > candidate.horizon.end) {
      violations.push(`“${a.title}” falls outside the day`);
    }
    const minutes = Math.round((interval.end - interval.start) / 60000);
    if (a.status !== 'in-progress' && minutes + 0.01 < a.minDurationMin) violations.push(`“${a.title}” is shorter than its minimum duration`);
    if (a.status !== 'in-progress' && minutes > a.remainingMin + 0.01) {
      violations.push(`“${a.title}” is scheduled for more time than remains`);
    }
    if (a.deadline !== null && interval.end > a.deadline) violations.push(`“${a.title}” finishes after its deadline`);
    if (a.earliestStart !== null && interval.start < a.earliestStart) violations.push(`“${a.title}” starts before its earliest time`);
    if (a.allowedWindows.length > 0 && !a.allowedWindows.some((w) => interval.start >= w.start && interval.end <= w.end)) {
      violations.push(`“${a.title}” is outside its allowed windows`);
    }
    const before = baseById.get(a.id);
    const wasMoved = before && !eq(before.scheduled, a.scheduled);
    const interruptedAnchored = before?.status === 'in-progress';
    if (wasMoved && a.status !== 'in-progress' && !interruptedAnchored && interval.start < now - 60000) {
      violations.push(`“${a.title}” was moved into the past`);
    }
    for (const rid of a.resourceIds) {
      const r = candidate.resources.find((x) => x.id === rid);
      if (!r) {
        violations.push(`“${a.title}” needs a resource that does not exist`);
      } else if (!r.available) {
        if (r.unavailableUntil == null || interval.start < r.unavailableUntil) {
          violations.push(`“${a.title}” needs “${r.name}”, which is unavailable`);
        }
      }
    }
  }

  // Overlap checks (buffers included) among activities that occupy time.
  const reserved = candidate.activities
    .map((a) => ({ a, interval: reservationOf(a) }))
    .filter((x): x is { a: Activity; interval: Interval } => x.interval !== null)
    .sort((x, y) => x.interval.start - y.interval.start);
  for (let i = 0; i < reserved.length; i++) {
    for (let j = i + 1; j < reserved.length; j++) {
      if (reserved[j].interval.start >= reserved[i].interval.end) break;
      if (overlaps(reserved[i].interval, reserved[j].interval)) {
        violations.push(`“${reserved[i].a.title}” overlaps “${reserved[j].a.title}”`);
      }
    }
  }

  // Dependency order.
  for (const a of candidate.activities) {
    if (isClosed(a)) continue;
    const interval = reservationOf(a);
    if (!interval) continue;
    for (const depId of a.dependencyIds) {
      const dep = candById.get(depId);
      if (!dep) {
        violations.push(`“${a.title}” depends on a missing activity`);
        continue;
      }
      if (dep.status === 'completed') {
        const end = dep.actualEnd ?? dep.scheduled?.end ?? null;
        if (end !== null && end > interval.start) violations.push(`“${a.title}” starts before “${dep.title}” finished`);
        continue;
      }
      if (dep.status === 'cancelled' || dep.status === 'skipped') {
        violations.push(`“${a.title}” depends on “${dep.title}”, which is ${dep.status}`);
        continue;
      }
      const depInterval = reservationOf(dep);
      if (!depInterval) {
        violations.push(`“${a.title}” is scheduled before its prerequisite “${dep.title}”`);
        continue;
      }
      if (depInterval.end > interval.start) violations.push(`“${a.title}” starts before its prerequisite “${dep.title}” ends`);
    }
  }

  const unique = [...new Set(violations)];
  return { ok: unique.length === 0, violations: unique.slice(0, 30) };
}

/** True when the plan contains hard conflicts that no automatic recovery may paper over. */
export function planHasHardConflicts(plan: Plan): boolean {
  return detectConflicts(plan).length > 0;
}

/** Gaps that remain free at a given moment (for "free time" messaging). */
export function freeGapsOf(plan: Plan, from: number, to: number): Interval[] {
  const busy = plan.activities.map(reservationOf).filter((x): x is Interval => x !== null);
  return freeGaps(from, to, mergeIntervals(busy));
}
