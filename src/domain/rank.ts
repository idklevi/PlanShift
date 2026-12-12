import type { Change, Plan, StrategyId, Unresolved } from './schemas';

export interface ScoreWeights {
  changedActivity: number;
  movedMinutesDivisor: number;
  shortenedMinutesDivisor: number;
  orderInversion: number;
  optionalDeferral: number;
  importantDeferral: number;
  essentialUnresolved: number;
  locationChange: number;
}

/**
 * Soft-cost weights per strategy. Hard constraints are never expressed here:
 * they are filters applied by the planner and the independent validator.
 */
export const STRATEGY_WEIGHTS: Record<StrategyId, ScoreWeights> = {
  familiar: {
    changedActivity: 12,
    movedMinutesDivisor: 10,
    shortenedMinutesDivisor: 10,
    orderInversion: 6,
    optionalDeferral: 4,
    importantDeferral: 30,
    essentialUnresolved: 100,
    locationChange: 8,
  },
  protect: {
    changedActivity: 6,
    movedMinutesDivisor: 15,
    shortenedMinutesDivisor: 10,
    orderInversion: 1,
    optionalDeferral: 1,
    importantDeferral: 60,
    essentialUnresolved: 300,
    locationChange: 4,
  },
  lighter: {
    changedActivity: 6,
    movedMinutesDivisor: 15,
    shortenedMinutesDivisor: 12,
    orderInversion: 1,
    optionalDeferral: 0,
    importantDeferral: 40,
    essentialUnresolved: 150,
    locationChange: 6,
  },
};

/** Weights used when comparing options from different strategies. */
export const COMMON_WEIGHTS: ScoreWeights = {
  changedActivity: 8,
  movedMinutesDivisor: 15,
  shortenedMinutesDivisor: 10,
  orderInversion: 3,
  optionalDeferral: 4,
  importantDeferral: 30,
  essentialUnresolved: 100,
  locationChange: 8,
};

export interface ScoreResult {
  total: number;
  /** Strategy-independent churn, used only to compare strategies fairly. */
  common: number;
  breakdown: Record<string, number>;
}

function scheduledMinutes(i: { start: number; end: number } | null): number {
  return i ? Math.round((i.end - i.start) / 60000) : 0;
}

function computeCosts(base: Plan, candidate: Plan, changes: Change[], unresolved: Unresolved[]) {
  const moved = changes.filter((c) => c.kind === 'move' || c.kind === 'shorten');
  const changed = changes.filter((c) => c.kind !== 'unchanged' && c.kind !== 'conflict');
  const movedMinutes = moved.reduce((sum, c) => {
    if (!c.before?.scheduled || !c.after?.scheduled) return sum;
    return sum + Math.abs(c.after.scheduled.start - c.before.scheduled.start) / 60000;
  }, 0);
  const shortenedMinutes = changes.reduce((sum, c) => {
    if (c.kind !== 'shorten' || !c.before?.scheduled || !c.after?.scheduled) return sum;
    return sum + Math.max(0, scheduledMinutes(c.before.scheduled) - scheduledMinutes(c.after.scheduled));
  }, 0);
  const optionalDeferrals = changes.filter(
    (c) => (c.kind === 'defer' || c.kind === 'cancel') && c.before?.priority === 'optional',
  ).length;
  const importantDeferrals = changes.filter(
    (c) => (c.kind === 'defer' || c.kind === 'cancel') && c.before?.priority === 'important',
  ).length;
  const essentialUnresolved = unresolved.filter((u) => {
    const a = candidate.activities.find((x) => x.id === u.activityId);
    return a?.priority === 'essential';
  }).length;
  const locationChanges = changes.filter(
    (c) => c.kind === 'move' && c.before && c.after && c.before.locationId !== c.after.locationId,
  ).length;

  const baseOrder = base.activities
    .filter((a) => a.scheduled !== null)
    .sort((x, y) => x.scheduled!.start - y.scheduled!.start)
    .map((a) => a.id);
  const candOrder = candidate.activities
    .filter((a) => a.scheduled !== null && !['cancelled', 'skipped'].includes(a.status))
    .sort((x, y) => x.scheduled!.start - y.scheduled!.start)
    .map((a) => a.id);
  const pos = new Map(candOrder.map((id, i) => [id, i]));
  let inversions = 0;
  for (let i = 0; i < baseOrder.length; i++) {
    for (let j = i + 1; j < baseOrder.length; j++) {
      const a = pos.get(baseOrder[i]);
      const b = pos.get(baseOrder[j]);
      if (a !== undefined && b !== undefined && a > b) inversions++;
    }
  }

  return {
    changedActivities: changed.length,
    movedMinutes: Math.round(movedMinutes),
    shortenedMinutes: Math.round(shortenedMinutes),
    orderInversions: inversions,
    optionalDeferrals,
    importantDeferrals,
    essentialUnresolved,
    locationChanges,
  };
}

function costOf(costs: ReturnType<typeof computeCosts>, w: ScoreWeights): number {
  return (
    costs.changedActivities * w.changedActivity +
    costs.movedMinutes / w.movedMinutesDivisor +
    costs.shortenedMinutes / w.shortenedMinutesDivisor +
    costs.orderInversions * w.orderInversion +
    costs.optionalDeferrals * w.optionalDeferral +
    costs.importantDeferrals * w.importantDeferral +
    costs.essentialUnresolved * w.essentialUnresolved +
    costs.locationChanges * w.locationChange
  );
}

export function scoreCandidate(
  strategy: StrategyId,
  base: Plan,
  candidate: Plan,
  changes: Change[],
  unresolved: Unresolved[],
): ScoreResult {
  const costs = computeCosts(base, candidate, changes, unresolved);
  const total = Math.round(costOf(costs, STRATEGY_WEIGHTS[strategy]) * 10) / 10;
  const common = Math.round(costOf(costs, COMMON_WEIGHTS) * 10) / 10;
  const breakdown: Record<string, number> = { ...costs, total, common };
  return { total, common, breakdown };
}

/** Canonical option signature used for deduplication and deterministic ordering. */
export function candidateSignature(plan: Plan): string {
  return plan.activities
    .map((a) => {
      const s = a.scheduled ? `${a.scheduled.start}-${a.scheduled.end}` : 'unscheduled';
      return `${a.id}:${a.status}:${s}:${a.remainingMin}:${a.resourceIds.join(',')}`;
    })
    .sort()
    .join('|')
    .slice(0, 400);
}
