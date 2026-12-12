import Dexie, { type Table } from 'dexie';
import type { Disruption, Draft, Evidence, Plan, Revision, Routine, Settings } from '../domain/schemas';

export interface MetadataRow {
  key: string;
  value: unknown;
  updatedAt: number;
}

export class PlanShiftDB extends Dexie {
  plans!: Table<Plan, string>;
  routines!: Table<Routine, string>;
  revisions!: Table<Revision, string>;
  disruptions!: Table<Disruption, string>;
  drafts!: Table<Draft, string>;
  settings!: Table<Settings, string>;
  evidence!: Table<Evidence, string>;
  metadata!: Table<MetadataRow, string>;

  constructor(name = 'planshift') {
    super(name);
    this.version(1).stores({
      plans: 'id, localDate, updatedAt',
      routines: 'id, name, updatedAt',
      revisions: 'id, planId, [planId+revision], committedAt',
      disruptions: 'id, planId, occurredAt',
      drafts: 'id, planId, updatedAt',
      settings: 'id',
      evidence: 'id, provider, retrievedAt',
      metadata: 'key',
    });
  }
}

export const db = new PlanShiftDB();

export const TABLES = ['plans', 'routines', 'revisions', 'disruptions', 'drafts', 'settings', 'evidence', 'metadata'] as const;

/** Open the database, reporting a clear failure instead of wiping anything. */
export async function openDatabase(): Promise<{ ok: boolean; error: string | null }> {
  try {
    await db.open();
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function isQuotaError(err: unknown): boolean {
  const name = (err as { name?: string })?.name ?? '';
  return name === 'QuotaExceededError' || name === 'QuotaExceeded' || /quota/i.test(String((err as Error)?.message ?? ''));
}

export function isConflictError(err: unknown): boolean {
  return (err as { name?: string })?.name === 'VersionError' || /blocked|block/i.test(String((err as Error)?.message ?? ''));
}
