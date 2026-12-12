import type { Activity, Disruption, Plan } from './schemas';
import { formatRange } from './time';

export interface AffectedCommitment {
  activity: Activity;
  why: string;
}

export interface ConditionalGuidance {
  title: string;
  explanation: string;
  affected: AffectedCommitment[];
  canStay: Activity[];
  resumeHint: string;
}

function upcoming(plan: Plan, now: number): Activity[] {
  return plan.activities
    .filter((a) => a.status !== 'cancelled' && a.status !== 'skipped' && a.status !== 'completed' && a.scheduled && a.scheduled.end > now)
    .sort((a, b) => a.scheduled!.start - b.scheduled!.start);
}

function fixedAfter(plan: Plan, now: number): Activity[] {
  return upcoming(plan, now).filter((a) => a.flexibility === 'fixed' || a.locked);
}

/** Guidance for an overrun whose end time is not known yet. */
export function unknownDurationGuidance(plan: Plan, disruption: Disruption, now: number): ConditionalGuidance {
  const target = plan.activities.find((a) => disruption.affectedIds.includes(a.id)) ?? null;
  const atRisk = fixedAfter(plan, now).filter((a) => a.id !== target?.id);
  const flexible = upcoming(plan, now).filter(
    (a) => a.id !== target?.id && a.flexibility !== 'fixed' && !a.locked,
  );
  const affected: AffectedCommitment[] = atRisk.map((a) => ({
    activity: a,
    why: `starts at ${formatRange(a.scheduled!, plan.timeZone)} and could be reached before ${target?.title ?? 'the activity'} ends.`,
  }));
  const canStay = plan.activities.filter(
    (a) => a.status === 'completed' || (a.scheduled !== null && a.scheduled.end <= now),
  );
  return {
    title: target ? `${target.title} is still in progress.` : 'Something is still in progress.',
    explanation:
      'We do not know when it will end, so PlanShift will not invent a finish time. Your later commitments could be affected, and we cannot promise they will stay unchanged until we know.',
    affected,
    canStay,
    resumeHint:
      (flexible.length > 0
        ? `${flexible.slice(0, 3).map((a) => a.title).join(', ')} ${flexible.length === 1 ? 'is' : 'are'} flexible and can move once the end time is known. `
        : '') + 'Come back and tell us when it ends, and PlanShift will check the rest of the day.',
  };
}

/** Guidance for a resource whose return time is unknown. */
export function unknownResourceGuidance(plan: Plan, disruption: Disruption, now: number): ConditionalGuidance {
  const resource = plan.resources.find((r) => r.id === disruption.resourceId) ?? null;
  const dependents = plan.activities.filter(
    (a) =>
      (disruption.resourceId && a.resourceIds.includes(disruption.resourceId)) ||
      plan.activities.some((x) => disruption.affectedIds.includes(x.id) && a.dependencyIds.includes(x.id)),
  );
  const affected: AffectedCommitment[] = dependents.map((a) => ({
    activity: a,
    why: `needs ${resource?.name ?? 'the unavailable item'} or waits for something that does.`,
  }));
  const canStay = upcoming(plan, now).filter((a) => !dependents.some((d) => d.id === a.id));
  return {
    title: resource ? `${resource.name} is unavailable, and the return time is unknown.` : 'Something you need is unavailable.',
    explanation:
      'PlanShift will not make up a time. Anything that needs it stays unresolved for now. Everything else can remain on your plan.',
    affected,
    canStay,
    resumeHint: 'When you know it is back, tell PlanShift and it will check what can still fit.',
  };
}
