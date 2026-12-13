import { useSyncExternalStore } from 'react';
import { DexieStore, MemoryStore } from '../data/store';
import { openDatabase } from '../data/db';
import { Repository, RepoError, systemClock } from '../data/repository';
import { buildSample, SAMPLE_FIXTURES, sampleDisruptionFor } from '../data/seed';
import { blankPlan, newActivity, type NewActivityInput } from '../domain/factory';
import { computeRecovery, nextActionFor } from '../domain/planner';
import { instantiateRoutine, routineFromPlan } from '../domain/routines';
import { detectTimeZone, dayHorizon, localDateOf } from '../domain/time';
import { validateCandidate, validatePlanStructure } from '../domain/validate';
import { changedChanges, conflictIdsOf, diffPlans } from '../domain/diff';
import { canUndo } from '../domain/revisions';
import { candidateSignature } from '../domain/rank';
import type {
  Activity,
  CheckinResponse,
  Disruption,
  DisruptionKind,
  ID,
  Plan,
  Proposal,
  Resource,
  Revision,
  Routine,
  Settings,
  Status,
} from '../domain/schemas';
import { DEFAULT_PREFERENCES } from '../domain/schemas';
import type { Capabilities, InterpretResult } from '../integrations/ai';
import { fetchCapabilities } from '../integrations/ai';
import type { TrainService, TransportMeta } from '../integrations/transport';
import type { ValidationIssue } from '../domain/validate';

export type MessageKind = 'info' | 'error' | 'success';

export interface AppMessage {
  id: number;
  text: string;
  kind: MessageKind;
  details?: string[];
}

export interface RecoverySession {
  planId: ID;
  disruption: Disruption | null;
  proposals: Proposal[];
  selectedId: ID | null;
  error: string | null;
  baseConflicts: ValidationIssue[];
  computing: boolean;
  interpretation: InterpretResult | null;
  truncated: boolean;
  /** Recovery opened from a particular activity keeps that activity as context. */
  contextActivityId: ID | null;
  presetKind: DisruptionKind | null;
  presetDelayMin: number | null;
  presetResourceId: string | null;
  presetAvailabilityUnknown: boolean;
}

export interface CompletionInfo {
  planId: ID;
  revision: number;
  nextTitle: string | null;
  nextKind: string;
  nextAt: number | null;
  afterTitle: string | null;
  afterAt: number | null;
}

export interface AppState {
  ready: boolean;
  bootError: string | null;
  storageMode: 'indexeddb' | 'memory';
  settings: Settings | null;
  planDate: string;
  plan: Plan | null;
  revisions: Revision[];
  routines: Routine[];
  capabilities: Capabilities | null;
  capabilitiesCheckedAt: number | null;
  busy: boolean;
  message: AppMessage | null;
  recovery: RecoverySession | null;
  lastUndo: { planId: ID; revision: number } | null;
  completion: CompletionInfo | null;
  online: boolean;
  updateReady: boolean;
}

function initialState(): AppState {
  return {
    ready: false,
    bootError: null,
    storageMode: 'indexeddb',
    settings: null,
    planDate: '',
    plan: null,
    revisions: [],
    routines: [],
    capabilities: null,
    capabilitiesCheckedAt: null,
    busy: false,
    message: null,
    recovery: null,
    lastUndo: null,
    completion: null,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    updateReady: false,
  };
}

export class PlanShiftStore {
  private state: AppState = initialState();
  private listeners = new Set<() => void>();
  private messageCounter = 0;
  private messageTimer: ReturnType<typeof setTimeout> | null = null;
  private repo: Repository | null = null;
  private initStarted = false;
  private idGen: () => string = () => systemClock.id();

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): AppState => this.state;

  private set(partial: Partial<AppState>): void {
    this.state = { ...this.state, ...partial };
    for (const fn of this.listeners) fn();
  }

  private toast(text: string, kind: MessageKind = 'info', details?: string[]): void {
    this.messageCounter++;
    const message = { id: this.messageCounter, text, kind, details };
    this.set({ message });
    if (this.messageTimer) clearTimeout(this.messageTimer);
    this.messageTimer = setTimeout(() => this.set({ message: null }), kind === 'error' ? 9000 : 6000);
  }

  dismissMessage = (): void => {
    if (this.messageTimer) clearTimeout(this.messageTimer);
    this.set({ message: null });
  };

  setOnline = (online: boolean): void => {
    this.set({ online });
  };

  setUpdateReady = (ready: boolean): void => {
    this.set({ updateReady: ready });
  };

  private getRepo(): Repository {
    if (!this.repo) throw new Error('Storage is not ready yet.');
    return this.repo;
  }

  private reportError(err: unknown, prefix?: string): void {
    if (err instanceof RepoError) {
      this.toast(prefix ? `${prefix} ${err.message}` : err.message, 'error', err.details);
    } else {
      this.toast(`${prefix ? `${prefix} ` : ''}${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  async init(): Promise<void> {
    if (this.initStarted) return;
    this.initStarted = true;
    try {
      const opened = await openDatabase();
      const store = opened.ok ? new DexieStore() : new MemoryStore();
      this.repo = new Repository(store);
      const settings = await this.repo.init(detectTimeZone(), DEFAULT_PREFERENCES);
      const today = localDateOf(Date.now(), settings.timeZone);
      this.set({
        ready: true,
        storageMode: store.kind,
        settings,
        planDate: today,
        bootError: opened.ok ? null : `Browser storage could not be opened (${opened.error ?? 'unknown error'}). You are in temporary mode.`,
      });
      await this.loadDate(today);
      await this.loadRoutines();
      void this.refreshCapabilities();
    } catch (err) {
      this.set({ ready: true, bootError: err instanceof Error ? err.message : String(err) });
      this.reportError(err, 'PlanShift could not start:');
    }
  }

  async refreshCapabilities(): Promise<void> {
    const caps = await fetchCapabilities();
    this.set({ capabilities: caps, capabilitiesCheckedAt: Date.now() });
  }

  async loadDate(date: string): Promise<void> {
    if (!this.repo) return;
    try {
      const plan = await this.repo.getPlanForDate(date);
      const revisions = plan ? await this.repo.listRevisions(plan.id) : [];
      const keepCompletion = this.state.completion && this.state.completion.planId === plan?.id;
      this.set({
        planDate: date,
        plan,
        revisions,
        completion: keepCompletion ? this.state.completion : null,
        recovery: plan && this.state.recovery?.planId === plan.id ? this.state.recovery : null,
      });
    } catch (err) {
      this.set({ planDate: date, plan: null, revisions: [] });
      this.reportError(err, 'This day could not be loaded.');
    }
  }

  async refreshPlan(): Promise<void> {
    if (!this.state.plan) return;
    const plan = await this.getRepo().getPlan(this.state.plan.id);
    const revisions = plan ? await this.getRepo().listRevisions(plan.id) : [];
    this.set({ plan, revisions });
  }

  /** Direct repository access for settings-only operations (backup, import, clear). */
  getRepoPublic(): Repository {
    return this.getRepo();
  }

  async reloadAll(): Promise<void> {
    if (!this.repo) return;
    try {
      const settings = await this.repo.getSettings();
      const date = this.state.planDate || localDateOf(Date.now(), settings.timeZone);
      this.set({ settings });
      await this.loadDate(date);
      await this.loadRoutines();
    } catch (err) {
      this.reportError(err, 'Could not reload your data.');
    }
  }

  async addResource(name: string): Promise<Resource | null> {
    const trimmed = name.trim().slice(0, 60);
    if (!trimmed) return null;
    try {
      const plan = await this.ensurePlan();
      if (!plan) return null;
      const existing = plan.resources.find((r) => r.name.toLowerCase() === trimmed.toLowerCase());
      if (existing) return existing;
      if (plan.resources.length >= 30) {
        this.toast('A day can hold up to 30 resources.', 'error');
        return null;
      }
      const created: Resource = { id: this.idGen(), name: trimmed, available: true, alternatives: [] };
      const updated = await this.getRepo().mutatePlan(plan.id, (draft) => {
        draft.resources.push(created);
      }, { summary: `Added resource “${trimmed}”`, allowConflicts: true });
      this.set({ plan: updated });
      await this.refreshPlan();
      return created;
    } catch (err) {
      this.reportError(err, 'Could not add the resource.');
      return null;
    }
  }

  async ensurePlan(date = this.state.planDate): Promise<Plan | null> {
    if (this.state.plan && this.state.plan.localDate === date) return this.state.plan;
    const repo = this.getRepo();
    const existing = await repo.getPlanForDate(date);
    if (existing) {
      await this.loadDate(date);
      return existing;
    }
    const settings = this.state.settings;
    if (!settings) return null;
    const prefs = settings.defaultPreferences;
    const horizon = dayHorizon(date, settings.timeZone, prefs.dayStartLocal, prefs.dayEndLocal);
    const plan = await repo.createPlan({ localDate: date, timeZone: settings.timeZone, horizon, preferences: prefs });
    await this.loadDate(date);
    return plan;
  }

  /** Extend one edge of the open day. This is an explicit user action, never automatic. */
  async extendDayHorizon(edge: 'start' | 'end', at: number): Promise<boolean> {
    const plan = this.state.plan;
    if (!plan || !Number.isFinite(at)) return false;
    try {
      const updated = await this.getRepo().mutatePlan(
        plan.id,
        (draft) => {
          if (edge === 'start') draft.horizon.start = Math.min(draft.horizon.start, at);
          else draft.horizon.end = Math.max(draft.horizon.end, at);
        },
        { summary: `Extended the day ${edge}`, allowConflicts: true },
      );
      this.set({ plan: updated });
      await this.refreshPlan();
      this.toast(`Day ${edge} extended. The change is saved in your history.`, 'success');
      return true;
    } catch (err) {
      this.reportError(err, 'The day boundary could not be extended.');
      return false;
    }
  }

  async addActivity(input: NewActivityInput): Promise<Activity | null> {
    this.set({ busy: true });
    try {
      const plan = await this.ensurePlan();
      if (!plan) return null;
      const id = this.idGen();
      let created: Activity | null = null;
      const updated = await this.getRepo().mutatePlan(plan.id, (draft) => {
        if (draft.activities.length >= 100) throw new RepoError('limit', 'A day can hold up to 100 activities.');
        created = newActivity(draft, input, systemClock.now(), id);
        draft.activities.push(created);
      }, { summary: `Added “${input.title}”`, allowConflicts: true });
      this.set({ plan: updated });
      await this.refreshPlan();
      this.toast(`Added “${input.title}”.`, 'success');
      return created;
    } catch (err) {
      this.reportError(err, 'Could not add the activity.');
      return null;
    } finally {
      this.set({ busy: false });
    }
  }

  async updateActivity(activity: Activity, opts: { allowConflicts?: boolean } = {}): Promise<boolean> {
    this.set({ busy: true });
    try {
      const plan = await this.getRepo().getPlan(activity.planId);
      if (!plan) throw new RepoError('missing', 'This day no longer exists.');
      const before = plan.activities.find((a) => a.id === activity.id);
      if (before?.status === 'completed' && before.status !== activity.status) {
        throw new RepoError('invalid', 'Completed work is kept as it is. Use the History view to restore an earlier version if needed.');
      }
      const updated = await this.getRepo().mutatePlan(plan.id, (draft) => {
        const idx = draft.activities.findIndex((a) => a.id === activity.id);
        if (idx === -1) throw new RepoError('missing', 'That activity no longer exists.');
        draft.activities[idx] = { ...activity, planId: draft.id, updatedAt: systemClock.now() };
      }, { summary: `Edited “${activity.title}”`, allowConflicts: opts.allowConflicts ?? false });
      this.set({ plan: updated });
      await this.refreshPlan();
      this.toast('Changes saved.', 'success');
      return true;
    } catch (err) {
      this.reportError(err, 'Could not save the activity.');
      return false;
    } finally {
      this.set({ busy: false });
    }
  }

  /**
   * A check-in is the person's report, not a clock event. It is persisted with
   * the plan and only the responses the person chose can change status.
   */
  async recordCheckin(activityId: ID, response: CheckinResponse, opts: { note?: string; status?: Status } = {}): Promise<boolean> {
    this.set({ busy: true });
    try {
      const plan = this.state.plan;
      if (!plan) return false;
      const now = this.nowForPlan(plan);
      const updated = await this.getRepo().mutatePlan(plan.id, (draft) => {
        const a = draft.activities.find((x) => x.id === activityId);
        if (!a) throw new RepoError('missing', 'That activity no longer exists.');
        if (a.status === 'completed' && response !== 'arrived') {
          throw new RepoError('invalid', 'This activity is already completed.');
        }
        const nextStatus: Status | undefined =
          opts.status ??
          (response === 'starting' || response === 'still-working' || response === 'on-my-way' || response === 'waiting' || response === 'boarded'
            ? 'in-progress'
            : response === 'completed' || response === 'arrived'
              ? 'completed'
              : response === 'skipped'
                ? 'skipped'
                : undefined);
        if (nextStatus === 'in-progress') {
          a.actualStart = a.actualStart ?? now;
          a.status = 'in-progress';
          if (!a.scheduled) a.scheduled = { start: now, end: now + a.remainingMin * 60000 };
        } else if (nextStatus === 'completed') {
          const start = a.actualStart ?? a.scheduled?.start ?? now;
          a.actualStart = start;
          a.actualEnd = Math.max(now, start);
          a.remainingMin = 0;
          a.status = 'completed';
          if (a.scheduled) a.scheduled = { start, end: Math.max(now, start) };
        } else if (nextStatus === 'skipped') {
          a.status = 'skipped';
        }
        a.checkin = { response, at: now, ...(opts.note ? { note: opts.note } : {}) };
        a.updatedAt = now;
      }, { summary: `Check-in for “${plan.activities.find((a) => a.id === activityId)?.title ?? 'activity'}”`, allowConflicts: true });
      this.set({ plan: updated });
      await this.refreshPlan();
      return true;
    } catch (err) {
      this.reportError(err, 'Could not save your check-in.');
      return false;
    } finally {
      this.set({ busy: false });
    }
  }

  async snoozeCheckin(activityId: ID, minutes = 10): Promise<void> {
    const plan = this.state.plan;
    if (!plan) return;
    const now = this.nowForPlan(plan);
    const a = plan.activities.find((x) => x.id === activityId);
    if (!a) return;
    await this.updateActivity(
      { ...a, checkin: { ...(a.checkin ?? { response: 'waiting', at: now }), snoozedUntil: now + minutes * 60000 } },
      { allowConflicts: true },
    );
  }

  async dismissCheckin(activityId: ID): Promise<void> {
    const plan = this.state.plan;
    if (!plan) return;
    const now = this.nowForPlan(plan);
    const a = plan.activities.find((x) => x.id === activityId);
    if (!a) return;
    await this.updateActivity(
      { ...a, checkin: { ...(a.checkin ?? { response: 'waiting', at: now }), dismissedAt: now } },
      { allowConflicts: true },
    );
  }

  async deleteActivity(activityId: ID, resolution: 'none' | 'remove-links' | 'defer-dependents' = 'none'): Promise<boolean> {
    this.set({ busy: true });
    try {
      const plan = this.state.plan;
      if (!plan) return false;
      const updated = await this.getRepo().mutatePlan(plan.id, (draft) => {
        const target = draft.activities.find((a) => a.id === activityId);
        if (!target) throw new RepoError('missing', 'That activity no longer exists.');
        const dependents = draft.activities.filter((a) => a.dependencyIds.includes(activityId));
        if (dependents.length > 0 && resolution === 'none') {
          throw new RepoError(
            'invalid',
            'Other activities depend on this one. Choose what should happen to them.',
            dependents.map((d) => `“${d.title}” depends on “${target.title}”`),
          );
        }
        for (const d of draft.activities) {
          if (!d.dependencyIds.includes(activityId)) continue;
          d.dependencyIds = d.dependencyIds.filter((x) => x !== activityId);
          if (resolution === 'defer-dependents') {
            d.status = 'deferred';
            d.scheduled = null;
          }
        }
        draft.activities = draft.activities.filter((a) => a.id !== activityId);
      }, { summary: 'Deleted an activity' });
      this.set({ plan: updated });
      await this.refreshPlan();
      this.toast('Activity deleted.', 'success');
      return true;
    } catch (err) {
      this.reportError(err, 'Could not delete the activity.');
      return false;
    } finally {
      this.set({ busy: false });
    }
  }

  async setStatus(activityId: ID, status: Status): Promise<void> {
    this.set({ busy: true });
    try {
      const plan = this.state.plan;
      if (!plan) return;
      const now = this.nowForPlan(plan);
      const updated = await this.getRepo().mutatePlan(plan.id, (draft) => {
        const a = draft.activities.find((x) => x.id === activityId);
        if (!a) throw new RepoError('missing', 'That activity no longer exists.');
        if (a.status === 'completed') {
          throw new RepoError('invalid', 'Completed work is kept as it is.');
        }
        if (status === 'in-progress') {
          a.actualStart = a.actualStart ?? now;
          a.status = 'in-progress';
          if (!a.scheduled) a.scheduled = { start: now, end: now + a.remainingMin * 60000 };
        } else if (status === 'completed') {
          const start = a.actualStart ?? a.scheduled?.start ?? now;
          a.actualStart = start;
          a.actualEnd = Math.max(now, start);
          a.remainingMin = 0;
          a.status = 'completed';
          if (a.scheduled) a.scheduled = { start, end: Math.max(now, start) };
        } else if (status === 'planned') {
          if (a.status === 'in-progress') {
            const start = a.actualStart ?? now;
            const elapsed = Math.max(0, Math.round((now - start) / 60000));
            a.remainingMin = Math.max(1, a.remainingMin - elapsed);
            a.status = 'planned';
            a.scheduled = { start: now, end: now + a.remainingMin * 60000 };
          }
        } else if (status === 'deferred') {
          a.status = 'deferred';
          a.scheduled = null;
        } else {
          a.status = status;
        }
      }, { summary: `Marked “${draftTitle(plan, activityId)}” ${status}`, allowConflicts: status !== 'completed' });
      this.set({ plan: updated });
      await this.refreshPlan();
    } catch (err) {
      this.reportError(err, 'Could not update the activity.');
    } finally {
      this.set({ busy: false });
    }
  }

  async toggleLock(activityId: ID): Promise<void> {
    const plan = this.state.plan;
    if (!plan) return;
    const a = plan.activities.find((x) => x.id === activityId);
    if (!a) return;
    await this.updateActivity({ ...a, locked: !a.locked }, { allowConflicts: true });
  }

  async undo(): Promise<void> {
    try {
      const plan = this.state.plan;
      if (!plan) return;
      const updated = await this.getRepo().undo(plan.id);
      this.set({ plan: updated, lastUndo: null, completion: null });
      await this.refreshPlan();
      this.toast('Undone. Your earlier version is back as a new revision.', 'success');
    } catch (err) {
      this.reportError(err, 'Could not undo.');
    }
  }

  async restoreRevision(snapshot: Plan): Promise<void> {
    try {
      const plan = this.state.plan;
      if (!plan) return;
      const updated = await this.getRepo().restore(plan.id, snapshot);
      this.set({ plan: updated });
      await this.refreshPlan();
      this.toast('Earlier version restored as a new revision.', 'success');
    } catch (err) {
      this.reportError(err, 'Could not restore.');
    }
  }

  // ---------- routines ----------
  async loadRoutines(): Promise<void> {
    if (!this.repo) return;
    try {
      this.set({ routines: await this.repo.listRoutines() });
    } catch (err) {
      this.reportError(err, 'Routines could not be loaded.');
    }
  }

  async createRoutineFromPlan(name: string, ids: ID[]): Promise<void> {
    try {
      const plan = this.state.plan;
      if (!plan) return;
      const routine = routineFromPlan(plan, name, ids, systemClock.now(), this.idGen);
      await this.getRepo().saveRoutine(routine);
      await this.loadRoutines();
      this.toast(`Routine “${name}” saved.`, 'success');
    } catch (err) {
      this.reportError(err, 'Could not save the routine.');
    }
  }

  async deleteRoutine(id: ID): Promise<void> {
    try {
      await this.getRepo().deleteRoutine(id);
      await this.loadRoutines();
      this.toast('Routine deleted.', 'success');
    } catch (err) {
      this.reportError(err, 'Could not delete the routine.');
    }
  }

  previewRoutine(routine: Routine): { activities: Activity[]; issues: string[] } {
    const plan = this.state.plan;
    if (!plan) return { activities: [], issues: ['Create a plan for this day first.'] };
    return instantiateRoutine(routine, plan, systemClock.now(), () => 'preview');
  }

  async applyRoutine(routine: Routine): Promise<boolean> {
    try {
      const plan = await this.ensurePlan();
      if (!plan) return false;
      const result = await this.getRepo().applyRoutine(plan.id, routine.id);
      this.set({ plan: result.plan });
      await this.refreshPlan();
      this.toast(
        result.issues.length > 0
          ? `Routine added with ${result.issues.length} conflict warning${result.issues.length === 1 ? '' : 's'}. Check the timeline.`
          : `Routine “${routine.name}” added.`,
        result.issues.length > 0 ? 'info' : 'success',
        result.issues,
      );
      return true;
    } catch (err) {
      this.reportError(err, 'Could not apply the routine.');
      return false;
    }
  }

  // ---------- recovery ----------
  /** Example days use their own fixed clock; real days always use the real clock. */
  nowForPlan(plan: Plan | null = this.state.plan): number {
    if (plan?.synthetic && plan.demoNow) return plan.demoNow;
    return systemClock.now();
  }

  async beginRecovery(context: {
    activityId?: ID | null;
    kind?: DisruptionKind;
    delayMin?: number;
    resourceId?: string;
    availabilityUnknown?: boolean;
  } = {}): Promise<boolean> {
    const plan = await this.ensurePlan();
    if (!plan) return false;
    if (plan.activities.length === 0) {
      this.toast('Add at least one commitment before reporting a change.', 'info');
      return false;
    }
    this.set({
      recovery: {
        planId: plan.id,
        disruption: null,
        proposals: [],
        selectedId: null,
        error: null,
        baseConflicts: [],
        computing: false,
        interpretation: null,
        truncated: false,
        contextActivityId: context.activityId ?? null,
        presetKind: context.kind ?? null,
        presetDelayMin: context.delayMin ?? null,
        presetResourceId: context.resourceId ?? null,
        presetAvailabilityUnknown: context.availabilityUnknown ?? false,
      },
    });
    return true;
  }

  closeRecovery(): void {
    this.set({ recovery: null });
  }

  /**
   * Build a prospective replacement in memory. This is deliberately not a
   * plan mutation: no activity, status, dependency or revision is written
   * until acceptSelectedProposal commits the single proposal transaction.
   */
  stageTransportAlternative(candidate: TrainService, original: Activity, cached: boolean, meta?: TransportMeta | null): boolean {
    const plan = this.state.plan;
    if (!plan || !original.transport) {
      this.toast('This journey is no longer part of the open day.', 'error');
      return false;
    }
    const departure = candidate.departure ? Date.parse(candidate.departure) : NaN;
    const arrival = candidate.arrival ? Date.parse(candidate.arrival) : NaN;
    if (!Number.isFinite(departure) || !Number.isFinite(arrival) || arrival <= departure) {
      this.toast('This service has incomplete times, so it cannot be staged safely.', 'error');
      return false;
    }
    if (!candidate.feasible) {
      this.toast(candidate.reasons?.[0] ?? 'This service is not feasible for your deadline.', 'error');
      return false;
    }

    const now = this.nowForPlan(plan);
    const fetchedAt = meta?.fetchedAt ?? Date.now();
    const dataIsCached = cached || Boolean(meta?.cached);
    const demo = Boolean(meta?.demo);
    const replacementId = this.idGen();
    const t = original.transport;
    const downstream = plan.activities.filter(
      (a) => a.id !== original.id && (a.dependencyIds.includes(original.id) || (t.downstreamActivityIds ?? []).includes(a.id)),
    );
    const durationMin = Math.max(1, Math.min(7 * 24 * 60, Math.round((arrival - departure) / 60000)));
    const replacement = newActivity(
      plan,
      {
        title: `${candidate.serviceNumber} ${candidate.mode === 'train' ? 'Train' : candidate.mode}: ${candidate.from.name} → ${candidate.to.name}`,
        category: 'travel',
        priority: original.priority,
        flexibility: 'fixed',
        durationMin,
        minDurationMin: 0,
        scheduled: { start: departure, end: arrival },
        deadline: arrival,
        locked: true,
        bufferBeforeMin: t.boardingBufferMin ?? 0,
        bufferAfterMin: t.transferBufferMin ?? 0,
        source: 'approved-alternative',
        transportDownstreamIds: downstream.map((a) => a.id),
        transport: {
          mode: candidate.mode,
          from: candidate.from,
          to: candidate.to,
          serviceNumber: candidate.serviceNumber,
          serviceName: candidate.serviceName,
          serviceStartDate: candidate.serviceStartDate,
          scheduledDeparture: departure,
          scheduledArrival: arrival,
          status: 'scheduled',
          reservation: { status: 'unknown' },
          provenance: demo ? 'synthetic' : dataIsCached ? 'cached-provider' : 'live-provider',
          provider: demo ? 'PlanShift example' : candidate.provider,
          providerServiceId: candidate.id,
          fetchedAt,
          validUntil: meta?.expiresAt ?? fetchedAt + 15 * 60000,
          sourceUrl: candidate.sourceUrl,
          scheduleQuality: demo ? 'manual' : candidate.dataQuality === 'dated-timetable' ? 'dated-provider' : 'manual',
          scheduleVersion: meta?.provider ?? candidate.provider,
          dataRetrievedAt: fetchedAt,
          serviceReference: candidate.id,
          attribution: demo
            ? 'Preloaded example timetable; synthetic demonstration data, not a provider response'
            : `${candidate.provider} dated provider response${dataIsCached ? ' (cached)' : ''}`,
          stale: demo ? false : dataIsCached || Boolean(meta?.cacheAgeMs && meta.cacheAgeMs > 15 * 60000),
          providerTimestamp: meta?.sourceUpdatedAt ?? candidate.providerUpdatedAt ?? null,
          cacheAgeMs: meta?.cacheAgeMs ?? 0,
          cacheExpiresAt: meta?.expiresAt ?? fetchedAt + 15 * 60000,
          dataQuality: candidate.dataQuality ?? 'dated-timetable',
          serviceOriginDateConfirmed: candidate.serviceOriginDateConfirmed ?? candidate.serviceStartDate === candidate.boardingDate,
          uncertaintyNote: demo
            ? 'Example data for demonstration only; confirm any real journey with the operator.'
            : meta?.uncertainty
              ?? (candidate.serviceOriginDateConfirmed === false
                ? 'Service-origin date is derived from the provider day number. Confirm the run before travel.'
                : 'Dated timetable only; this is not live tracking or a seat guarantee.'),
          candidateFeasibility: demo ? 'conditionally-feasible' : candidate.feasible ? 'conditionally-feasible' : 'uncertain',
          boardingBufferMin: t.boardingBufferMin ?? 30,
          transferBufferMin: t.transferBufferMin ?? 0,
          downstreamActivityIds: downstream.map((a) => a.id),
        },
      },
      now,
      replacementId,
    );

    const candidatePlan = structuredClone(plan);
    candidatePlan.updatedAt = now;
    candidatePlan.activities = candidatePlan.activities.map((a) => {
      if (a.id === original.id) return { ...a, status: 'skipped' as const, updatedAt: now };
      if (!downstream.some((d) => d.id === a.id)) return a;
      const ids = a.dependencyIds.map((id) => (id === original.id ? replacementId : id));
      if (!ids.includes(replacementId)) ids.push(replacementId);
      return { ...a, dependencyIds: ids.slice(0, 20), updatedAt: now };
    });
    candidatePlan.activities.push(replacement);

    const disruption: Disruption = {
      id: this.idGen(),
      planId: plan.id,
      baseRevision: plan.revision,
      kind: 'missed',
      affectedIds: [original.id],
      occurredAt: now,
      newActivity: replacement,
      source: 'manual',
      note: `Selected ${candidate.serviceNumber} as a replacement. Nothing is saved until approval.`,
    };
    const reasons = new Map<ID, string>([[original.id, 'missed_reported'], [replacementId, 'alternative_service']]);
    const changes = diffPlans(plan, candidatePlan, { reasonCodes: reasons, conflictIds: conflictIdsOf(candidatePlan) });
    const validation = validateCandidate(plan, disruption, candidatePlan, now);
    const next = nextActionFor(candidatePlan, now);
    const proposal: Proposal = {
      id: this.idGen(),
      planId: plan.id,
      baseRevision: plan.revision,
      disruptionId: disruption.id,
      generatedAt: now,
      validUntil: now + 10 * 60000,
      strategy: 'protect',
      strategyLabel: `Replace with ${candidate.serviceNumber}`,
      candidate: candidatePlan,
      changes,
      hardViolations: validation.violations,
      unresolved: [],
      scoreBreakdown: { common: 0 },
      evidence: [],
      nextActionId: next.activityId,
      status: validation.ok ? 'valid' : 'infeasible',
      signature: candidateSignature(candidatePlan),
    };

    this.set({
      recovery: {
        planId: plan.id,
        disruption,
        proposals: [proposal],
        selectedId: proposal.id,
        error: validation.ok ? null : validation.violations.join(' '),
        baseConflicts: [],
        computing: false,
        interpretation: null,
        truncated: false,
        contextActivityId: original.id,
        presetKind: 'missed',
        presetDelayMin: null,
        presetResourceId: null,
        presetAvailabilityUnknown: false,
      },
    });
    return true;
  }

  setInterpretation(result: InterpretResult | null): void {
    const r = this.state.recovery;
    if (!r) return;
    this.set({ recovery: { ...r, interpretation: result } });
  }

  computeProposals(disruption: Disruption): { ok: boolean; error: string | null } {
    const plan = this.state.plan;
    const r = this.state.recovery;
    if (!plan || !r) return { ok: false, error: 'No plan is open.' };
    this.set({ recovery: { ...r, computing: true, error: null } });
    try {
      const result = computeRecovery({
        base: plan,
        disruption,
        now: this.nowForPlan(plan),
        idGen: this.idGen,
      });
      if (result.error) {
        this.set({ recovery: { ...r, computing: false, error: result.error } });
        return { ok: false, error: result.error };
      }
      const proposals = result.proposals.slice(0, 3);
      this.set({
        recovery: {
          ...r,
          computing: false,
          disruption,
          proposals,
          selectedId: proposals[0]?.id ?? null,
          error: proposals.length === 0 ? 'No workable version could be calculated. Try a different report.' : null,
          baseConflicts: result.baseConflicts,
          truncated: result.truncated,
        },
      });
      return { ok: true, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.set({ recovery: { ...r, computing: false, error: message } });
      return { ok: false, error: message };
    }
  }

  selectProposal(id: ID): void {
    const r = this.state.recovery;
    if (!r) return;
    this.set({ recovery: { ...r, selectedId: id } });
  }

  async acceptSelectedProposal(): Promise<boolean> {
    const r = this.state.recovery;
    if (!r?.disruption) return false;
    const proposal = r.proposals.find((p) => p.id === r.selectedId);
    if (!proposal) return false;
    this.set({ busy: true });
    try {
      const { plan } = await this.getRepo().commitProposal(proposal, r.disruption);
      const now = this.nowForPlan(plan);
      const next = nextActionFor(plan, now);
      const nextActivity = next.activityId ? plan.activities.find((a) => a.id === next.activityId) ?? null : null;
      const later = plan.activities
        .filter((a) => a.status !== 'completed' && a.status !== 'cancelled' && a.status !== 'skipped' && a.scheduled && a.scheduled.start > now)
        .sort((a, b) => a.scheduled!.start - b.scheduled!.start)
        .find((a) => a.id !== nextActivity?.id) ?? null;
      this.set({
        plan,
        recovery: null,
        lastUndo: { planId: plan.id, revision: plan.revision },
        completion: {
          planId: plan.id,
          revision: plan.revision,
          nextTitle: nextActivity?.title ?? null,
          nextKind: next.kind,
          nextAt: next.at,
          afterTitle: later?.title ?? null,
          afterAt: later?.scheduled?.start ?? null,
        },
        busy: false,
      });
      await this.refreshPlan();
      this.toast('Plan updated. You can undo this from the banner or History.', 'success');
      return true;
    } catch (err) {
      this.set({ busy: false });
      this.reportError(err, 'The plan was not changed.');
      return false;
    }
  }

  async recordDisruptionOnly(): Promise<boolean> {
    const r = this.state.recovery;
    if (!r?.disruption) return false;
    try {
      await this.getRepo().recordDisruptionOnly(r.disruption, 'Disruption recorded without a schedule change');
      this.set({ recovery: null });
      await this.refreshPlan();
      this.toast('Report saved. Your plan is unchanged.', 'success');
      return true;
    } catch (err) {
      this.reportError(err, 'The report was not saved.');
      return false;
    }
  }

  dismissCompletion(): void {
    this.set({ completion: null });
  }

  undoCheck(): { allowed: boolean; reason: string | null } {
    const plan = this.state.plan;
    if (!plan) return { allowed: false, reason: 'No day is open.' };
    return canUndo(plan, this.state.revisions);
  }

  async saveRecoveryDraft(plan: Plan, data: unknown): Promise<void> {
    try {
      await this.getRepo().saveDraft({ id: `recovery:${plan.id}`, planId: plan.id, kind: 'recovery', data });
    } catch {
      // A draft is a convenience; the workflow itself still works.
    }
  }

  async getRecoveryDraft(planId: ID): Promise<{ data: unknown; updatedAt: number } | null> {
    try {
      const draft = await this.getRepo().getDraft(`recovery:${planId}`);
      return draft ? { data: draft.data, updatedAt: draft.updatedAt } : null;
    } catch {
      return null;
    }
  }

  async clearRecoveryDraft(planId: ID): Promise<void> {
    try {
      await this.getRepo().clearDraft(`recovery:${planId}`);
    } catch {
      // Ignore; a stale draft is ignored by the resume check.
    }
  }

  // ---------- samples ----------
  async loadSample(fixtureId: string): Promise<boolean> {
    this.set({ busy: true });
    try {
      const settings = this.state.settings;
      if (!settings) return false;
      const date = this.state.planDate;
      const existing = await this.getRepo().getPlanForDate(date);
      if (existing && !existing.synthetic) {
        this.toast('This day has your real plan. Choose a day without plans before starting an example.', 'error');
        return false;
      }
      const now = systemClock.now();
      const sample = buildSample(fixtureId, date, now, this.idGen, settings.defaultPreferences, settings.timeZone);
      let created: Plan;
      if (existing) {
        created = await this.getRepo().mutatePlan(existing.id, (draft) => {
          draft.horizon = sample.horizon;
          draft.preferences = settings.defaultPreferences;
          draft.activities = sample.activities.map((a) => ({ ...a, planId: existing.id }));
          draft.resources = sample.resources;
          draft.synthetic = true;
          draft.syntheticLabel = sample.syntheticLabel;
          draft.demoNow = sample.demoNow;
          draft.demoScenario = sample.demoScenario;
        }, { summary: 'Restarted the example day', allowConflicts: true });
      } else {
        created = await this.getRepo().createPlan({
          localDate: date,
          timeZone: settings.timeZone,
          horizon: sample.horizon,
          preferences: settings.defaultPreferences,
          activities: sample.activities,
          resources: sample.resources,
          synthetic: true,
          syntheticLabel: sample.syntheticLabel,
          demoNow: sample.demoNow,
          demoScenario: sample.demoScenario,
        });
      }
      const nextSettings: Settings = {
        ...settings,
        samplePlanIds: [...new Set([...settings.samplePlanIds, created.id])].slice(0, 20),
      };
      await this.getRepo().saveSettings(nextSettings);
      this.set({ settings: nextSettings, plan: created });
      await this.refreshPlan();
      this.toast('Example ready. It uses an example clock, not your real time.', 'success');
      return true;
    } catch (err) {
      this.reportError(err, 'Could not add the sample day.');
      return false;
    } finally {
      this.set({ busy: false });
    }
  }

  /** Load an example and open recovery already knowing what the example reports. */
  async startSample(fixtureId: string): Promise<boolean> {
    const loaded = await this.loadSample(fixtureId);
    if (!loaded) return false;
    const plan = this.state.plan;
    const fixture = SAMPLE_FIXTURES.find((f) => f.id === fixtureId);
    if (!plan || !fixture) return false;
    const spec = sampleDisruptionFor(fixture, plan);
    if (!spec) {
      this.toast('This example could not be prepared.', 'error');
      return false;
    }
    const disruption: Disruption = {
      id: this.idGen(),
      planId: plan.id,
      baseRevision: plan.revision,
      kind: spec.kind,
      affectedIds: spec.affectedIds,
      occurredAt: this.nowForPlan(plan),
      delayMin: spec.delayMin,
      durationUnknown: spec.durationUnknown,
      resourceId: spec.resourceId,
      unavailableUntil: spec.unavailableUntil,
      availabilityUnknown: spec.availabilityUnknown,
      newInterval: spec.newInterval,
      newActivity: spec.newActivity,
      replacementDurationMin: spec.replacementDurationMin,
      source: 'manual',
      note: `Example: ${fixture.name}`,
    };
    const opened = await this.beginRecovery({
      activityId: spec.affectedIds[0] ?? null,
      kind: spec.kind,
      delayMin: spec.delayMin,
      resourceId: spec.resourceId,
      availabilityUnknown: spec.availabilityUnknown,
    });
    if (opened && this.state.recovery) {
      this.set({ recovery: { ...this.state.recovery, disruption, baseConflicts: [] } });
    }
    return opened;
  }

  async deleteDay(): Promise<void> {
    try {
      const plan = this.state.plan;
      if (!plan) return;
      await this.getRepo().clearDraft(`recovery:${plan.id}`);
      const repo = this.getRepo();
      await repo.mutatePlan(plan.id, (draft) => {
        draft.activities = [];
        draft.resources = [];
      }, { summary: 'Cleared this day' });
      await this.loadDate(this.state.planDate);
      this.toast('This day has been cleared. History is kept.', 'success');
    } catch (err) {
      this.reportError(err, 'Could not clear the day.');
    }
  }

  // ---------- settings and data ----------
  async saveSettings(partial: Partial<Settings>, opts: { silent?: boolean } = {}): Promise<void> {
    const settings = this.state.settings;
    if (!settings) return;
    try {
      const next = await this.getRepo().saveSettings({ ...settings, ...partial });
      this.set({ settings: next });
      if (!opts.silent) this.toast('Settings saved.', 'success');
    } catch (err) {
      this.reportError(err, 'Could not save settings.');
    }
  }

  async savePreferences(partial: Partial<Settings['defaultPreferences']>, opts: { silent?: boolean } = {}): Promise<Plan | null> {
    const settings = this.state.settings;
    if (!settings) return null;
    const prefs = { ...settings.defaultPreferences, ...partial };
    try {
      const next = await this.getRepo().saveSettings({ ...settings, defaultPreferences: prefs });
      this.set({ settings: next });
      const plan = this.state.plan;
      if (plan) {
        const horizon = dayHorizon(plan.localDate, plan.timeZone, prefs.dayStartLocal, prefs.dayEndLocal);
        const updated = await this.getRepo().mutatePlan(plan.id, (draft) => {
          draft.preferences = prefs;
          draft.horizon = horizon;
        }, { summary: 'Updated preferences', allowConflicts: true });
        this.set({ plan: updated });
        await this.refreshPlan();
        return updated;
      }
      if (!opts.silent) this.toast('Preferences saved.', 'success');
      return null;
    } catch (err) {
      this.reportError(err, 'Could not save preferences.');
      return null;
    }
  }

  validateDraft(activity: Activity): ValidationIssue[] {
    const plan = this.state.plan;
    if (!plan) return [];
    const probe: Plan = {
      ...plan,
      activities: plan.activities.some((a) => a.id === activity.id)
        ? plan.activities.map((a) => (a.id === activity.id ? activity : a))
        : [...plan.activities, activity],
    };
    return validatePlanStructure(probe).issues;
  }

  getPlan(): Plan | null {
    return this.state.plan;
  }

  changedCount(proposal: Proposal): number {
    return changedChanges(proposal.changes).length;
  }
}

function draftTitle(plan: Plan, id: ID): string {
  return plan.activities.find((a) => a.id === id)?.title ?? 'activity';
}

export const store = new PlanShiftStore();

export function useApp(): AppState {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
