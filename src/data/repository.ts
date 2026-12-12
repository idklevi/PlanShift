import type { DataStore, StoreTx } from './store';
import { isQuotaError } from './db';
import { buildRevision, buildRestore, buildUndo, canUndo } from '../domain/revisions';
import { validateCandidate, validatePlanStructure } from '../domain/validate';
import { instantiateRoutine } from '../domain/routines';
import {
  BackupSchema,
  DEFAULT_PREFERENCES,
  LIMITS,
  PlanSchema,
  PreferencesSchema,
  type Backup,
  type Disruption,
  type Draft,
  type Evidence,
  type ID,
  type Plan,
  type Preferences,
  type Proposal,
  type Revision,
  type Routine,
  type Settings,
} from '../domain/schemas';

export interface Clock {
  now(): number;
  id(): string;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  id: () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `id-${Math.random().toString(36).slice(2)}`),
};

export type RepoErrorCode = 'stale' | 'invalid' | 'missing' | 'quota' | 'storage' | 'conflict' | 'undo_blocked' | 'limit';

export class RepoError extends Error {
  code: RepoErrorCode;
  details: string[];
  constructor(code: RepoErrorCode, message: string, details: string[] = []) {
    super(message);
    this.name = 'RepoError';
    this.code = code;
    this.details = details;
  }
}

function wrap(err: unknown): never {
  if (err instanceof RepoError) throw err;
  if (isQuotaError(err)) {
    throw new RepoError('quota', 'Your browser storage is full, so this change was not saved. Export a backup and remove old days.');
  }
  throw new RepoError('storage', `This change was not saved: ${err instanceof Error ? err.message : String(err)}`);
}

function assertPlan(plan: Plan, allowConflicts: boolean): void {
  const parsed = PlanSchema.safeParse(plan);
  if (!parsed.success) {
    throw new RepoError(
      'invalid',
      'This plan has a problem and was not saved.',
      parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || 'plan'}: ${i.message}`),
    );
  }
  const structural = validatePlanStructure(plan);
  const blocking = structural.issues.filter((i) => allowConflicts ? !['overlap'].includes(i.code) : true);
  if (blocking.length > 0) {
    throw new RepoError('invalid', 'This plan has a problem and was not saved.', blocking.map((i) => i.message));
  }
}

export interface MutateOptions {
  summary?: string;
  allowConflicts?: boolean;
  kind?: Revision['kind'];
}

export class Repository {
  constructor(
    private readonly store: DataStore,
    private readonly clock: Clock = systemClock,
  ) {}

  get mode(): 'indexeddb' | 'memory' {
    return this.store.kind;
  }

  private run<T>(fn: (tx: StoreTx) => Promise<T>): Promise<T> {
    return this.store.tx(fn).catch(wrap);
  }

  async init(timeZone: string, preferences: Preferences = DEFAULT_PREFERENCES): Promise<Settings> {
    return this.run(async (tx) => {
      const existing = await tx.getSettings();
      if (existing) {
        const parsedPrefs = PreferencesSchema.safeParse(existing.defaultPreferences);
        if (parsedPrefs.success && JSON.stringify(parsedPrefs.data) !== JSON.stringify(existing.defaultPreferences)) {
          const migrated: Settings = { ...existing, defaultPreferences: parsedPrefs.data, updatedAt: this.clock.now() };
          await tx.putSettings(migrated);
          return migrated;
        }
        return existing;
      }
      const settings: Settings = {
        id: 'app',
        timeZone,
        hour12: false,
        onboarded: false,
        aiEnabled: false,
        aiShareConsentVersion: null,
        defaultPreferences: preferences,
        samplePlanIds: [],
        installPromptDismissedAt: null,
        notificationsAsked: false,
        updatedAt: this.clock.now(),
      };
      await tx.putSettings(settings);
      return settings;
    });
  }

  async getSettings(): Promise<Settings> {
    return this.run(async (tx) => {
      const s = await tx.getSettings();
      if (!s) throw new RepoError('missing', 'Settings are missing.');
      return s;
    });
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    return this.run(async (tx) => {
      const next = { ...settings, updatedAt: this.clock.now() };
      await tx.putSettings(next);
      return next;
    });
  }

  async listPlans(): Promise<Plan[]> {
    return this.run(async (tx) => (await tx.allPlans()).sort((a, b) => a.localDate.localeCompare(b.localDate)));
  }

  async getPlan(id: ID): Promise<Plan | null> {
    const plan = await this.run(async (tx) => tx.getPlan(id));
    if (!plan) return null;
    const parsed = PlanSchema.safeParse(plan);
    if (!parsed.success) {
      // Record the problem in its own transaction so the marker survives the throw.
      await this.run(async (tx) =>
        tx.putMeta({ key: `corrupt:plan:${id}`, value: parsed.error.issues.slice(0, 5).map((i) => i.message), updatedAt: this.clock.now() }),
      );
      throw new RepoError('invalid', 'A saved day could not be read. It has been left untouched so you can export it.');
    }
    return parsed.data;
  }

  async getPlanForDate(date: string): Promise<Plan | null> {
    return this.run(async (tx) => {
      const plan = await tx.planByDate(date);
      if (!plan) return null;
      const parsed = PlanSchema.safeParse(plan);
      return parsed.success ? parsed.data : null;
    });
  }

  async createPlan(input: {
    localDate: string;
    timeZone: string;
    horizon: { start: number; end: number };
    preferences: Preferences;
    activities?: Plan['activities'];
    resources?: Plan['resources'];
    synthetic?: boolean;
    syntheticLabel?: string;
    demoNow?: number;
    demoScenario?: string;
  }): Promise<Plan> {
    const now = this.clock.now();
    const plan: Plan = {
      id: this.clock.id(),
      localDate: input.localDate,
      timeZone: input.timeZone,
      horizon: input.horizon,
      revision: 0,
      activities: (input.activities ?? []).map((a) => ({ ...a, planId: a.planId || 'pending' })),
      resources: input.resources ?? [],
      preferences: input.preferences,
      createdAt: now,
      updatedAt: now,
      synthetic: input.synthetic,
      syntheticLabel: input.syntheticLabel,
      demoNow: input.demoNow,
      demoScenario: input.demoScenario,
    };
    plan.activities = plan.activities.map((a) => ({ ...a, planId: plan.id }));
    assertPlan(plan, true);
    return this.run(async (tx) => {
      const existing = await tx.planByDate(plan.localDate);
      if (existing) throw new RepoError('conflict', 'There is already a plan for this day.');
      await tx.putPlan(plan);
      await tx.addRevision({
        id: this.clock.id(),
        planId: plan.id,
        revision: 0,
        previousRevision: -1,
        committedAt: now,
        kind: 'create',
        before: null,
        after: plan,
        summary: 'Plan created',
      });
      return plan;
    });
  }

  /** Read-modify-write with an optimistic revision check and history snapshot. */
  async mutatePlan(planId: ID, mutate: (draft: Plan) => void, opts: MutateOptions = {}): Promise<Plan> {
    const now = this.clock.now();
    return this.run(async (tx) => {
      const current = await tx.getPlan(planId);
      if (!current) throw new RepoError('missing', 'This day no longer exists.');
      const draft: Plan = structuredClone(current);
      mutate(draft);
      draft.revision = current.revision + 1;
      draft.updatedAt = now;
      assertPlan(draft, opts.allowConflicts ?? false);
      const built = buildRevision(current, draft, opts.kind ?? 'edit', now, () => this.clock.id(), { summary: opts.summary });
      await tx.putPlan(built.plan);
      await tx.addRevision(built.revision);
      await prune(tx, planId);
      return built.plan;
    });
  }

  async commitProposal(proposal: Proposal, disruption: Disruption): Promise<{ plan: Plan; revision: Revision }> {
    const now = this.clock.now();
    return this.run(async (tx) => {
      const current = await tx.getPlan(proposal.planId);
      if (!current) throw new RepoError('missing', 'This day no longer exists.');
      if (current.revision !== proposal.baseRevision) {
        throw new RepoError('stale', 'The plan changed while you were reviewing. Please calculate again.');
      }
      if (!current.synthetic && proposal.validUntil && now > proposal.validUntil + 5 * 60000) {
        throw new RepoError('stale', 'This suggestion is too old to apply safely. Please calculate again.');
      }
      if (proposal.status === 'infeasible') {
        throw new RepoError('invalid', 'This version still has a conflict, so it cannot be saved as a valid recovery.');
      }
      const check = validateCandidate(current, disruption, proposal.candidate, now);
      if (!check.ok) {
        throw new RepoError('invalid', 'This version did not pass the safety checks and was not saved.', check.violations);
      }
      const after: Plan = {
        ...structuredClone(proposal.candidate),
        revision: current.revision + 1,
        updatedAt: now,
      };
      const built = buildRevision(current, after, 'recovery', now, () => this.clock.id(), {
        disruptionId: disruption.id,
        proposalId: proposal.id,
        summary: `${proposal.strategyLabel}: ${proposal.changes.filter((c) => c.kind !== 'unchanged').length} changes`,
      });
      await tx.putPlan(built.plan);
      await tx.addRevision(built.revision);
      await tx.addDisruption(disruption);
      await tx.deleteDraft(`recovery:${proposal.planId}`);
      await prune(tx, proposal.planId);
      return { plan: built.plan, revision: built.revision };
    });
  }

  /** Record the report without applying any schedule change. */
  async recordDisruptionOnly(disruption: Disruption, summary: string): Promise<void> {
    const now = this.clock.now();
    await this.run(async (tx) => {
      const current = await tx.getPlan(disruption.planId);
      if (!current) throw new RepoError('missing', 'This day no longer exists.');
      if (current.revision !== disruption.baseRevision) {
        throw new RepoError('stale', 'The plan changed. Please report the change again.');
      }
      await tx.addDisruption(disruption);
      const after: Plan = { ...structuredClone(current), revision: current.revision + 1, updatedAt: now };
      const built = buildRevision(current, after, 'edit', now, () => this.clock.id(), {
        disruptionId: disruption.id,
        summary,
      });
      await tx.putPlan(built.plan);
      await tx.addRevision(built.revision);
      await tx.deleteDraft(`recovery:${disruption.planId}`);
    });
  }

  async undo(planId: ID): Promise<Plan> {
    const now = this.clock.now();
    return this.run(async (tx) => {
      const current = await tx.getPlan(planId);
      if (!current) throw new RepoError('missing', 'This day no longer exists.');
      const revisions = await tx.revisionsFor(planId);
      const check = canUndo(current, revisions);
      if (!check.allowed) throw new RepoError('undo_blocked', check.reason ?? 'Undo is not available.');
      const built = buildUndo(current, revisions, now, () => this.clock.id());
      await tx.putPlan(built.plan);
      await tx.addRevision(built.revision);
      await prune(tx, planId);
      return built.plan;
    });
  }

  async restore(planId: ID, snapshot: Plan): Promise<Plan> {
    const now = this.clock.now();
    return this.run(async (tx) => {
      const current = await tx.getPlan(planId);
      if (!current) throw new RepoError('missing', 'This day no longer exists.');
      const built = buildRestore(current, snapshot, now, () => this.clock.id());
      await tx.putPlan(built.plan);
      await tx.addRevision(built.revision);
      await prune(tx, planId);
      return built.plan;
    });
  }

  async listRevisions(planId: ID): Promise<Revision[]> {
    return this.run(async (tx) => (await tx.revisionsFor(planId)).sort((a, b) => b.revision - a.revision));
  }

  async listDisruptions(planId: ID): Promise<Disruption[]> {
    return this.run(async (tx) => (await tx.disruptionsFor(planId)).sort((a, b) => b.occurredAt - a.occurredAt));
  }

  async saveDraft(draft: Omit<Draft, 'updatedAt'>): Promise<void> {
    await this.run(async (tx) => tx.putDraft({ ...draft, updatedAt: this.clock.now() }));
  }

  async getDraft(id: string): Promise<Draft | null> {
    return this.run(async (tx) => (await tx.getDraft(id)) ?? null);
  }

  async clearDraft(id: string): Promise<void> {
    await this.run(async (tx) => tx.deleteDraft(id));
  }

  async listRoutines(): Promise<Routine[]> {
    return this.run(async (tx) => (await tx.allRoutines()).sort((a, b) => a.name.localeCompare(b.name)));
  }

  async saveRoutine(routine: Routine): Promise<Routine> {
    const next = { ...routine, updatedAt: this.clock.now() };
    await this.run(async (tx) => tx.putRoutine(next));
    return next;
  }

  async deleteRoutine(id: ID): Promise<void> {
    await this.run(async (tx) => tx.deleteRoutine(id));
  }

  async applyRoutine(planId: ID, routineId: ID): Promise<{ plan: Plan; issues: string[] }> {
    const now = this.clock.now();
    const routine = await this.run(async (tx) => tx.getRoutine(routineId));
    if (!routine) throw new RepoError('missing', 'That routine no longer exists.');
    let issues: string[] = [];
    const plan = await this.mutatePlan(
      planId,
      (draft) => {
        if (draft.activities.length + routine.activities.length > LIMITS.activitiesPerPlan) {
          throw new RepoError('limit', `A day can hold up to ${LIMITS.activitiesPerPlan} activities.`);
        }
        const result = instantiateRoutine(routine, draft, now, () => this.clock.id());
        draft.activities.push(...result.activities);
        draft.resources.push(...result.resources);
        issues = result.issues;
      },
      { summary: `Applied routine “${routine.name}”`, allowConflicts: true },
    );
    return { plan, issues };
  }

  async saveEvidence(e: Evidence): Promise<void> {
    await this.run(async (tx) => tx.putEvidence(e));
  }

  async listEvidence(): Promise<Evidence[]> {
    return this.run(async (tx) => tx.allEvidence());
  }

  async exportBackup(includeHistory = true): Promise<Backup> {
    const now = this.clock.now();
    return this.run(async (tx) => {
      const plans = await tx.allPlans();
      const revisions: Revision[] = [];
      const disruptions: Disruption[] = [];
      if (includeHistory) {
        for (const p of plans) {
          revisions.push(...(await tx.revisionsFor(p.id)));
          disruptions.push(...(await tx.disruptionsFor(p.id)));
        }
      }
      const settings = await tx.getSettings();
      return {
        app: 'planshift' as const,
        version: 1 as const,
        exportedAt: now,
        plans,
        routines: await tx.allRoutines(),
        settings,
        includeHistory,
        revisions: includeHistory ? revisions : undefined,
        evidence: await tx.allEvidence(),
        disruptions: includeHistory ? disruptions : undefined,
      };
    });
  }

  async inspectImport(text: string): Promise<{ backup: Backup; planCount: number; routineCount: number; existing: number; error: string | null }> {
    if (text.length > LIMITS.backupBytes) {
      return { backup: null as unknown as Backup, planCount: 0, routineCount: 0, existing: 0, error: 'This backup is too large (over 5 MB).' };
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return { backup: null as unknown as Backup, planCount: 0, routineCount: 0, existing: 0, error: 'This file is not valid JSON.' };
    }
    const parsed = BackupSchema.safeParse(json);
    if (!parsed.success) {
      return {
        backup: null as unknown as Backup,
        planCount: 0,
        routineCount: 0,
        existing: 0,
        error: `This backup does not match the expected format: ${parsed.error.issues[0]?.message ?? 'invalid data'}`,
      };
    }
    const ids = new Set(parsed.data.plans.map((p) => p.id));
    if (ids.size !== parsed.data.plans.length) {
      return { backup: parsed.data, planCount: 0, routineCount: 0, existing: 0, error: 'The backup contains duplicate plan IDs.' };
    }
    const existing = await this.run(async (tx) => (await tx.allPlans()).length);
    return { backup: parsed.data, planCount: parsed.data.plans.length, routineCount: parsed.data.routines.length, existing, error: null };
  }

  async importBackup(backup: Backup, mode: 'replace' | 'merge'): Promise<void> {
    const parsed = BackupSchema.parse(backup);
    await this.run(async (tx) => {
      if (mode === 'replace') await tx.clearUserData();
      const existing = new Map((await tx.allPlans()).map((p) => [p.id, p]));
      for (const p of parsed.plans) {
        const current = existing.get(p.id);
        if (current && current.revision > p.revision) continue;
        await tx.putPlan(p);
      }
      for (const r of parsed.routines) await tx.putRoutine(r);
      for (const e of parsed.evidence ?? []) await tx.putEvidence(e);
      for (const r of parsed.revisions ?? []) {
        const revisions = await tx.revisionsFor(r.planId);
        if (!revisions.some((x) => x.id === r.id)) await tx.addRevision(r);
      }
      for (const d of parsed.disruptions ?? []) await tx.addDisruption(d);
      if (parsed.settings) await tx.putSettings(parsed.settings);
    });
  }

  async clearAll(): Promise<void> {
    await this.run(async (tx) => tx.clearUserData());
  }

  async getMeta(key: string): Promise<unknown> {
    return this.run(async (tx) => (await tx.getMeta(key))?.value ?? null);
  }
}

async function prune(tx: StoreTx, planId: ID): Promise<void> {
  const revisions = await tx.revisionsFor(planId);
  if (revisions.length <= LIMITS.revisionsRetained) return;
  const excess = revisions.slice(0, revisions.length - LIMITS.revisionsRetained).map((r) => r.id);
  await tx.deleteRevisions(excess);
}
