import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PlanShiftDB } from '../../src/data/db';
import { DexieStore, MemoryStore } from '../../src/data/store';
import { RepoError, Repository, type Clock } from '../../src/data/repository';
import { computeRecovery } from '../../src/domain/planner';
import { routineFromPlan } from '../../src/domain/routines';
import { DEFAULT_PREFERENCES, LIMITS, type Plan, type Proposal } from '../../src/domain/schemas';
import { addDaysLocal, dayHorizon } from '../../src/domain/time';
import { at, disruption, lectureOverrunPlan, NOW, resetIds, TZ, DATE } from '../fixtures/build';

let dbCounter = 0;
const databases: PlanShiftDB[] = [];

function clock(start = NOW): Clock & { set: (t: number) => void; advance: (ms: number) => void } {
  let t = start;
  let n = 0;
  return {
    now: () => t,
    id: () => `t-${++n}`,
    set: (v: number) => {
      t = v;
    },
    advance: (ms: number) => {
      t += ms;
    },
  };
}

function freshDb(): PlanShiftDB {
  const name = `planshift-test-${Date.now()}-${++dbCounter}`;
  const database = new PlanShiftDB(name);
  databases.push(database);
  return database;
}

async function setup() {
  const database = freshDb();
  const repo = new Repository(new DexieStore(database), clock());
  await repo.init(TZ, DEFAULT_PREFERENCES);
  return { database, repo };
}

async function createPlanFromFixture(repo: Repository, date = DATE) {
  const { plan } = lectureOverrunPlan();
  const created = await repo.createPlan({
    localDate: date,
    timeZone: TZ,
    horizon: dayHorizon(date, TZ, '08:00', '18:00'),
    preferences: DEFAULT_PREFERENCES,
    activities: plan.activities,
    resources: plan.resources,
  });
  return created;
}

function proposalFor(base: Plan, opts: { id?: string; validUntil?: number } = {}): { proposal: Proposal; disruption: ReturnType<typeof disruption> } {
  const target = base.activities.find((a) => a.title === 'Assignment')!;
  const d = disruption(base, { kind: 'delay', affectedIds: [target.id], delayMin: 20 });
  let n = 0;
  const result = computeRecovery({ base, disruption: d, now: NOW, idGen: () => opts.id ?? `prop-${++n}`, options: { timeoutMs: 5000 } });
  const proposal = result.proposals.find((p) => p.status !== 'infeasible') ?? result.proposals[0];
  if (!proposal) throw new Error('no proposal');
  proposal.validUntil = opts.validUntil ?? NOW + 10 * 60000;
  return { proposal, disruption: d };
}

beforeEach(() => {
  resetIds();
});

afterEach(async () => {
  for (const database of databases.splice(0)) {
    database.close();
    await database.delete();
  }
});

describe('persistence and revisions', () => {
  it('fills new 2.0 preferences when older settings are opened', async () => {
    const database = freshDb();
    const store = new DexieStore(database);
    const legacyPrefs = { ...DEFAULT_PREFERENCES } as Record<string, unknown>;
    delete legacyPrefs.experience;
    delete legacyPrefs.progressVisible;
    delete legacyPrefs.colorIntensity;
    await database.settings.put({
      id: 'app',
      timeZone: TZ,
      hour12: false,
      onboarded: true,
      aiEnabled: false,
      aiShareConsentVersion: null,
      defaultPreferences: legacyPrefs as unknown as typeof DEFAULT_PREFERENCES,
      samplePlanIds: [],
      installPromptDismissedAt: null,
      notificationsAsked: false,
      updatedAt: NOW,
    });
    const repo = new Repository(store, clock());
    const settings = await repo.init(TZ, DEFAULT_PREFERENCES);
    expect(settings.onboarded).toBe(true);
    expect(settings.defaultPreferences.experience).toBe('standard');
    expect(settings.defaultPreferences.progressVisible).toBe(true);
    expect(settings.defaultPreferences.colorIntensity).toBe('full');
  });

  it('D01 persists a plan across database re-open', async () => {
    const database = freshDb();
    const repo = new Repository(new DexieStore(database), clock());
    await repo.init(TZ, DEFAULT_PREFERENCES);
    const created = await createPlanFromFixture(repo);
    database.close();
    const reopened = new PlanShiftDB(database.name);
    databases.push(reopened);
    const repo2 = new Repository(new DexieStore(reopened), clock());
    const loaded = await repo2.getPlan(created.id);
    expect(loaded?.activities).toHaveLength(created.activities.length);
    expect(await repo2.getPlanForDate(DATE)).not.toBeNull();
    expect((await repo2.listRevisions(created.id)).length).toBe(1);
  });

  it('D08 commit keeps completed work and records a recovery revision', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const { proposal, disruption: d } = proposalFor(base);
    const { plan, revision } = await repo.commitProposal(proposal, d);
    expect(revision.kind).toBe('recovery');
    expect(plan.revision).toBe(1);
    const breakfastBefore = base.activities.find((a) => a.title === 'Breakfast')!;
    const breakfastAfter = plan.activities.find((a) => a.id === breakfastBefore.id)!;
    expect(breakfastAfter.status).toBe('completed');
    expect(breakfastAfter.actualEnd).toBe(breakfastBefore.actualEnd);
    expect((await repo.listDisruptions(plan.id)).length).toBe(1);
  });

  it('D37 rejects a second acceptance of the same stale proposal', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const { proposal, disruption: d } = proposalFor(base);
    await repo.commitProposal(proposal, d);
    await expect(repo.commitProposal(proposal, d)).rejects.toMatchObject({ code: 'stale' });
    const plan = await repo.getPlan(base.id);
    expect(plan!.revision).toBe(1);
  });

  it('rejects an expired proposal', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const { proposal, disruption: d } = proposalFor(base);
    (repo as unknown as { clock: { advance: (ms: number) => void } }).clock.advance(20 * 60000);
    await expect(repo.commitProposal(proposal, d)).rejects.toMatchObject({ code: 'stale' });
  });

  it('D38 refuses a tampered candidate', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const { proposal, disruption: d } = proposalFor(base);
    const lunch = proposal.candidate.activities.find((a) => a.title === 'Lunch')!;
    lunch.scheduled = { start: at('11:00'), end: at('11:45') };
    await expect(repo.commitProposal(proposal, d)).rejects.toMatchObject({ code: 'invalid' });
    const plan = await repo.getPlan(base.id);
    expect(plan!.revision).toBe(0);
  });

  it('D39 undo restores the previous schedule as a new revision', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const { proposal, disruption: d } = proposalFor(base);
    const committed = await repo.commitProposal(proposal, d);
    const undone = await repo.undo(base.id);
    expect(undone.revision).toBe(committed.plan.revision + 1);
    expect(undone.activities).toEqual(base.activities);
    const revisions = await repo.listRevisions(base.id);
    expect(revisions[0].kind).toBe('undo');
    await expect(repo.undo(base.id)).rejects.toMatchObject({ code: 'undo_blocked' });
  });

  it('blocks undo after new completions', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const { proposal, disruption: d } = proposalFor(base);
    await repo.commitProposal(proposal, d);
    await repo.mutatePlan(base.id, (draft) => {
      const walk = draft.activities.find((a) => a.title === 'Walk')!;
      walk.status = 'completed';
      walk.actualStart = at('15:00');
      walk.actualEnd = at('15:30');
      walk.remainingMin = 0;
    });
    await expect(repo.undo(base.id)).rejects.toMatchObject({ code: 'undo_blocked' });
  });

  it('restores an explicit older snapshot', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const { proposal, disruption: d } = proposalFor(base);
    await repo.commitProposal(proposal, d);
    const restored = await repo.restore(base.id, base);
    expect(restored.revision).toBe(2);
    expect(restored.activities).toEqual(base.activities);
    expect((await repo.listRevisions(base.id))[0].kind).toBe('restore');
  });

  it('records a disruption without changing the schedule', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const target = base.activities.find((a) => a.title === 'Walk')!;
    const d = disruption(base, { kind: 'cancelled', affectedIds: [target.id] });
    await repo.recordDisruptionOnly(d, 'Reported only');
    const plan = await repo.getPlan(base.id);
    expect(plan!.revision).toBe(1);
    expect(plan!.activities).toEqual(base.activities);
    expect((await repo.listDisruptions(base.id)).length).toBe(1);
  });

  it('prunes history to the retention limit', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    for (let i = 0; i < LIMITS.revisionsRetained + 5; i++) {
      await repo.mutatePlan(base.id, (draft) => {
        draft.preferences.allowOptionalDeferral = i % 2 === 0;
      });
    }
    const revisions = await repo.listRevisions(base.id);
    expect(revisions.length).toBe(LIMITS.revisionsRetained);
    expect(revisions[0].revision).toBe(base.revision + LIMITS.revisionsRetained + 5);
  });

  it('rejects invalid edits before saving', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    await expect(
      repo.mutatePlan(base.id, (draft) => {
        draft.activities[0].durationMin = -10;
      }),
    ).rejects.toMatchObject({ code: 'invalid' });
    const unchanged = await repo.getPlan(base.id);
    expect(unchanged!.revision).toBe(0);
  });

  it('rolls back a failed transaction', async () => {
    const database = freshDb();
    const store = new DexieStore(database);
    const repo = new Repository(store, clock());
    await repo.init(TZ, DEFAULT_PREFERENCES);
    const base = await createPlanFromFixture(repo);
    await expect(
      store.tx(async (tx) => {
        const plan = await tx.getPlan(base.id);
        await tx.putPlan({ ...plan!, revision: 99 });
        throw new Error('simulated failure');
      }),
    ).rejects.toThrow('simulated failure');
    const reloaded = await repo.getPlan(base.id);
    expect(reloaded!.revision).toBe(0);
  });

  it('D40 leaves a corrupt record untouched and reports it', async () => {
    const { database, repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const store = new DexieStore(database);
    await store.tx(async (tx) => {
      const plan = await tx.getPlan(base.id);
      await tx.putPlan({ ...plan!, activities: [{ ...plan!.activities[0], durationMin: -5 }] });
    });
    await expect(repo.getPlan(base.id)).rejects.toMatchObject({ code: 'invalid' });
    const marker = await repo.getMeta(`corrupt:plan:${base.id}`);
    expect(Array.isArray(marker)).toBe(true);
    const raw = await database.plans.get(base.id);
    expect(raw!.activities[0].durationMin).toBe(-5);
  });

  it('backs up and restores everything', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const { proposal, disruption: d } = proposalFor(base);
    await repo.commitProposal(proposal, d);
    const routine = routineFromPlan(base, 'Morning', [base.activities[0].id], NOW, () => 'r-act-1');
    await repo.saveRoutine(routine);
    const backup = await repo.exportBackup(true);
    expect(backup.plans).toHaveLength(1);
    expect(backup.revisions!.length).toBeGreaterThan(0);

    await repo.clearAll();
    expect(await repo.listPlans()).toHaveLength(0);

    await repo.importBackup(JSON.parse(JSON.stringify(backup)), 'replace');
    const plans = await repo.listPlans();
    expect(plans).toHaveLength(1);
    expect(plans[0].revision).toBe(1);
    expect((await repo.listRoutines())).toHaveLength(1);
    expect((await repo.listRevisions(base.id)).length).toBeGreaterThan(0);
  });

  it('merges without overwriting newer local work', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const backup = await repo.exportBackup(true);
    const newer = await repo.mutatePlan(base.id, (draft) => {
      draft.preferences.allowOptionalDeferral = false;
    });
    await repo.importBackup(backup, 'merge');
    const plan = await repo.getPlan(base.id);
    expect(plan!.revision).toBe(newer.revision);
  });

  it('rejects malformed and duplicate imports with a readable error', async () => {
    const { repo } = await setup();
    await createPlanFromFixture(repo);
    const notJson = await repo.inspectImport('{oops');
    expect(notJson.error).toContain('not valid JSON');
    const wrongShape = await repo.inspectImport(JSON.stringify({ app: 'other' }));
    expect(wrongShape.error).toContain('does not match');
    const backup = await repo.exportBackup(true);
    const duplicated = { ...backup, plans: [backup.plans[0], backup.plans[0]] };
    const dup = await repo.inspectImport(JSON.stringify(duplicated));
    expect(dup.error).toContain('duplicate');
  });

  it('applies a routine with fresh IDs and remapped dependencies', async () => {
    const { repo } = await setup();
    const base = await createPlanFromFixture(repo);
    const routine = routineFromPlan(base, 'Morning', [base.activities[0].id, base.activities[1].id], NOW, (() => {
      let n = 0;
      return () => `r-${++n}`;
    })());
    await repo.saveRoutine(routine);
    const nextDate = addDaysLocal(DATE, 1);
    const next = await repo.createPlan({
      localDate: nextDate,
      timeZone: TZ,
      horizon: dayHorizon(nextDate, TZ, '08:00', '18:00'),
      preferences: DEFAULT_PREFERENCES,
    });
    const { plan, issues } = await repo.applyRoutine(next.id, routine.id);
    expect(issues).toEqual([]);
    expect(plan.activities.length).toBe(2);
    const added = plan.activities.slice(-2);
    expect(added.every((a) => a.source === 'routine' && a.templateId === routine.id)).toBe(true);
    expect(new Set(plan.activities.map((a) => a.id)).size).toBe(plan.activities.length);
  });

  it('creates one plan per day', async () => {
    const { repo } = await setup();
    await createPlanFromFixture(repo);
    await expect(createPlanFromFixture(repo)).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('memory fallback', () => {
  it('behaves like the real store for a full recovery cycle', async () => {
    const repo = new Repository(new MemoryStore(), clock());
    expect(repo.mode).toBe('memory');
    await repo.init(TZ, DEFAULT_PREFERENCES);
    const base = await createPlanFromFixture(repo);
    const { proposal, disruption: d } = proposalFor(base);
    const committed = await repo.commitProposal(proposal, d);
    const undone = await repo.undo(base.id);
    expect(undone.activities).toEqual(base.activities);
    expect((await repo.listRevisions(base.id))[0].kind).toBe('undo');
    const backup = await repo.exportBackup(true);
    await repo.clearAll();
    expect(await repo.listPlans()).toHaveLength(0);
    await repo.importBackup(backup, 'replace');
    const plans = await repo.listPlans();
    expect(plans).toHaveLength(1);
    expect(plans[0].revision).toBe(committed.plan.revision + 1);
  });

  it('rolls back failed transactions', async () => {
    const store = new MemoryStore();
    const repo = new Repository(store, clock());
    await repo.init(TZ, DEFAULT_PREFERENCES);
    const base = await createPlanFromFixture(repo);
    await expect(
      store.tx(async (tx) => {
        await tx.putPlan({ ...base, revision: 5 });
        throw new RepoError('storage', 'boom');
      }),
    ).rejects.toThrow('boom');
    expect((await repo.getPlan(base.id))!.revision).toBe(0);
  });
});
