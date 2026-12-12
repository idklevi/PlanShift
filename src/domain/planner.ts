import { applyDisruption, clonePlan, validateDisruption } from './disruptions';
import { diffPlans, conflictIdsOf } from './diff';
import { scoreCandidate, candidateSignature } from './rank';
import {
  ActivitySchema,
  STRATEGY_LABELS,
  type Activity,
  type Disruption,
  type ID,
  type Interval,
  type Plan,
  type Proposal,
  type StrategyId,
  type Unresolved,
  type UnresolvedReason,
} from './schemas';
import { freeGaps, overlaps } from './time';
import { bufferedReservation, isClosed, isImmovable, reservationOf, validateCandidate, detectConflicts, type ValidationIssue } from './validate';

export interface PlannerOptions {
  gridMin?: number;
  timeoutMs?: number;
  maxCandidateChecks?: number;
}

export interface RecoveryRequest {
  base: Plan;
  disruption: Disruption;
  now: number;
  strategies?: StrategyId[];
  idGen: () => string;
  options?: PlannerOptions;
}

export interface RecoveryResult {
  proposals: Proposal[];
  baseConflicts: ValidationIssue[];
  error: string | null;
  truncated: boolean;
}

interface Budget {
  checks: number;
  maxChecks: number;
  truncated: boolean;
  deadline: number;
}

const PRIORITY_RANK: Record<Activity['priority'], number> = { essential: 0, important: 1, optional: 2 };

function roundUpToGrid(t: number, origin: number, grid: number): number {
  return origin + Math.ceil((t - origin) / grid) * grid;
}

function durationsFor(a: Activity, remaining: number): number[] {
  const out: number[] = [];
  if (remaining <= 0) return out;
  out.push(remaining);
  if (a.canShorten && a.minDurationMin > 0 && remaining > a.minDurationMin) {
    const step = 15;
    let d = remaining - step;
    while (d > a.minDurationMin && out.length < 3) {
      out.push(d);
      d -= step;
    }
    if (out.length < 4) out.push(a.minDurationMin);
  }
  return out.filter((d) => d >= Math.max(1, a.minDurationMin));
}

interface PlacementContext {
  plan: Plan;
  horizon: Interval;
  effectiveEnd: number;
  now: number;
  busy: Interval[];
  grid: number;
  budget: Budget;
  originals: Map<ID, Interval | null>;
}

interface Attempt {
  ok: boolean;
  reason?: UnresolvedReason;
}

function resourceAvailableAt(plan: Plan, a: Activity, start: number): boolean {
  for (const rid of a.resourceIds) {
    const r = plan.resources.find((x) => x.id === rid);
    if (!r) return false;
    if (!r.available && (r.unavailableUntil == null || start < r.unavailableUntil)) return false;
  }
  return true;
}

/** Earliest instant a dependency allows this activity to start; null means blocked. */
function dependencyReadyAt(a: Activity, plan: Plan, placed: Map<ID, Activity>): { ready: number | null; blocked: boolean } {
  let ready = 0;
  for (const depId of a.dependencyIds) {
    const dep = placed.get(depId) ?? plan.activities.find((x) => x.id === depId);
    if (!dep) return { ready: null, blocked: true };
    if (dep.status === 'cancelled' || dep.status === 'skipped' || dep.status === 'deferred') {
      return { ready: null, blocked: true };
    }
    if (dep.status === 'completed') {
      const end = dep.actualEnd ?? dep.scheduled?.end ?? null;
      if (end === null) return { ready: null, blocked: true };
      ready = Math.max(ready, end);
      continue;
    }
    if (dep.status === 'in-progress') {
      const end = dep.scheduled?.end ?? (dep.actualStart !== null ? dep.actualStart + dep.remainingMin * 60000 : null);
      if (end === null) return { ready: null, blocked: true };
      ready = Math.max(ready, end);
      continue;
    }
    if (!dep.scheduled) return { ready: null, blocked: true };
    ready = Math.max(ready, dep.scheduled.end);
  }
  return { ready, blocked: false };
}

function attemptPlacement(ctx: PlacementContext, a: Activity, start: number, durMin: number): Attempt {
  ctx.budget.checks++;
  if (ctx.budget.checks > ctx.budget.maxChecks || Date.now() > ctx.budget.deadline) {
    ctx.budget.truncated = true;
    return { ok: false, reason: 'no_valid_window' };
  }
  const end = start + durMin * 60000;
  if (start < ctx.now) return { ok: false, reason: 'no_valid_window' };
  if (start < ctx.plan.horizon.start) return { ok: false, reason: 'no_valid_window' };
  if (end > ctx.horizon.end) return { ok: false, reason: 'no_valid_window' };
  if (end > ctx.effectiveEnd) return { ok: false, reason: 'capacity_exceeded' };
  if (durMin < a.minDurationMin) return { ok: false, reason: 'duration_too_long' };
  if (durMin > a.remainingMin) return { ok: false, reason: 'duration_too_long' };
  if (a.earliestStart !== null && start < a.earliestStart) return { ok: false, reason: 'no_valid_window' };
  if (a.deadline !== null && end > a.deadline) return { ok: false, reason: 'deadline_impossible' };
  if (a.allowedWindows.length > 0 && !a.allowedWindows.some((w) => start >= w.start && end <= w.end)) {
    return { ok: false, reason: 'no_valid_window' };
  }
  if (!resourceAvailableAt(ctx.plan, a, start)) return { ok: false, reason: 'resource_unavailable' };
  const interval = { start, end };
  if (ctx.busy.some((b) => overlaps(b, interval))) return { ok: false, reason: 'no_valid_window' };
  return { ok: true };
}

function startCandidates(ctx: PlacementContext, a: Activity, durMin: number, strategy: StrategyId): number[] {
  const earliestAllowed = Math.max(ctx.now, ctx.horizon.start, a.earliestStart ?? 0);
  const gaps = freeGaps(earliestAllowed, ctx.effectiveEnd, ctx.busy);
  const preferred = ctx.originals.get(a.id)?.start ?? a.preferredStart ?? null;
  const set = new Set<number>();
  for (const g of gaps) {
    if (g.end - g.start < Math.max(1, a.minDurationMin)) continue;
    const latest = g.end - durMin * 60000;
    const starts = [g.start, roundUpToGrid(g.start, ctx.horizon.start, ctx.grid), latest, roundUpToGrid(latest, ctx.horizon.start, ctx.grid)];
    for (const s of starts) {
      if (s >= g.start && s <= latest && s >= earliestAllowed) set.add(s);
    }
    if (preferred !== null && preferred >= g.start && preferred <= latest) set.add(preferred);
  }
  if (preferred !== null && preferred >= earliestAllowed) set.add(preferred);

  const list = [...set];
  if (strategy === 'familiar') {
    const target = preferred ?? earliestAllowed;
    list.sort((x, y) => Math.abs(x - target) - Math.abs(y - target) || x - y);
  } else {
    list.sort((x, y) => x - y);
  }
  return list.slice(0, 60);
}

function diagnose(ctx: PlacementContext, a: Activity, depBlocked: boolean): Unresolved {
  const reasons: UnresolvedReason[] = [];
  if (depBlocked) reasons.push('dependency_blocked');
  if (!resourceAvailableAt(ctx.plan, a, Math.max(ctx.now, a.earliestStart ?? 0))) reasons.push('resource_unavailable');
  if (a.deadline !== null && a.deadline - ctx.now < Math.max(1, a.minDurationMin) * 60000) reasons.push('deadline_impossible');
  if (ctx.effectiveEnd - ctx.now < Math.max(1, a.minDurationMin) * 60000) reasons.push('capacity_exceeded');
  const gaps = freeGaps(Math.max(ctx.now, ctx.horizon.start, a.earliestStart ?? 0), ctx.effectiveEnd, ctx.busy);
  const maxGap = gaps.reduce((m, g) => Math.max(m, (g.end - g.start) / 60000), 0);
  if (maxGap < Math.max(1, a.minDurationMin)) reasons.push('duration_too_long');
  const reason = reasons[0] ?? 'no_valid_window';
  return { activityId: a.id, reason, options: optionsFor(reason) };
}

export function optionsFor(reason: UnresolvedReason): string[] {
  switch (reason) {
    case 'dependency_blocked':
      return ['Finish or resolve the activity it depends on', 'Remove the dependency in Edit', 'Leave it unresolved for now'];
    case 'resource_unavailable':
      return ['Mark the resource available again', 'Add an approved alternative in Edit', 'Leave it unresolved for now'];
    case 'resource_unknown':
      return ['Tell PlanShift when it is available again', 'Add an approved alternative in Edit', 'Leave it unresolved for now'];
    case 'deadline_impossible':
      return ['Change the finish time in Edit', 'Allow it to be shorter', 'Leave it unresolved for now'];
    case 'capacity_exceeded':
      return ['Extend your stopping time', 'Move it to another day yourself', 'Leave it unresolved for now'];
    case 'duration_too_long':
      return ['Allow it to be shorter', 'Move it to another day yourself', 'Leave it unresolved for now'];
    case 'travel_time_unknown':
      return ['Add a travel buffer in Edit', 'Confirm the time with the other person', 'Leave it unresolved for now'];
    case 'user_deferred':
      return ['Keep it for later today', 'Leave it off today', 'Edit it'];
    case 'activity_missing':
      return ['Choose another activity'];
    default:
      return ['Choose a different time in Edit', 'Unlock it if it is protected', 'Leave it unresolved for now'];
  }
}

function orderMovable(activities: Activity[], strategy: StrategyId): Activity[] {
  const byId = new Map(activities.map((a) => [a.id, a]));
  const indegree = new Map<ID, number>();
  const children = new Map<ID, ID[]>();
  for (const a of activities) {
    indegree.set(a.id, 0);
    children.set(a.id, []);
  }
  for (const a of activities) {
    for (const dep of a.dependencyIds) {
      if (!byId.has(dep)) continue;
      indegree.set(a.id, (indegree.get(a.id) ?? 0) + 1);
      children.get(dep)!.push(a.id);
    }
  }
  const cmp = (x: Activity, y: Activity): number => {
    if (strategy === 'familiar') {
      const px = x.scheduled?.start ?? x.preferredStart ?? Number.MAX_SAFE_INTEGER;
      const py = y.scheduled?.start ?? y.preferredStart ?? Number.MAX_SAFE_INTEGER;
      return px - py || x.id.localeCompare(y.id);
    }
    return (
      PRIORITY_RANK[x.priority] - PRIORITY_RANK[y.priority] ||
      (x.deadline ?? Number.MAX_SAFE_INTEGER) - (y.deadline ?? Number.MAX_SAFE_INTEGER) ||
      (x.scheduled?.start ?? x.preferredStart ?? Number.MAX_SAFE_INTEGER) -
        (y.scheduled?.start ?? y.preferredStart ?? Number.MAX_SAFE_INTEGER) ||
      x.id.localeCompare(y.id)
    );
  };
  const ready = activities.filter((a) => (indegree.get(a.id) ?? 0) === 0).sort(cmp);
  const out: Activity[] = [];
  while (ready.length > 0) {
    const a = ready.shift()!;
    out.push(a);
    for (const childId of children.get(a.id) ?? []) {
      const next = (indegree.get(childId) ?? 0) - 1;
      indegree.set(childId, next);
      if (next === 0) {
        ready.push(byId.get(childId)!);
        ready.sort(cmp);
      }
    }
  }
  // Cycles are rejected before planning; if one slips in, keep a stable remainder.
  if (out.length !== activities.length) {
    for (const a of activities) if (!out.includes(a)) out.push(a);
  }
  return out;
}

function applyUserAlternative(plan: Plan, a: Activity): boolean {
  for (const alt of a.alternatives) {
    if (alt.source !== 'user') continue;
    const usable = alt.resourceIds.every((rid) => {
      const r = plan.resources.find((x) => x.id === rid);
      return r && r.available;
    });
    if (!usable) continue;
    a.resourceIds = [...alt.resourceIds];
    a.durationMin = Math.min(a.durationMin, alt.durationMin);
    a.minDurationMin = Math.min(a.minDurationMin || alt.minDurationMin, alt.minDurationMin, a.durationMin);
    a.remainingMin = Math.min(a.remainingMin, alt.durationMin);
    return true;
  }
  return false;
}

function planStrategy(
  base: Plan,
  working: Plan,
  disruption: Disruption,
  now: number,
  strategy: StrategyId,
  capacityEnd: number | null,
  idGen: () => string,
  options: PlannerOptions,
  globalBudget: Budget,
): Proposal {
  const candidate = clonePlan(working);
  const grid = options.gridMin ?? 5;
  const byId = new Map(candidate.activities.map((a) => [a.id, a]));
  const targeted = new Set(disruption.affectedIds);

  const movable: Activity[] = [];
  const originals = new Map<ID, Interval | null>();
  for (const a of candidate.activities) {
    if (isClosed(a) || a.status === 'in-progress') continue;
    if (a.flexibility === 'anytime' && !a.scheduled && !targeted.has(a.id)) continue;
    if (isImmovable(a)) continue;
    movable.push(a);
    originals.set(a.id, a.scheduled ? { ...a.scheduled } : null);
  }
  const movableIds = new Set(movable.map((a) => a.id));
  for (const a of movable) {
    a.scheduled = null;
    if (a.status === 'deferred' && targeted.has(a.id)) a.status = 'planned';
  }

  const busy: Interval[] = [];
  for (const a of candidate.activities) {
    if (movableIds.has(a.id)) continue;
    const r = bufferedReservation(a);
    if (r) busy.push(r);
  }

  const budget: Budget = {
    checks: 0,
    maxChecks: options.maxCandidateChecks ?? 1000,
    truncated: false,
    deadline: globalBudget.deadline,
  };
  const ctx: PlacementContext = {
    plan: candidate,
    horizon: candidate.horizon,
    effectiveEnd: capacityEnd !== null ? Math.min(capacityEnd, candidate.horizon.end) : candidate.horizon.end,
    now,
    busy,
    grid,
    budget,
    originals,
  };

  const placed = new Map<ID, Activity>();
  const unresolved: Unresolved[] = [];
  const reasonCodes = new Map<ID, string>();
  for (const id of targeted) reasonCodes.set(id, disruption.kind === 'missed' ? 'missed_reported' : disruption.kind === 'cancelled' ? 'cancelled_by_report' : disruption.kind === 'new-commitment' ? 'new_commitment' : `${disruption.kind}_reported`);

  const ordered = orderMovable(movable, strategy);

  // Stability first: keep an activity where it is when its existing block is
  // still valid after the reported change. Only genuinely affected work moves.
  for (const a of ordered) {
    const original = originals.get(a.id);
    if (!original) continue;
    if (original.start < now - 60000) continue;
    const dep = dependencyReadyAt(a, candidate, placed);
    if (dep.blocked || (dep.ready ?? 0) > original.start) continue;
    const originalMinutes = Math.round((original.end - original.start) / 60000);
    const attempt = attemptPlacement(ctx, a, original.start, originalMinutes);
    if (!attempt.ok) continue;
    a.scheduled = { ...original };
    a.updatedAt = now;
    placed.set(a.id, a);
    busy.push({
      start: original.start - a.bufferBeforeMin * 60000,
      end: original.end + a.bufferAfterMin * 60000,
    });
    reasonCodes.set(a.id, 'kept_as_planned');
  }

  for (const a of ordered) {
    if (placed.has(a.id)) continue;
    const dep = dependencyReadyAt(a, candidate, placed);
    if (dep.blocked) {
      unresolved.push({ activityId: a.id, reason: 'dependency_blocked', options: optionsFor('dependency_blocked') });
      a.status = 'deferred';
      reasonCodes.set(a.id, 'dependency_blocked');
      continue;
    }
    const readyAt = Math.max(dep.ready ?? 0, now);

    if (!resourceAvailableAt(candidate, a, readyAt) && applyUserAlternative(candidate, a)) {
      reasonCodes.set(a.id, 'resource_alternative');
    }
    const probe = { ...a, earliestStart: a.earliestStart !== null ? Math.max(a.earliestStart, readyAt) : readyAt };

    let placement: Interval | null = null;
    let failure: UnresolvedReason = 'no_valid_window';
    const durations = durationsFor(a, a.remainingMin);
    outer: for (const dur of durations) {
      const starts = startCandidates(ctx, probe, dur, strategy);
      for (const s of starts) {
        const attempt = attemptPlacement(ctx, probe, s, dur);
        if (attempt.ok) {
          placement = { start: s, end: s + dur * 60000 };
          break outer;
        }
        failure = attempt.reason ?? 'no_valid_window';
        if (budget.truncated) break outer;
      }
    }

    if (placement) {
      a.scheduled = placement;
      a.updatedAt = now;
      if (!reasonCodes.has(a.id)) {
        const original = base.activities.find((x) => x.id === a.id)?.scheduled ?? null;
        if (!original) reasonCodes.set(a.id, 'scheduled');
        else if (original.start !== placement.start) reasonCodes.set(a.id, 'moved_to_fit');
        else if (original.end !== placement.end) reasonCodes.set(a.id, 'shortened_to_fit');
        else reasonCodes.set(a.id, 'kept_as_planned');
      }
      placed.set(a.id, a);
      busy.push({ start: placement.start - a.bufferBeforeMin * 60000, end: placement.end + a.bufferAfterMin * 60000 });
    } else {
      const lighterDeferral = strategy === 'lighter' && a.priority === 'optional' && candidate.preferences.allowOptionalDeferral;
      const reducedCapacityDeferral = capacityEnd !== null && a.priority !== 'essential' && candidate.preferences.allowOptionalDeferral;
      if (lighterDeferral || reducedCapacityDeferral) {
        a.status = 'deferred';
        reasonCodes.set(a.id, 'deferred_for_lighter_day');
        unresolved.push({
          activityId: a.id,
          reason: reducedCapacityDeferral && !lighterDeferral ? 'capacity_exceeded' : 'user_deferred',
          options: optionsFor('user_deferred'),
        });
      } else {
        const diag = diagnose(ctx, probe, false);
        const diagnosed = diag.reason === 'no_valid_window' ? failure : diag.reason;
        const reason: UnresolvedReason =
          diagnosed === 'resource_unavailable' && disruption.availabilityUnknown ? 'resource_unknown' : diagnosed;
        unresolved.push({ ...diag, reason, options: optionsFor(reason) });
        a.status = 'deferred';
        reasonCodes.set(a.id, 'deferred_to_keep_day_feasible');
      }
      placed.set(a.id, a);
    }
  }

  candidate.updatedAt = now;
  candidate.revision = base.revision;
  globalBudget.truncated = globalBudget.truncated || budget.truncated;

  const changes = diffPlans(base, candidate, { reasonCodes, conflictIds: conflictIdsOf(candidate) });
  const score = scoreCandidate(strategy, base, candidate, changes, unresolved);
  const validation = validateCandidate(base, disruption, candidate, now);
  const status: Proposal['status'] = !validation.ok
    ? 'infeasible'
    : unresolved.length > 0
      ? 'partial'
      : 'valid';

  const next = nextActionFor(candidate, now);

  return {
    id: idGen(),
    planId: base.id,
    baseRevision: base.revision,
    disruptionId: disruption.id,
    generatedAt: now,
    validUntil: now + 10 * 60000,
    strategy,
    strategyLabel: STRATEGY_LABELS[strategy],
    candidate,
    changes,
    hardViolations: validation.violations,
    unresolved,
    scoreBreakdown: score.breakdown,
    evidence: [],
    nextActionId: next.activityId,
    status,
    signature: candidateSignature(candidate),
    truncated: budget.truncated,
  };
}

export function computeRecovery(req: RecoveryRequest): RecoveryResult {
  const options = req.options ?? {};
  const baseConflicts = detectConflicts(req.base);
  const check = validateDisruption(req.base, req.disruption);
  if (!check.ok) {
    return { proposals: [], baseConflicts, error: check.errors.join(' '), truncated: false };
  }
  const globalBudget: Budget = {
    checks: 0,
    maxChecks: Number.MAX_SAFE_INTEGER,
    truncated: false,
    deadline: Date.now() + (options.timeoutMs ?? 1500),
  };
  const { working, capacityEnd } = applyDisruption(req.base, req.disruption, req.now);
  const strategies = req.strategies ?? (['familiar', 'protect', 'lighter'] as StrategyId[]);
  const proposals: Proposal[] = [];
  const seen = new Map<string, Proposal>();

  for (const strategy of strategies) {
    const proposal = planStrategy(
      req.base,
      working,
      req.disruption,
      req.now,
      strategy,
      capacityEnd,
      req.idGen,
      options,
      globalBudget,
    );
    // validate AI-supplied additions at the boundary too
    if (req.disruption.newActivity) {
      const parsed = ActivitySchema.safeParse(req.disruption.newActivity);
      if (!parsed.success) continue;
    }
    const existing = seen.get(proposal.signature);
    if (existing) {
      const existingWorse =
        existing.status === 'infeasible' && proposal.status !== 'infeasible';
      if (existingWorse) {
        seen.set(proposal.signature, proposal);
      }
      continue;
    }
    seen.set(proposal.signature, proposal);
    proposals.push(proposal);
  }

  // Deterministic ordering: feasible first, then lower common churn, then strategy order.
  const strategyOrder: Record<StrategyId, number> = { familiar: 0, protect: 1, lighter: 2 };
  proposals.sort(
    (x, y) =>
      Number(x.status === 'infeasible') - Number(y.status === 'infeasible') ||
      (x.scoreBreakdown.common ?? 0) - (y.scoreBreakdown.common ?? 0) ||
      strategyOrder[x.strategy] - strategyOrder[y.strategy],
  );

  return { proposals, baseConflicts, error: null, truncated: globalBudget.truncated };
}

export type NextActionKind = 'continue' | 'start' | 'wait' | 'free' | 'unresolved' | 'done';

export interface NextAction {
  kind: NextActionKind;
  activityId: ID | null;
  at: number | null;
  message: string;
}

/**
 * One next action, chosen deterministically. A scheduled task is not
 * "actionable" until its prerequisites are completed.
 */
export function nextActionFor(plan: Plan, now: number): NextAction {
  const active = plan.activities.filter((a) => a.status !== 'cancelled' && a.status !== 'skipped' && a.status !== 'deferred');
  const inProgress = active.find((a) => a.status === 'in-progress');
  if (inProgress) {
    return { kind: 'continue', activityId: inProgress.id, at: inProgress.scheduled?.end ?? null, message: `Continue: ${inProgress.title}` };
  }
  const upcoming = active
    .filter((a) => a.status !== 'completed' && a.scheduled !== null)
    .sort((x, y) => x.scheduled!.start - y.scheduled!.start || x.id.localeCompare(y.id));
  for (const a of upcoming) {
    const ready = a.dependencyIds.every((depId) => {
      const dep = plan.activities.find((x) => x.id === depId);
      return dep?.status === 'completed';
    });
    if (!ready) continue;
    const resourcesOk = a.resourceIds.every((rid) => {
      const r = plan.resources.find((x) => x.id === rid);
      return r && (r.available || (r.unavailableUntil != null && a.scheduled!.start >= r.unavailableUntil));
    });
    if (!resourcesOk) continue;
    const start = a.scheduled!.start;
    const end = a.scheduled!.end;
    if (now >= start && now < end) {
      return { kind: 'start', activityId: a.id, at: end, message: `Start now: ${a.title}` };
    }
    if (now < start) {
      return { kind: 'wait', activityId: a.id, at: start, message: `Next: ${a.title}` };
    }
  }
  const unfinished = active.filter((a) => a.status !== 'completed');
  if (unfinished.length > 0) {
    return { kind: 'unresolved', activityId: null, at: null, message: 'Some things need a decision. You can leave them for now.' };
  }
  if (plan.activities.length === 0) {
    return { kind: 'free', activityId: null, at: null, message: 'Nothing is planned yet.' };
  }
  return { kind: 'done', activityId: null, at: null, message: 'Everything on this day is done or closed.' };
}

/** Completed portion of the day, for progress display. */
export function progressOf(plan: Plan): { completed: number; total: number } {
  const relevant = plan.activities.filter((a) => a.status !== 'cancelled' && a.status !== 'skipped');
  return { completed: relevant.filter((a) => a.status === 'completed').length, total: relevant.length };
}

export function activityAt(plan: Plan, now: number): Activity | null {
  return (
    plan.activities.find((a) => {
      if (a.status !== 'planned' && a.status !== 'in-progress') return false;
      const r = reservationOf(a);
      return r !== null && now >= r.start && now < r.end;
    }) ?? null
  );
}
