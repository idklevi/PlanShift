import { beforeEach, describe, expect, it } from 'vitest';
import { add, at, disruption, lectureOverrunPlan, makePlan, NOW, resetIds, testId, TZ, DATE, complete } from '../fixtures/build';
import { computeRecovery, nextActionFor, type RecoveryResult } from '../../src/domain/planner';
import { detectConflicts, validateCandidate, validatePlanStructure, reservationOf } from '../../src/domain/validate';
import { findDependencyCycle } from '../../src/domain/dependencies';
import { validateDisruption } from '../../src/domain/disruptions';
import { diffPlans } from '../../src/domain/diff';
import { PlanSchema, type Disruption, type Plan } from '../../src/domain/schemas';
import { wallToEpoch } from '../../src/domain/time';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let proposalCounter = 0;

function recover(plan: Plan, d: Disruption, options: { timeoutMs?: number; maxCandidateChecks?: number } = {}): RecoveryResult {
  proposalCounter = 0;
  return computeRecovery({
    base: plan,
    disruption: d,
    now: NOW,
    idGen: () => `prop-${++proposalCounter}`,
    options: { timeoutMs: options.timeoutMs ?? 5000, maxCandidateChecks: options.maxCandidateChecks ?? 1000 },
  });
}

function best(result: RecoveryResult) {
  const p = result.proposals.find((x) => x.status !== 'infeasible') ?? result.proposals[0];
  if (!p) throw new Error(`No proposal: ${result.error}`);
  return p;
}

function byTitle(plan: Plan, title: string) {
  const a = plan.activities.find((x) => x.title === title);
  if (!a) throw new Error(`missing ${title}`);
  return a;
}

function overlaps(a: { start: number; end: number }, b: { start: number; end: number }) {
  return a.start < b.end && b.start < a.end;
}

beforeEach(() => {
  resetIds();
});

describe('time and day handling', () => {
  it('D28 rejects nonexistent DST times and exposes ambiguous ones', () => {
    const gap = wallToEpoch('2026-03-08', '02:30', 'America/New_York');
    expect(gap.problem).toBe('nonexistent');
    expect(gap.epoch).toBeNull();
    const ambiguous = wallToEpoch('2026-11-01', '01:30', 'America/New_York');
    expect(ambiguous.problem).toBe('ambiguous');
    expect(ambiguous.epoch).not.toBeNull();
    expect(ambiguous.alternativeEpoch).toBe(ambiguous.epoch! + 3600000);
  });

  it('D29 rejects an activity that crosses the day horizon', () => {
    const plan = makePlan();
    add(plan, { title: 'Late', durationMin: 90, scheduled: { start: at('17:00'), end: at('18:30') } });
    const result = validatePlanStructure(plan);
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.code === 'outside_horizon')).toBe(true);
  });
});

describe('structure and dependencies', () => {
  it('D02 allows two flexible activities that touch at a boundary', () => {
    const plan = makePlan();
    add(plan, { title: 'A', durationMin: 60, scheduled: { start: at('09:00'), end: at('10:00') } });
    add(plan, { title: 'B', durationMin: 60, scheduled: { start: at('10:00'), end: at('11:00') } });
    expect(validatePlanStructure(plan).ok).toBe(true);
    expect(detectConflicts(plan)).toHaveLength(0);
  });

  it('D03 reports fixed-fixed overlap instead of moving anything', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'Class', flexibility: 'fixed', durationMin: 60, scheduled: { start: at('09:00'), end: at('10:00') } });
    const b = add(plan, { title: 'Meeting', flexibility: 'fixed', durationMin: 60, scheduled: { start: at('09:30'), end: at('10:30') } });
    const conflicts = detectConflicts(plan);
    expect(conflicts).toHaveLength(1);
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [a.id], delayMin: 15 }));
    expect(result.proposals.every((p) => p.status === 'infeasible')).toBe(true);
    expect(byTitle(plan, 'Meeting').scheduled).toEqual(b.scheduled);
  });

  it('D11 rejects dependency cycles and self-loops', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'A', durationMin: 30 });
    const b = add(plan, { title: 'B', durationMin: 30, dependencyIds: [a.id] });
    a.dependencyIds = [b.id];
    expect(findDependencyCycle(plan.activities)).not.toBeNull();
    expect(validatePlanStructure(plan).issues.some((i) => i.code === 'dependency_cycle')).toBe(true);
    const self = makePlan();
    const c = add(self, { title: 'Self', durationMin: 30 });
    c.dependencyIds = [c.id];
    expect(PlanSchema.safeParse(self).success).toBe(false);
  });

  it('D30 keeps same-titled activities distinct and targets only the chosen one', () => {
    const plan = makePlan();
    const first = add(plan, { title: 'Lunch', flexibility: 'fixed', durationMin: 30, scheduled: { start: at('12:00'), end: at('12:30') } });
    const second = add(plan, { title: 'Lunch', flexibility: 'fixed', durationMin: 30, scheduled: { start: at('13:00'), end: at('13:30') } });
    expect(first.id).not.toBe(second.id);
    const result = recover(plan, disruption(plan, { kind: 'cancelled', affectedIds: [second.id] }));
    const candidate = best(result).candidate;
    expect(candidate.activities.find((a) => a.id === first.id)?.status).toBe('planned');
    expect(candidate.activities.find((a) => a.id === second.id)?.status).toBe('cancelled');
  });
});

describe('recovery behaviour', () => {
  it('D04 moves a delayed flexible task around a fixed class and keeps the class', () => {
    const plan = makePlan();
    const cls = add(plan, { title: 'Class', flexibility: 'fixed', priority: 'essential', durationMin: 60, scheduled: { start: at('12:00'), end: at('13:00') } });
    const task = add(plan, { title: 'Task', durationMin: 60, scheduled: { start: at('11:30'), end: at('12:30') } });
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [task.id], delayMin: 45 }));
    const p = best(result);
    const after = p.candidate.activities.find((a) => a.id === task.id)!;
    expect(after.scheduled).not.toBeNull();
    expect(overlaps(after.scheduled!, cls.scheduled!)).toBe(false);
    expect(p.candidate.activities.find((a) => a.id === cls.id)!.scheduled).toEqual(cls.scheduled);
    expect(validateCandidate(plan, null, p.candidate, NOW).ok).toBe(true);
  });

  it('D05 refuses to pretend an overrun that hits a protected appointment is valid', () => {
    const plan = makePlan();
    const work = add(plan, { title: 'Work', flexibility: 'fixed', durationMin: 120, scheduled: { start: at('09:00'), end: at('11:00') } });
    work.status = 'in-progress';
    work.actualStart = at('09:00');
    add(plan, { title: 'Appointment', flexibility: 'fixed', locked: true, durationMin: 30, scheduled: { start: at('11:30'), end: at('12:00') } });
    const result = recover(plan, disruption(plan, { kind: 'overrun', affectedIds: [work.id], delayMin: 60 }));
    expect(result.proposals.length).toBeGreaterThan(0);
    expect(result.proposals.every((p) => p.status === 'infeasible')).toBe(true);
    expect(result.proposals[0].hardViolations.length).toBeGreaterThan(0);
  });

  it('D06 cancels only the reported fixed target', () => {
    const { plan, lunchId, meetingId } = lectureOverrunPlan();
    const result = recover(plan, disruption(plan, { kind: 'cancelled', affectedIds: [meetingId] }));
    const p = best(result);
    expect(p.candidate.activities.find((a) => a.id === meetingId)!.status).toBe('cancelled');
    expect(p.candidate.activities.find((a) => a.id === lunchId)!.scheduled).toEqual(byTitle(plan, 'Lunch').scheduled);
    expect(p.changes.find((c) => c.activityId === meetingId)!.kind).toBe('cancel');
  });

  it('D07 marks a missed departure as missed, never completed', () => {
    const plan = makePlan();
    const train = add(plan, { title: 'Train', flexibility: 'fixed', category: 'travel', durationMin: 60, scheduled: { start: at('09:00'), end: at('10:00') } });
    const result = recover(plan, disruption(plan, { kind: 'missed', affectedIds: [train.id] }));
    const after = best(result).candidate.activities.find((a) => a.id === train.id)!;
    expect(after.status).toBe('skipped');
    expect(after.actualEnd).toBeNull();
  });

  it('D08 preserves completed work exactly', () => {
    const { plan, assignmentId } = lectureOverrunPlan();
    const breakfast = byTitle(plan, 'Breakfast');
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [assignmentId], delayMin: 30 }));
    const after = best(result).candidate.activities.find((a) => a.id === breakfast.id)!;
    expect(after.status).toBe('completed');
    expect(after.actualStart).toBe(breakfast.actualStart);
    expect(after.actualEnd).toBe(breakfast.actualEnd);
    expect(after.remainingMin).toBe(0);
  });

  it('D09/D25 only recommends a task whose prerequisite is completed', () => {
    const plan = makePlan();
    const prep = add(plan, { title: 'Prep', durationMin: 30, scheduled: { start: at('09:00'), end: at('09:30') } });
    const main = add(plan, { title: 'Main', durationMin: 30, scheduled: { start: at('10:30'), end: at('11:00') }, dependencyIds: [prep.id] });
    const next = nextActionFor(plan, NOW);
    expect(next.activityId).not.toBe(main.id);
    prep.status = 'completed';
    prep.actualStart = at('09:00');
    prep.actualEnd = at('09:30');
    prep.remainingMin = 0;
    expect(nextActionFor(plan, NOW).activityId).toBe(main.id);
  });

  it('D10 propagates a delay through a dependency chain', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'A', durationMin: 60, scheduled: { start: at('10:00'), end: at('11:00') } });
    const b = add(plan, { title: 'B', durationMin: 30, scheduled: { start: at('11:00'), end: at('11:30') }, dependencyIds: [a.id] });
    const c = add(plan, { title: 'C', durationMin: 30, scheduled: { start: at('11:30'), end: at('12:00') }, dependencyIds: [b.id] });
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [a.id], delayMin: 60 }));
    const cand = best(result).candidate;
    const ca = cand.activities.find((x) => x.id === a.id)!.scheduled!;
    const cb = cand.activities.find((x) => x.id === b.id)!.scheduled!;
    const cc = cand.activities.find((x) => x.id === c.id)!.scheduled!;
    expect(cb.start).toBeGreaterThanOrEqual(ca.end);
    expect(cc.start).toBeGreaterThanOrEqual(cb.end);
  });

  it('D12 blocks resource consumers and their dependents, leaving others alone', () => {
    const plan = makePlan();
    const water = testId('res');
    plan.resources.push({ id: water, name: 'Water', available: true, alternatives: [] });
    const wash = add(plan, { title: 'Wash', durationMin: 60, scheduled: { start: at('10:00'), end: at('11:00') }, resourceIds: [water] });
    const hang = add(plan, { title: 'Hang', durationMin: 30, scheduled: { start: at('11:00'), end: at('11:30') }, dependencyIds: [wash.id] });
    const desk = add(plan, { title: 'Desk', durationMin: 30, scheduled: { start: at('13:00'), end: at('13:30') } });
    const result = recover(plan, disruption(plan, { kind: 'resource-unavailable', resourceId: water }));
    const p = best(result);
    expect(p.status).not.toBe('valid');
    expect(p.unresolved.find((u) => u.activityId === wash.id)?.reason).toBe('resource_unavailable');
    expect(p.unresolved.find((u) => u.activityId === hang.id)?.reason).toBe('dependency_blocked');
    expect(p.candidate.activities.find((x) => x.id === desk.id)!.scheduled).toEqual(desk.scheduled);
  });

  it('D13 schedules no earlier than a resource returns', () => {
    const plan = makePlan();
    const water = testId('res');
    plan.resources.push({ id: water, name: 'Water', available: true, alternatives: [] });
    add(plan, { title: 'Wash', durationMin: 60, scheduled: { start: at('10:00'), end: at('11:00') }, resourceIds: [water] });
    const result = recover(plan, disruption(plan, { kind: 'resource-unavailable', resourceId: water, unavailableUntil: at('17:00') }));
    const p = best(result);
    const wash = p.candidate.activities.find((a) => a.title === 'Wash')!;
    expect(wash.scheduled).not.toBeNull();
    expect(wash.scheduled!.start).toBeGreaterThanOrEqual(at('17:00'));
  });

  it('D14 reports an impossible deadline instead of accepting a violation', () => {
    const plan = makePlan();
    const blocker = add(plan, { title: 'Blocker', flexibility: 'fixed', durationMin: 120, scheduled: { start: at('10:30'), end: at('12:30') } });
    const task = add(plan, { title: 'Task', durationMin: 60, deadline: at('11:30'), scheduled: { start: at('13:00'), end: at('14:00') } });
    void blocker;
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [task.id], delayMin: 10 }));
    const p = best(result);
    expect(p.unresolved.some((u) => u.activityId === task.id)).toBe(true);
    const after = p.candidate.activities.find((a) => a.id === task.id)!;
    if (after.scheduled) expect(after.scheduled.end).toBeLessThanOrEqual(task.deadline!);
    expect(p.status).not.toBe('valid');
  });

  it('D15 never shortens below the minimum duration', () => {
    const plan = makePlan();
    add(plan, { title: 'Wall', flexibility: 'fixed', durationMin: 60, scheduled: { start: at('10:30'), end: at('11:30') } });
    add(plan, { title: 'Wall2', flexibility: 'fixed', durationMin: 60, scheduled: { start: at('12:00'), end: at('13:00') } });
    const task = add(plan, {
      title: 'Long task',
      durationMin: 120,
      minDurationMin: 90,
      canShorten: true,
      scheduled: { start: at('11:00'), end: at('13:00') },
    });
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [task.id], delayMin: 30 }));
    const p = best(result);
    const after = p.candidate.activities.find((a) => a.id === task.id)!;
    if (after.scheduled) {
      expect(Math.round((after.scheduled.end - after.scheduled.start) / 60000)).toBeGreaterThanOrEqual(90);
    } else {
      expect(p.unresolved.some((u) => u.activityId === task.id)).toBe(true);
    }
  });

  it('D16 shortens only when allowed and records the change', () => {
    const plan = makePlan();
    add(plan, { title: 'Fixed block', flexibility: 'fixed', durationMin: 120, scheduled: { start: at('11:00'), end: at('13:00') } });
    const task = add(plan, {
      title: 'Shorten me',
      durationMin: 90,
      minDurationMin: 45,
      canShorten: true,
      scheduled: { start: at('10:00'), end: at('11:30') },
    });
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [task.id], delayMin: 30 }));
    const p = best(result);
    const change = p.changes.find((c) => c.activityId === task.id)!;
    const after = p.candidate.activities.find((a) => a.id === task.id)!;
    expect(after.scheduled).not.toBeNull();
    expect(['shorten', 'move']).toContain(change.kind);
    expect(after.remainingMin).toBeGreaterThanOrEqual(after.minDurationMin);
  });

  it('D17 never splits an activity into multiple blocks', () => {
    const { plan, assignmentId } = lectureOverrunPlan();
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [assignmentId], delayMin: 20 }));
    const after = best(result).candidate.activities.find((a) => a.id === assignmentId)!;
    expect(after.blocks).toHaveLength(0);
    expect(after.scheduled).not.toBeNull();
  });

  it('D19 shows a new fixed commitment as a conflict without removing existing work', () => {
    const plan = makePlan();
    const meeting = add(plan, { title: 'Meeting', flexibility: 'fixed', durationMin: 60, scheduled: { start: at('14:00'), end: at('15:00') } });
    const newActivity = {
      ...meeting,
      id: 'new-1',
      title: 'New call',
      scheduled: { start: at('14:30'), end: at('15:30') },
      createdAt: NOW,
      updatedAt: NOW,
    };
    const result = recover(plan, disruption(plan, { kind: 'new-commitment', newActivity }));
    const p = result.proposals[0];
    expect(p.status).toBe('infeasible');
    expect(p.candidate.activities.find((a) => a.id === meeting.id)!.scheduled).toEqual(meeting.scheduled);
  });

  it('D20 leaves optional work off for a lighter day and keeps protected breaks', () => {
    const { plan, lunchId } = lectureOverrunPlan();
    const result = recover(plan, disruption(plan, { kind: 'reduced-capacity', capacityEnd: at('15:00') }));
    expect(result.proposals.length).toBeGreaterThan(0);
    for (const p of result.proposals) {
      const lunch = p.candidate.activities.find((a) => a.id === lunchId)!;
      expect(lunch.scheduled).toEqual(byTitle(plan, 'Lunch').scheduled);
      const walk = p.candidate.activities.find((a) => a.title === 'Walk')!;
      expect(walk.scheduled === null || walk.scheduled.end <= at('15:00')).toBe(true);
    }
  });

  it('D21 allows free time to stay free after a cancellation', () => {
    const plan = makePlan();
    const opt = add(plan, { title: 'Optional', priority: 'optional', durationMin: 60, scheduled: { start: at('14:00'), end: at('15:00') } });
    const other = add(plan, { title: 'Other', durationMin: 30, scheduled: { start: at('16:00'), end: at('16:30') } });
    const result = recover(plan, disruption(plan, { kind: 'cancelled', affectedIds: [opt.id] }));
    const p = best(result);
    expect(p.candidate.activities.find((a) => a.id === other.id)!.scheduled).toEqual(other.scheduled);
    const busyInGap = p.candidate.activities.some(
      (a) => a.scheduled && (a.status === 'planned' || a.status === 'in-progress') && overlaps(a.scheduled, { start: at('14:00'), end: at('15:00') }),
    );
    expect(busyInGap).toBe(false);
  });

  it('D22 keeps unaffected flexible work at its original time in the familiar option', () => {
    const { plan, assignmentId } = lectureOverrunPlan();
    const walk = byTitle(plan, 'Walk');
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [assignmentId], delayMin: 15 }));
    const familiar = result.proposals.find((p) => p.strategy === 'familiar')!;
    expect(familiar.candidate.activities.find((a) => a.id === walk.id)!.scheduled).toEqual(walk.scheduled);
  });

  it('D24 does not mark anything complete just because time passed', () => {
    const plan = makePlan();
    const past = add(plan, { title: 'Past', durationMin: 30, scheduled: { start: at('09:00'), end: at('09:30') } });
    const result = recover(plan, disruption(plan, { kind: 'reduced-capacity', capacityEnd: at('16:00') }));
    const after = best(result).candidate.activities.find((a) => a.id === past.id)!;
    expect(after.status).not.toBe('completed');
  });

  it('D26 reports the day complete only when everything is closed', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'Only', durationMin: 30, scheduled: { start: at('09:00'), end: at('09:30') } });
    complete(a, at('09:00'), at('09:30'));
    expect(nextActionFor(plan, NOW).kind).toBe('done');
  });

  it('D27 handles a day where everything is blocked without crashing', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'A', durationMin: 30 });
    a.status = 'cancelled';
    const b = add(plan, { title: 'B', durationMin: 30, dependencyIds: [a.id], scheduled: { start: at('11:00'), end: at('11:30') } });
    const next = nextActionFor(plan, NOW);
    expect(next.kind).toBe('unresolved');
    expect(b.scheduled).not.toBeNull();
  });

  it('D31 deduplicates identical strategies into one option', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'One', flexibility: 'fixed', durationMin: 30, scheduled: { start: at('14:00'), end: at('14:30') } });
    const result = recover(plan, disruption(plan, { kind: 'cancelled', affectedIds: [a.id] }));
    expect(result.proposals.length).toBe(1);
  });

  it('D32 is deterministic for the same inputs', () => {
    const { plan, assignmentId } = lectureOverrunPlan();
    const d = disruption(plan, { kind: 'delay', affectedIds: [assignmentId], delayMin: 25 });
    const first = recover(plan, d);
    const second = recover(plan, d);
    expect(first.proposals.map((p) => p.signature)).toEqual(second.proposals.map((p) => p.signature));
    expect(first.proposals.map((p) => p.scoreBreakdown.total)).toEqual(second.proposals.map((p) => p.scoreBreakdown.total));
  });

  it('D41 applies only a user-approved resource alternative', () => {
    const plan = makePlan();
    const laptop = testId('res');
    const library = testId('res');
    plan.resources.push({ id: laptop, name: 'Laptop', available: true, alternatives: [] });
    plan.resources.push({ id: library, name: 'Library computer', available: true, alternatives: [] });
    const task = add(plan, {
      title: 'Assignment',
      durationMin: 60,
      scheduled: { start: at('10:00'), end: at('11:00') },
      resourceIds: [laptop],
    });
    task.alternatives.push({
      id: testId('alt'),
      title: 'Use library computer',
      durationMin: 60,
      minDurationMin: 30,
      resourceIds: [library],
      source: 'user',
      evidenceIds: [],
    });
    const result = recover(plan, disruption(plan, { kind: 'resource-unavailable', resourceId: laptop }));
    const p = best(result);
    const after = p.candidate.activities.find((a) => a.id === task.id)!;
    expect(after.resourceIds).toEqual([library]);
    expect(p.changes.find((c) => c.activityId === task.id)!.kind).toBe('replace');
    expect(p.status).not.toBe('infeasible');
  });

  it('D42 never moves an impossible fixed appointment to another day', () => {
    const plan = makePlan();
    const appt = add(plan, { title: 'Appointment', flexibility: 'fixed', durationMin: 120, scheduled: { start: at('16:30'), end: at('18:00') } });
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [appt.id], delayMin: 60 }));
    for (const p of result.proposals) {
      const after = p.candidate.activities.find((a) => a.id === appt.id)!;
      expect(after.scheduled!.end).toBeGreaterThan(plan.horizon.end);
      expect(p.status).toBe('infeasible');
    }
  });

  it('D45 rejects a report that targets a missing or closed activity', () => {
    const plan = makePlan();
    const a = add(plan, { title: 'Done', durationMin: 30, scheduled: { start: at('09:00'), end: at('09:30') } });
    complete(a, at('09:00'), at('09:30'));
    const missing = validateDisruption(plan, disruption(plan, { kind: 'cancelled', affectedIds: ['nope'] }));
    expect(missing.ok).toBe(false);
    const closed = validateDisruption(plan, disruption(plan, { kind: 'cancelled', affectedIds: [a.id] }));
    expect(closed.ok).toBe(false);
    const result = recover(plan, disruption(plan, { kind: 'cancelled', affectedIds: ['nope'] }));
    expect(result.proposals).toHaveLength(0);
    expect(result.error).toContain('no longer exists');
  });

  it('D43 treats a malicious title as plain text', () => {
    const plan = makePlan();
    const evil = add(plan, { title: '<img src=x onerror="alert(1)">', durationMin: 30 });
    expect(evil.title).toBe('<img src=x onerror="alert(1)">');
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [evil.id], delayMin: 10 }));
    expect(best(result).candidate.activities.find((a) => a.id === evil.id)!.title).toBe(evil.title);
    // No raw HTML injection points in the source tree.
    const root = join(process.cwd(), 'src');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry)) files.push(full);
      }
    };
    walk(root);
    const hits = files.filter((f) => /dangerouslySetInnerHTML|\beval\(|new Function\(/.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });

  it('D44 rejects invalid durations and empty titles before saving', () => {
    const plan = makePlan();
    add(plan, { title: 'Bad', durationMin: 30 }).durationMin = -5;
    expect(PlanSchema.safeParse(plan).success).toBe(false);
    const empty = makePlan();
    add(empty, { title: '   ' });
    expect(PlanSchema.safeParse(empty).success).toBe(false);
    const nan = makePlan();
    add(nan, { title: 'NaN', durationMin: 30 }).durationMin = Number.NaN;
    expect(PlanSchema.safeParse(nan).success).toBe(false);
  });
});

describe('validation and performance', () => {
  it('D33 rejects a candidate that changes completed or protected work', () => {
    const { plan, assignmentId } = lectureOverrunPlan();
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [assignmentId], delayMin: 20 }));
    const p = best(result);
    const tampered = structuredClone(p.candidate);
    const breakfast = tampered.activities.find((a) => a.title === 'Breakfast')!;
    breakfast.actualEnd = breakfast.actualEnd! + 60000;
    const check = validateCandidate(plan, null, tampered, NOW);
    expect(check.ok).toBe(false);
    expect(check.violations.join(' ')).toContain('Completed work');

    const tampered2 = structuredClone(p.candidate);
    const lunch = tampered2.activities.find((a) => a.title === 'Lunch')!;
    lunch.scheduled = { start: at('11:00'), end: at('11:45') };
    expect(validateCandidate(plan, null, tampered2, NOW).ok).toBe(false);
  });

  it('D34 rejects candidates with missing references or bad durations', () => {
    const { plan } = lectureOverrunPlan();
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [byTitle(plan, 'Walk').id], delayMin: 10 }));
    const p = best(result);
    const tampered = structuredClone(p.candidate);
    tampered.activities[0].dependencyIds = ['ghost'];
    expect(validateCandidate(plan, null, tampered, NOW).ok).toBe(false);
    const badDuration = structuredClone(p.candidate);
    badDuration.activities[2].remainingMin = -5;
    expect(validateCandidate(plan, null, badDuration, NOW).ok).toBe(false);
  });

  it('D35 plans 100 activities within the bounded budget', () => {
    const plan = makePlan({ horizon: { start: at('08:00'), end: at('20:00') } });
    for (let i = 0; i < 100; i++) {
      const startMin = 8 * 60 + (i % 50) * 12;
      add(plan, {
        title: `Task ${i}`,
        durationMin: 10,
        scheduled: { start: at('08:00') + startMin * 60000, end: at('08:00') + (startMin + 10) * 60000 },
      });
    }
    const started = performance.now();
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [plan.activities[0].id], delayMin: 30 }), { timeoutMs: 10000 });
    const elapsed = performance.now() - started;
    expect(result.proposals.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(1500);
  });

  it('D36 random plans only ever produce valid candidates', () => {
    let seed = 42;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let round = 0; round < 12; round++) {
      const plan = makePlan({ horizon: { start: at('08:00'), end: at('20:00') } });
      const count = 3 + Math.floor(rand() * 6);
      for (let i = 0; i < count; i++) {
        const dur = 15 + Math.floor(rand() * 60);
        const startMin = 8 * 60 + Math.floor(rand() * 600);
        add(plan, {
          title: `R${i}`,
          durationMin: dur,
          flexibility: rand() > 0.7 ? 'fixed' : 'flexible',
          priority: rand() > 0.7 ? 'optional' : 'important',
          scheduled: { start: at('08:00') + startMin * 60000, end: at('08:00') + (startMin + dur) * 60000 },
        });
      }
      const base = detectConflicts(plan);
      if (base.length > 0) continue;
      const target = plan.activities[0];
      const kinds: Disruption['kind'][] = ['delay', 'cancelled', 'reduced-capacity'];
      const kind = kinds[Math.floor(rand() * kinds.length)];
      const d =
        kind === 'delay'
          ? disruption(plan, { kind, affectedIds: [target.id], delayMin: 15 + Math.floor(rand() * 45) })
          : kind === 'cancelled'
            ? disruption(plan, { kind, affectedIds: [target.id] })
            : disruption(plan, { kind, capacityEnd: at('14:00') });
      const result = recover(plan, d);
      for (const p of result.proposals.filter((x) => x.status !== 'infeasible')) {
        expect(validateCandidate(plan, d, p.candidate, NOW).ok).toBe(true);
        const reserved = p.candidate.activities.map((a) => reservationOf(a)).filter((x): x is { start: number; end: number } => x !== null);
        for (let i = 0; i < reserved.length; i++) {
          for (let j = i + 1; j < reserved.length; j++) {
            expect(overlaps(reserved[i], reserved[j])).toBe(false);
          }
        }
      }
    }
  });

  it('produces explanations and diffs with no hidden changed rows', () => {
    const { plan, assignmentId } = lectureOverrunPlan();
    const result = recover(plan, disruption(plan, { kind: 'delay', affectedIds: [assignmentId], delayMin: 30 }));
    const p = best(result);
    const changes = diffPlans(plan, p.candidate);
    expect(changes.length).toBe(p.candidate.activities.length);
    expect(p.changes.length).toBe(p.candidate.activities.length);
  });
});

describe('time zone integrity', () => {
  it('keeps the plan time zone and date', () => {
    const { plan, assignmentId } = lectureOverrunPlan();
    const p = best(recover(plan, disruption(plan, { kind: 'delay', affectedIds: [assignmentId], delayMin: 15 })));
    expect(p.candidate.timeZone).toBe(TZ);
    expect(p.candidate.localDate).toBe(DATE);
  });
});
