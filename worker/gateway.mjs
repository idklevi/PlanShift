// PlanShift AI gateway core.
//
// This module is plain ESM so the same code runs in the Cloudflare Worker
// (worker/index.ts) and in the local Node demo server (server/demo-server.mjs).
// It never logs user text or the API key. The browser only ever talks to this
// gateway; provider keys stay server-side.

import { z } from 'zod';

export const MAX_BODY_BYTES = 32 * 1024;
export const MAX_TEXT = 2000;
export const MAX_ACTIVITIES = 50;
export const DEFAULT_MODEL = 'gpt-5-mini';
export const DEFAULT_DAILY_CAP = 50;
export const VERSION = '1.0.0';

export const INTENTS = [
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
];

const IdSchema = z.string().min(1).max(64);
const IsoSchema = z.string().min(10).max(40);

export const ProjectedActivitySchema = z.strictObject({
  id: IdSchema,
  title: z.string().max(120),
  status: z.string().max(20),
  scheduledStart: IsoSchema.nullable(),
  scheduledEnd: IsoSchema.nullable(),
  durationMin: z.number().int().min(1).max(1440),
  fixed: z.boolean(),
  priority: z.string().max(20),
  resourceIds: z.array(IdSchema).max(20),
  dependencyIds: z.array(IdSchema).max(20),
});

export const InterpretRequestSchema = z.strictObject({
  requestId: z.string().min(1).max(80),
  planId: IdSchema,
  baseRevision: z.number().int().min(0).max(100000),
  localNowIso: IsoSchema,
  timeZone: z.string().min(1).max(60),
  text: z.string().min(1).max(MAX_TEXT),
  selectedActivityIds: z.array(IdSchema).max(20),
  activities: z.array(ProjectedActivitySchema).max(MAX_ACTIVITIES),
  resources: z
    .array(z.strictObject({ id: IdSchema, name: z.string().max(60), available: z.boolean() }))
    .max(30),
});

export const InterpretResultSchema = z.strictObject({
  requestId: z.string().min(1).max(80),
  baseRevision: z.number().int().min(0),
  intent: z.enum(INTENTS),
  targetIds: z.array(IdSchema).max(20),
  delayMin: z.number().int().min(0).max(1440).nullable(),
  proposedStartIso: IsoSchema.nullable(),
  proposedEndIso: IsoSchema.nullable(),
  resourceId: IdSchema.nullable(),
  newActivityTitle: z.string().max(120).nullable(),
  newActivityDurationMin: z.number().int().min(1).max(1440).nullable(),
  capacityEndIso: IsoSchema.nullable(),
  summary: z.string().max(500),
  missingFields: z.array(z.string().max(80)).max(10),
  requiresConfirmation: z.literal(true),
});

/** Constant-time-ish comparison for the optional demo access code. */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function capabilities(env) {
  const keyPresent = Boolean(env.OPENAI_API_KEY);
  const aiEnabled = env.AI_ENABLED === 'true' && keyPresent;
  const requiresDemoCode = Boolean(env.AI_DEMO_CODE);
  return {
    aiEnabled,
    aiAuthorized: aiEnabled && !requiresDemoCode,
    webSearchEnabled: false,
    providers: [{ id: 'openai', enabled: aiEnabled }],
    version: VERSION,
    requiresDemoCode,
  };
}

export function aiConfigured(env) {
  return env.AI_ENABLED === 'true' && Boolean(env.OPENAI_API_KEY);
}

export function buildSystemPrompt() {
  return [
    'You convert one short report about a changed day into a strict JSON object for a scheduling app.',
    'The user is in charge. You never invent activity IDs, resources, people or calendar facts.',
    'Use only IDs from the supplied activities/resources. If the report names something ambiguous, pick the best match and list the ambiguity in missingFields.',
    'If the report does not clearly map to an intent, use "unknown" and explain briefly in summary.',
    'Intents:',
    '- missed: an activity was missed (transport, appointment).',
    '- delay: the user is running late by delayMin minutes.',
    '- cancelled: an event was cancelled.',
    '- rescheduled: an event moved to proposedStartIso/proposedEndIso.',
    '- overrun: current work is taking delayMin minutes longer.',
    '- resource-unavailable: a resource (room, laptop, water) cannot be used.',
    '- new-commitment: a new fixed event must be added (title + duration).',
    '- reduced-capacity: the user must stop early at capacityEndIso.',
    '- location-change: the location of an activity changed.',
    '- interrupted: the user was interrupted and needs to resume.',
    'Rules:',
    '- Output JSON only, matching the given shape exactly.',
    '- delayMin is an integer number of minutes or null.',
    '- proposedStartIso, proposedEndIso, capacityEndIso must be ISO-8601 strings with offset, or null.',
    '- resourceId must be an existing resource ID or null.',
    '- targetIds must be a subset of the supplied activity IDs.',
    '- requiresConfirmation must be true.',
    '- summary is one plain sentence in the user’s language.',
    '- Do not give advice about health, law or money.',
  ].join('\n');
}

export function buildUserPrompt(req) {
  return JSON.stringify({
    now: req.localNowIso,
    timeZone: req.timeZone,
    report: req.text,
    selectedActivityIds: req.selectedActivityIds,
    activities: req.activities.map((a) => ({
      id: a.id,
      title: a.title,
      status: a.status,
      start: a.scheduledStart,
      end: a.scheduledEnd,
      durationMin: a.durationMin,
      fixed: a.fixed,
      priority: a.priority,
      resourceIds: a.resourceIds,
    })),
    resources: req.resources,
    outputShape: {
      requestId: 'string',
      baseRevision: 'integer',
      intent: INTENTS,
      targetIds: ['activity id'],
      delayMin: 'integer minutes or null',
      proposedStartIso: 'ISO string or null',
      proposedEndIso: 'ISO string or null',
      resourceId: 'resource id or null',
      newActivityTitle: 'string or null',
      newActivityDurationMin: 'integer minutes or null',
      capacityEndIso: 'ISO string or null',
      summary: 'one sentence',
      missingFields: ['field names that are unclear'],
      requiresConfirmation: true,
    },
  });
}

function json(status, body, extraHeaders = {}) {
  return {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  };
}

/**
 * Handle POST /api/interpret.
 * @param {string} bodyText raw request body
 * @param {Record<string,string|undefined>} env
 * @param {{ headers?: Record<string,string>, ip?: string, limiter?: {hit:(ip:string)=>Promise<{allowed:boolean,retryAfterSec?:number}>}, fetchImpl?: typeof fetch, now?: () => number, timeoutMs?: number }} deps
 */
export async function handleInterpret(bodyText, env, deps = {}) {
  const now = deps.now ?? (() => Date.now());
  const fetchImpl = deps.fetchImpl ?? fetch;
  if (!aiConfigured(env)) return json(503, { error: 'ai_disabled' });
  if (env.AI_DEMO_CODE) {
    const provided = deps.headers?.['x-demo-code'] ?? '';
    if (!safeEqual(provided, env.AI_DEMO_CODE)) return json(401, { error: 'unauthorized' });
  }
  if (typeof bodyText !== 'string' || new TextEncoder().encode(bodyText).length > MAX_BODY_BYTES) {
    return json(413, { error: 'too_large' });
  }
  let raw;
  try {
    raw = JSON.parse(bodyText);
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  const parsed = InterpretRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return json(400, { error: 'invalid_request', issues: parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || 'body'}: ${i.message}`) });
  }
  const req = parsed.data;

  if (deps.limiter) {
    const limit = await deps.limiter.hit(deps.ip ?? 'unknown');
    if (!limit.allowed) {
      return json(429, { error: 'quota_exceeded', retryAfterSec: limit.retryAfterSec ?? 3600 }, { 'retry-after': String(limit.retryAfterSec ?? 3600) });
    }
  }

  const base = (env.OPENAI_API_BASE || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = env.AI_MODEL || DEFAULT_MODEL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? 20000);
  const started = now();
  try {
    const res = await fetchImpl(`${base}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_completion_tokens: Number(env.AI_MAX_OUTPUT_TOKENS || 4000),
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: buildSystemPrompt() },
          { role: 'user', content: buildUserPrompt(req) },
        ],
      }),
      signal: controller.signal,
    });
    if (res.status === 429) return json(429, { error: 'provider_rate_limited' });
    if (!res.ok) {
      return json(502, { error: 'provider_error', providerStatus: res.status });
    }
    const payload = await res.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return json(502, { error: 'provider_error' });
    let output;
    try {
      output = JSON.parse(content);
    } catch {
      return json(502, { error: 'invalid_model_output' });
    }
    const checked = InterpretResultSchema.safeParse(output);
    if (!checked.success) return json(502, { error: 'invalid_model_output' });
    const result = checked.data;
    const known = new Set(req.activities.map((a) => a.id));
    const unknown = result.targetIds.filter((id) => !known.has(id));
    if (unknown.length > 0) return json(502, { error: 'invalid_model_output' });
    const knownResources = new Set(req.resources.map((r) => r.id));
    if (result.resourceId !== null && !knownResources.has(result.resourceId)) {
      return json(502, { error: 'invalid_model_output' });
    }
    return json(200, {
      ...result,
      requestId: req.requestId,
      baseRevision: req.baseRevision,
      requiresConfirmation: true,
      usage: {
        provider: 'openai',
        model,
        latencyMs: Math.max(0, now() - started),
        inputTokens: payload?.usage?.prompt_tokens ?? null,
        outputTokens: payload?.usage?.completion_tokens ?? null,
      },
    });
  } catch (err) {
    if (err && err.name === 'AbortError') return json(504, { error: 'timeout' });
    return json(502, { error: 'provider_unreachable' });
  } finally {
    clearTimeout(timer);
  }
}

/** Simple fixed-window limiter for one Worker isolate or one demo process. */
export function memoryLimiter({ perIpPerHour = 20, dailyCap = DEFAULT_DAILY_CAP, now = () => Date.now() } = {}) {
  const ips = new Map();
  let day = new Date(now()).toISOString().slice(0, 10);
  let dayCount = 0;
  return {
    async hit(ip) {
      const t = now();
      const today = new Date(t).toISOString().slice(0, 10);
      if (today !== day) {
        day = today;
        dayCount = 0;
      }
      if (dayCount >= dailyCap) return { allowed: false, retryAfterSec: 3600 };
      const entry = ips.get(ip);
      if (!entry || t >= entry.resetAt) {
        ips.set(ip, { count: 1, resetAt: t + 3600_000 });
        dayCount++;
        return { allowed: true };
      }
      if (entry.count >= perIpPerHour) return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - t) / 1000) };
      entry.count++;
      dayCount++;
      return { allowed: true };
    },
  };
}
