import type { ID, Plan, Revision, RevisionKind } from './schemas';
import { PlanSchema } from './schemas';

export interface UndoCheck {
  allowed: boolean;
  requiresRestore: boolean;
  reason: string | null;
}

/** The newest revision for a plan (highest revision number). */
export function latestRevision(revisions: Revision[]): Revision | null {
  return revisions.reduce<Revision | null>((best, r) => (!best || r.revision > best.revision ? r : best), null);
}

/**
 * Undo is only safe when the latest committed revision is the current plan
 * and no completion happened after it.
 */
export function canUndo(plan: Plan, revisions: Revision[]): UndoCheck {
  const latest = latestRevision(revisions.filter((r) => r.planId === plan.id));
  if (!latest) return { allowed: false, requiresRestore: false, reason: 'There is no earlier version to return to.' };
  if (latest.revision !== plan.revision) {
    return { allowed: false, requiresRestore: true, reason: 'The plan changed after this revision.' };
  }
  if (!latest.before) return { allowed: false, requiresRestore: false, reason: 'This is the first version of the plan.' };
  if (latest.kind === 'undo') {
    return { allowed: false, requiresRestore: false, reason: 'The last action was already an undo.' };
  }
  const completedNow = plan.activities.filter((a) => a.status === 'completed');
  // Undo restores `latest.before`; any completion made after that snapshot would be lost.
  const completedBefore = (latest.before?.activities ?? []).filter((a) => a.status === 'completed');
  const newCompletions = completedNow.filter(
    (a) => !completedBefore.some((b) => b.id === a.id && b.actualEnd === a.actualEnd),
  );
  if (newCompletions.length > 0) {
    return {
      allowed: false,
      requiresRestore: false,
      reason: 'You completed something after this change. Undo will not silently remove completed work.',
    };
  }
  return { allowed: true, requiresRestore: false, reason: null };
}

export interface BuiltRevision {
  revision: Revision;
  plan: Plan;
}

export function buildRevision(
  before: Plan | null,
  after: Plan,
  kind: RevisionKind,
  now: number,
  idGen: () => string,
  extra: { disruptionId?: ID; proposalId?: ID; summary?: string } = {},
): BuiltRevision {
  const parsed = PlanSchema.parse(after);
  return {
    revision: {
      id: idGen(),
      planId: after.id,
      revision: after.revision,
      previousRevision: before?.revision ?? -1,
      committedAt: now,
      kind,
      before,
      after: parsed,
      disruptionId: extra.disruptionId,
      proposalId: extra.proposalId,
      summary: extra.summary,
    },
    plan: parsed,
  };
}

/** Build the plan restored by an undo (a new revision, never a deletion). */
export function buildUndo(plan: Plan, revisions: Revision[], now: number, idGen: () => string): BuiltRevision {
  const check = canUndo(plan, revisions);
  if (!check.allowed) throw new Error(check.reason ?? 'Undo is not available.');
  const latest = latestRevision(revisions.filter((r) => r.planId === plan.id))!;
  const restored: Plan = {
    ...structuredClone(latest.before!),
    revision: plan.revision + 1,
    updatedAt: now,
  };
  return buildRevision(plan, restored, 'undo', now, idGen, {
    summary: `Undo: returned to revision ${latest.before!.revision}`,
  });
}

/** Restore an explicit older version after confirmation. */
export function buildRestore(plan: Plan, snapshot: Plan, now: number, idGen: () => string): BuiltRevision {
  const restored: Plan = {
    ...structuredClone(snapshot),
    id: plan.id,
    revision: plan.revision + 1,
    updatedAt: now,
  };
  return buildRevision(plan, restored, 'restore', now, idGen, {
    summary: `Restored revision ${snapshot.revision}`,
  });
}
