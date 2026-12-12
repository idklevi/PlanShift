import type { Activity, Change, ChangeKind, ID, Plan } from './schemas';
import { detectConflicts } from './validate';

export interface DiffOptions {
  reasonCodes?: Map<ID, string>;
  conflictIds?: Set<ID>;
}

function minutes(i: { start: number; end: number } | null): number {
  return i ? Math.round((i.end - i.start) / 60000) : 0;
}

function sameInterval(a: Activity['scheduled'], b: Activity['scheduled']): boolean {
  if (a === null || b === null) return a === b;
  return a.start === b.start && a.end === b.end;
}

/** Conflict activity IDs in a candidate plan. */
export function conflictIdsOf(plan: Plan): Set<ID> {
  const ids = new Set<ID>();
  for (const issue of detectConflicts(plan)) {
    for (const id of issue.activityIds) ids.add(id);
  }
  return ids;
}

/**
 * Compare a base plan with a candidate. Every activity appears exactly once,
 * so the review screen can never hide a changed row.
 */
export function diffPlans(base: Plan, candidate: Plan, opts: DiffOptions = {}): Change[] {
  const baseById = new Map(base.activities.map((a) => [a.id, a]));
  const candById = new Map(candidate.activities.map((a) => [a.id, a]));
  const conflictIds = opts.conflictIds ?? conflictIdsOf(candidate);
  const ids = [...new Set([...baseById.keys(), ...candById.keys()])];
  const changes: Change[] = [];

  for (const id of ids) {
    const before = baseById.get(id) ?? null;
    const after = candById.get(id) ?? null;
    let kind: ChangeKind = 'unchanged';
    let reason = opts.reasonCodes?.get(id) ?? 'kept_as_planned';

    if (before && !after) {
      kind = 'cancel';
      reason = 'removed';
    } else if (!before && after) {
      kind = 'add';
      reason = opts.reasonCodes?.get(id) ?? 'new_commitment';
    } else if (before && after) {
      if (before.status !== after.status) {
        if (after.status === 'cancelled') {
          kind = 'cancel';
          reason = 'cancelled_by_report';
        } else if (after.status === 'skipped') {
          kind = 'cancel';
          reason = 'missed_reported';
        } else if (after.status === 'deferred') {
          kind = 'defer';
          reason = opts.reasonCodes?.get(id) ?? 'deferred';
        }
      }
      if (kind === 'unchanged' && JSON.stringify(before.resourceIds) !== JSON.stringify(after.resourceIds)) {
        kind = 'replace';
        reason = opts.reasonCodes?.get(id) ?? 'resource_alternative';
      }
      if (kind === 'unchanged' && !sameInterval(before.scheduled, after.scheduled)) {
        const beforeScheduled = before.scheduled;
        const afterScheduled = after.scheduled;
        if (beforeScheduled === null && afterScheduled !== null) {
          kind = 'move';
          reason = opts.reasonCodes?.get(id) ?? 'scheduled';
        } else if (afterScheduled === null) {
          kind = 'defer';
          reason = opts.reasonCodes?.get(id) ?? 'deferred';
        } else if (beforeScheduled !== null) {
          const beforeStart = beforeScheduled.start;
          const afterStart = afterScheduled.start;
          const beforeEnd = beforeScheduled.end;
          const afterEnd = afterScheduled.end;
          if (afterStart === beforeStart && afterEnd > beforeEnd) {
            kind = 'extend';
            reason = opts.reasonCodes?.get(id) ?? 'extended_by_report';
          } else if (minutes(after.scheduled) < minutes(before.scheduled)) {
            kind = 'shorten';
            reason = opts.reasonCodes?.get(id) ?? 'shortened_to_fit';
          } else {
            kind = 'move';
            reason = opts.reasonCodes?.get(id) ?? (afterStart < beforeStart ? 'moved_earlier' : 'moved_to_fit');
          }
        }
      }
      if (kind === 'unchanged' && before.locationId !== after.locationId) {
        kind = 'move';
        reason = 'location_changed';
      }
      if (kind === 'unchanged' && opts.reasonCodes?.has(id)) {
        reason = opts.reasonCodes.get(id)!;
      }
    }

    const resolvedReason = opts.reasonCodes?.get(id) ?? reason;
    changes.push({
      activityId: id,
      kind,
      before,
      after,
      reasonCode: resolvedReason,
      evidenceIds: [],
    });
  }

  // Conflict rows are explicit, not silent.
  for (const c of changes) {
    if (conflictIds.has(c.activityId) && (c.kind === 'unchanged' || c.kind === 'move')) {
      c.kind = 'conflict';
      c.reasonCode = 'overlap_unresolved';
    }
  }

  const sortKey = (c: Change) => {
    const interval = c.after?.scheduled ?? c.before?.scheduled ?? null;
    return interval ? interval.start : Number.MAX_SAFE_INTEGER;
  };
  changes.sort((a, b) => sortKey(a) - sortKey(b) || a.activityId.localeCompare(b.activityId));
  return changes;
}

export function changedChanges(changes: Change[]): Change[] {
  return changes.filter((c) => c.kind !== 'unchanged');
}
