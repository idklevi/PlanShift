import { z } from 'zod';
import { LIMITS, type ID, type Plan } from '../domain/schemas';

export interface Capabilities {
  aiEnabled: boolean;
  aiAuthorized: boolean;
  webSearchEnabled: boolean;
  providers: Array<{ id: string; enabled: boolean }>;
  version: string;
  /** Present only when the deployment asks for a demo access code. */
  requiresDemoCode?: boolean;
}

export const InterpretResultSchema = z.strictObject({
  requestId: z.string().min(1).max(80),
  baseRevision: z.number().int().nonnegative(),
  intent: z.enum([
    'missed',
    'delay',
    'cancelled',
    'rescheduled',
    'overrun',
    'resource-unavailable',
    'new-commitment',
    'reduced-capacity',
    'location-change',
    'interrupted',
    'unknown',
  ]),
  targetIds: z.array(z.string().max(64)).max(20),
  delayMin: z.number().int().min(0).max(1440).nullable(),
  proposedStartIso: z.string().max(40).nullable(),
  proposedEndIso: z.string().max(40).nullable(),
  resourceId: z.string().max(64).nullable(),
  newActivityTitle: z.string().max(LIMITS.title).nullable(),
  newActivityDurationMin: z.number().int().positive().max(1440).nullable(),
  capacityEndIso: z.string().max(40).nullable(),
  summary: z.string().max(500),
  missingFields: z.array(z.string().max(80)).max(10),
  requiresConfirmation: z.literal(true),
  usage: z
    .strictObject({
      provider: z.string().max(40),
      model: z.string().max(60),
      latencyMs: z.number().int().nonnegative(),
      inputTokens: z.number().int().nonnegative().nullable(),
      outputTokens: z.number().int().nonnegative().nullable(),
    })
    .optional(),
});

export type InterpretResult = z.infer<typeof InterpretResultSchema>;

export interface ProjectedActivity {
  id: string;
  title: string;
  status: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  durationMin: number;
  fixed: boolean;
  priority: string;
  resourceIds: string[];
  dependencyIds: string[];
}

export interface InterpretRequest {
  requestId: string;
  planId: string;
  baseRevision: number;
  localNowIso: string;
  timeZone: string;
  text: string;
  selectedActivityIds: string[];
  activities: ProjectedActivity[];
  resources: Array<{ id: string; name: string; available: boolean }>;
}

export type AiErrorCode =
  | 'disabled'
  | 'unauthorized'
  | 'offline'
  | 'timeout'
  | 'quota'
  | 'server'
  | 'invalid'
  | 'refused'
  | 'stale';

export interface AiFailure {
  ok: false;
  code: AiErrorCode;
  message: string;
}

export type AiOutcome = { ok: true; result: InterpretResult } | AiFailure;

const CAP_CACHE_MS = 30000;
let capabilityCache: { at: number; value: Capabilities } | null = null;

/** Feature detection must not throw when the API is absent (static hosting). */
export async function fetchCapabilities(timeoutMs = 4000): Promise<Capabilities | null> {
  if (capabilityCache && Date.now() - capabilityCache.at < CAP_CACHE_MS) return capabilityCache.value;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('/api/capabilities', {
      signal: controller.signal,
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Partial<Capabilities>;
    if (typeof json.aiEnabled !== 'boolean') return null;
    const value: Capabilities = {
      aiEnabled: json.aiEnabled,
      aiAuthorized: Boolean(json.aiAuthorized),
      webSearchEnabled: Boolean(json.webSearchEnabled),
      providers: Array.isArray(json.providers) ? json.providers.slice(0, 10).map((p) => ({ id: String(p.id).slice(0, 40), enabled: Boolean(p.enabled) })) : [],
      version: String(json.version ?? 'unknown').slice(0, 40),
      requiresDemoCode: Boolean(json.requiresDemoCode),
    };
    capabilityCache = { at: Date.now(), value };
    return value;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Minimal plan projection: only what the interpreter needs, never the whole database. */
export function buildProjection(plan: Plan, selectedIds: ID[], text: string, now: number, requestId: string): InterpretRequest {
  const selected = new Set(selectedIds);
  const nearby = plan.activities.filter((a) => a.scheduled !== null && Math.abs(a.scheduled.start - now) <= 4 * 3600000);
  const chosen = plan.activities.filter((a) => selected.has(a.id) || nearby.includes(a));
  const limited = chosen.slice(0, 50);
  return {
    requestId,
    planId: plan.id,
    baseRevision: plan.revision,
    localNowIso: new Date(now).toISOString(),
    timeZone: plan.timeZone,
    text: text.slice(0, LIMITS.aiText),
    selectedActivityIds: [...selected].slice(0, 20),
    activities: limited.map((a) => ({
      id: a.id,
      title: a.title.slice(0, 120),
      status: a.status,
      scheduledStart: a.scheduled ? new Date(a.scheduled.start).toISOString() : null,
      scheduledEnd: a.scheduled ? new Date(a.scheduled.end).toISOString() : null,
      durationMin: a.durationMin,
      fixed: a.flexibility === 'fixed',
      priority: a.priority,
      resourceIds: a.resourceIds,
      dependencyIds: a.dependencyIds,
    })),
    resources: plan.resources.slice(0, 30).map((r) => ({ id: r.id, name: r.name.slice(0, 60), available: r.available })),
  };
}

export interface InterpretOptions {
  demoCode?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** One bounded request. There is never an automatic retry. */
export async function interpretDisruption(req: InterpretRequest, options: InterpretOptions = {}): Promise<AiOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 20000);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort);
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, code: 'offline', message: 'You are offline, so the interpretation service cannot be reached.' };
    }
    const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
    if (options.demoCode) headers['x-demo-code'] = options.demoCode;
    const res = await fetch('/api/interpret', {
      method: 'POST',
      headers,
      body: JSON.stringify(req),
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, code: 'unauthorized', message: 'The interpretation service needs a valid demo access code.' };
    }
    if (res.status === 429) {
      return { ok: false, code: 'quota', message: 'The interpretation service has reached its usage limit. The manual options still work.' };
    }
    if (res.status === 409) {
      return { ok: false, code: 'stale', message: 'The plan changed while interpreting. Please try again.' };
    }
    if (!res.ok) {
      return { ok: false, code: 'server', message: 'The interpretation service had a problem. Please use the manual options.' };
    }
    const json: unknown = await res.json();
    const parsed = InterpretResultSchema.safeParse(json);
    if (!parsed.success) {
      return { ok: false, code: 'invalid', message: 'The interpretation could not be understood. Please use the manual options.' };
    }
    return { ok: true, result: parsed.data };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return { ok: false, code: 'timeout', message: 'The interpretation service did not answer in time. The manual options still work.' };
    }
    return { ok: false, code: 'offline', message: 'The interpretation service could not be reached. The manual options still work.' };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}
