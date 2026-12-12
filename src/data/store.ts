import { db, type MetadataRow, type PlanShiftDB } from './db';
import type { Disruption, Draft, Evidence, Plan, Revision, Routine, Settings } from '../domain/schemas';

export interface StoreTx {
  getPlan(id: string): Promise<Plan | undefined>;
  planByDate(date: string): Promise<Plan | undefined>;
  allPlans(): Promise<Plan[]>;
  putPlan(plan: Plan): Promise<void>;
  deletePlan(id: string): Promise<void>;
  addRevision(r: Revision): Promise<void>;
  revisionsFor(planId: string): Promise<Revision[]>;
  deleteRevisions(ids: string[]): Promise<void>;
  addDisruption(d: Disruption): Promise<void>;
  disruptionsFor(planId: string): Promise<Disruption[]>;
  getDraft(id: string): Promise<Draft | undefined>;
  putDraft(d: Draft): Promise<void>;
  deleteDraft(id: string): Promise<void>;
  getSettings(): Promise<Settings | undefined>;
  putSettings(s: Settings): Promise<void>;
  allRoutines(): Promise<Routine[]>;
  getRoutine(id: string): Promise<Routine | undefined>;
  putRoutine(r: Routine): Promise<void>;
  deleteRoutine(id: string): Promise<void>;
  putEvidence(e: Evidence): Promise<void>;
  allEvidence(): Promise<Evidence[]>;
  getMeta(key: string): Promise<MetadataRow | undefined>;
  putMeta(row: MetadataRow): Promise<void>;
  clearUserData(): Promise<void>;
}

export interface DataStore {
  readonly kind: 'indexeddb' | 'memory';
  tx<T>(fn: (tx: StoreTx) => Promise<T>): Promise<T>;
}

class DexieTx implements StoreTx {
  constructor(private readonly database: PlanShiftDB = db) {}

  getPlan = (id: string) => this.database.plans.get(id);
  planByDate = (date: string) => this.database.plans.where('localDate').equals(date).first();
  allPlans = () => this.database.plans.toArray();
  putPlan = async (plan: Plan) => {
    await this.database.plans.put(plan);
  };
  deletePlan = async (id: string) => {
    await this.database.plans.delete(id);
  };
  addRevision = async (r: Revision) => {
    await this.database.revisions.add(r);
  };
  revisionsFor = (planId: string) => this.database.revisions.where('planId').equals(planId).sortBy('revision');
  deleteRevisions = async (ids: string[]) => {
    await this.database.revisions.bulkDelete(ids);
  };
  addDisruption = async (d: Disruption) => {
    await this.database.disruptions.add(d);
  };
  disruptionsFor = (planId: string) => this.database.disruptions.where('planId').equals(planId).sortBy('occurredAt');
  getDraft = (id: string) => this.database.drafts.get(id);
  putDraft = async (d: Draft) => {
    await this.database.drafts.put(d);
  };
  deleteDraft = async (id: string) => {
    await this.database.drafts.delete(id);
  };
  getSettings = () => this.database.settings.get('app');
  putSettings = async (s: Settings) => {
    await this.database.settings.put(s);
  };
  allRoutines = () => this.database.routines.toArray();
  getRoutine = (id: string) => this.database.routines.get(id);
  putRoutine = async (r: Routine) => {
    await this.database.routines.put(r);
  };
  deleteRoutine = async (id: string) => {
    await this.database.routines.delete(id);
  };
  putEvidence = async (e: Evidence) => {
    await this.database.evidence.put(e);
  };
  allEvidence = () => this.database.evidence.toArray();
  getMeta = (key: string) => this.database.metadata.get(key);
  putMeta = async (row: MetadataRow) => {
    await this.database.metadata.put(row);
  };
  clearUserData = async () => {
    await Promise.all([
      this.database.plans.clear(),
      this.database.revisions.clear(),
      this.database.disruptions.clear(),
      this.database.drafts.clear(),
      this.database.settings.clear(),
      this.database.routines.clear(),
      this.database.evidence.clear(),
      this.database.metadata.clear(),
    ]);
  };
}

export class DexieStore implements DataStore {
  readonly kind = 'indexeddb' as const;
  constructor(private readonly database: PlanShiftDB = db) {}
  async tx<T>(fn: (tx: StoreTx) => Promise<T>): Promise<T> {
    const d = this.database;
    return d.transaction(
      'rw',
      [d.plans, d.revisions, d.disruptions, d.drafts, d.settings, d.routines, d.evidence, d.metadata],
      () => fn(new DexieTx(d)),
    );
  }
}

interface MemoryData {
  plans: Map<string, Plan>;
  revisions: Map<string, Revision>;
  disruptions: Map<string, Disruption>;
  drafts: Map<string, Draft>;
  settings: Map<string, Settings>;
  routines: Map<string, Routine>;
  evidence: Map<string, Evidence>;
  metadata: Map<string, MetadataRow>;
}

function emptyData(): MemoryData {
  return {
    plans: new Map(),
    revisions: new Map(),
    disruptions: new Map(),
    drafts: new Map(),
    settings: new Map(),
    routines: new Map(),
    evidence: new Map(),
    metadata: new Map(),
  };
}

/**
 * Explicitly temporary storage used only when IndexedDB cannot be opened.
 * The UI labels this mode; nothing here survives a reload.
 */
export class MemoryStore implements DataStore {
  readonly kind = 'memory' as const;
  private data: MemoryData = emptyData();
  private queue: Promise<unknown> = Promise.resolve();

  tx<T>(fn: (tx: StoreTx) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const snapshot = structuredClone(this.data);
      const d = this.data;
      const tx: StoreTx = {
        getPlan: async (id) => d.plans.get(id),
        planByDate: async (date) => [...d.plans.values()].find((p) => p.localDate === date),
        allPlans: async () => [...d.plans.values()],
        putPlan: async (plan) => {
          d.plans.set(plan.id, plan);
        },
        deletePlan: async (id) => {
          d.plans.delete(id);
        },
        addRevision: async (r) => {
          d.revisions.set(r.id, r);
        },
        revisionsFor: async (planId) =>
          [...d.revisions.values()].filter((r) => r.planId === planId).sort((a, b) => a.revision - b.revision),
        deleteRevisions: async (ids) => {
          for (const id of ids) d.revisions.delete(id);
        },
        addDisruption: async (x) => {
          d.disruptions.set(x.id, x);
        },
        disruptionsFor: async (planId) =>
          [...d.disruptions.values()].filter((x) => x.planId === planId).sort((a, b) => a.occurredAt - b.occurredAt),
        getDraft: async (id) => d.drafts.get(id),
        putDraft: async (x) => {
          d.drafts.set(x.id, x);
        },
        deleteDraft: async (id) => {
          d.drafts.delete(id);
        },
        getSettings: async () => d.settings.get('app'),
        putSettings: async (s) => {
          d.settings.set('app', s);
        },
        allRoutines: async () => [...d.routines.values()],
        getRoutine: async (id) => d.routines.get(id),
        putRoutine: async (r) => {
          d.routines.set(r.id, r);
        },
        deleteRoutine: async (id) => {
          d.routines.delete(id);
        },
        putEvidence: async (e) => {
          d.evidence.set(e.id, e);
        },
        allEvidence: async () => [...d.evidence.values()],
        getMeta: async (key) => d.metadata.get(key),
        putMeta: async (row) => {
          d.metadata.set(row.key, row);
        },
        clearUserData: async () => {
          for (const map of Object.values(d)) map.clear();
        },
      };
      try {
        return await fn(tx);
      } catch (err) {
        this.data = snapshot;
        throw err;
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }
}
