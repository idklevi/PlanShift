import type { TransportStatus } from '../domain/schemas';

export interface ProviderAttribution {
  name: string;
  url: string;
  note: string;
  officialLinks: { label: string; url: string }[];
}

export interface TransportCapabilities {
  transportEnabled: boolean;
  manualEntryAlwaysAvailable: boolean;
  providers: {
    id: string;
    configured: boolean;
    execution?: 'server' | 'browser-direct';
    modes: string[];
    liveStatus: boolean;
    attribution: ProviderAttribution;
    limits: { note: string };
  }[];
  modes: { id: string; available: boolean; manualOnly?: boolean; reason?: string }[];
  version: string;
}

export interface TransportMeta {
  provider: string;
  fetchedAt: number;
  cached: boolean;
  dataKind: 'live' | 'cached' | 'schedule' | 'timetable';
  sourceUpdatedAt?: number | null;
  cacheAgeMs?: number;
  expiresAt?: number;
  quality?: 'dated-timetable' | 'live-status' | 'schedule' | 'identity';
  uncertainty?: string;
  /** Synthetic data preloaded by a guided example; never a provider response. */
  demo?: boolean;
}

export interface ApiStation {
  code?: string;
  name: string;
  city?: string;
  active?: boolean;
}

export interface ProviderTrainIdentity {
  number: string;
  name: string;
  provider?: string;
  type: string | null;
  source: { code: string; name: string } | null;
  destination: { code: string; name: string } | null;
  runDays: string[];
  popularity: number | null;
  verifiedIdentity: true;
  provenance: 'live-provider';
}

export interface TrainService {
  id: string;
  provider: string;
  mode: 'train';
  serviceNumber: string;
  serviceName: string;
  serviceType?: string;
  runDays: string[];
  from: ApiStation;
  to: ApiStation;
  boardingDate: string;
  serviceStartDate: string;
  departure: string | null;
  arrival: string | null;
  durationMin: number | null;
  distanceKm: number | null;
  verified: boolean;
  provenance: 'live-provider' | 'cached-provider';
  sourceUrl?: string;
  feasible?: boolean;
  reasons?: string[];
  serviceOriginDateConfirmed?: boolean;
  providerUpdatedAt?: number | null;
  dataQuality?: 'dated-timetable' | 'live-status' | 'schedule';
}

export interface TrainLiveStatus {
  provider: string;
  mode: 'train';
  serviceNumber: string;
  serviceName: string;
  serviceStartDate?: string;
  status: TransportStatus;
  delayMin: number | null;
  lastUpdatedAt: string | null;
  isLive: boolean;
  currentLocation: { code?: string; name?: string; status?: string } | null;
  nextHalt: ApiStation | null;
  segment:
    | {
        valid: true;
        boarding: Record<string, unknown>;
        destination: Record<string, unknown>;
        boardingStatus?: 'departed' | 'at-station' | 'unknown';
      }
    | { valid: false; reason: string }
    | null;
  exceptions: { type: string; message: string }[];
  route: Record<string, unknown>[];
  sourceUrl: string;
  sourceUpdatedAt?: number | null;
  retrievedAt?: number;
  lastReportedStation?: { code?: string; name?: string } | null;
  nextReportedStation?: { code?: string; name?: string } | null;
}

export interface ScheduleStop {
  id: string;
  mode: 'train';
  from: ApiStation;
  to: ApiStation;
  scheduledDeparture: number | null;
  scheduledArrival: number | null;
  platform?: string;
}

export interface TrainSchedule {
  provider: string;
  mode: 'train';
  serviceNumber: string;
  serviceName: string;
  serviceType?: string;
  serviceStartDate: string;
  runDays: string[];
  classes: string[];
  from: ApiStation;
  to: ApiStation;
  stops: ScheduleStop[];
  legs: ScheduleStop[];
  segment:
    | {
        valid: boolean;
        reason?: string;
        fromIndex?: number;
        toIndex?: number;
        from?: ApiStation;
        to?: ApiStation;
        scheduledDeparture?: number | null;
        scheduledArrival?: number | null;
        platform?: string;
      }
    | null;
  sourceUrl: string;
}

export class TransportApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'TransportApiError';
    this.code = code;
    this.status = status;
  }
}

interface CachedEntry {
  at: number;
  data: unknown;
  meta: TransportMeta;
}

const CACHE_KEY = 'planshift.transport.cache.v1';
const memory = new Map<string, CachedEntry>();

function readCache(): Record<string, CachedEntry> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CachedEntry>) : {};
  } catch {
    return {};
  }
}

function cacheGet(key: string): CachedEntry | null {
  if (memory.has(key)) return memory.get(key)!;
  const entry = readCache()[key];
  if (!entry) return null;
  memory.set(key, entry);
  return entry;
}

function cacheSet(key: string, entry: CachedEntry): void {
  memory.set(key, entry);
  try {
    const all = readCache();
    all[key] = entry;
    const keys = Object.keys(all)
      .sort((a, b) => all[b].at - all[a].at)
      .slice(0, 12);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(keys.map((k) => [k, all[k]]))));
  } catch {
    // Storage is optional; never make a live request fail because caching failed.
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  cacheKey?: string,
): Promise<{ data: T; meta: TransportMeta; degraded: boolean }> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(path, {
      ...init,
      signal: controller.signal,
      headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers },
    });
    const text = await res.text();
    let body: { success?: boolean; data?: T; meta?: TransportMeta; error?: { code?: string; message?: string } };
    try {
      body = JSON.parse(text);
    } catch {
      throw new TransportApiError(
        'not_configured',
        'Manual journey entry still works. Live lookup needs a configured server-side provider key.',
        res.status,
      );
    }
    if (!res.ok || body.success === false) {
      throw new TransportApiError(body.error?.code ?? 'request_failed', body.error?.message ?? 'Travel lookup failed.', res.status);
    }
    const meta: TransportMeta = body.meta ?? { provider: 'railradar', fetchedAt: Date.now(), cached: false, dataKind: 'live' };
    if (cacheKey && body.data) cacheSet(cacheKey, { at: Date.now(), data: body.data, meta });
    return { data: body.data as T, meta, degraded: false };
  } catch (err) {
    if (cacheKey) {
      const hit = cacheGet(cacheKey);
      if (hit) {
        return {
          data: hit.data as T,
          meta: { ...hit.meta, cached: true, dataKind: 'cached' },
          degraded: true,
        };
      }
    }
    if (err instanceof TransportApiError) throw err;
    throw new TransportApiError(
      navigator.onLine ? 'network_error' : 'offline',
      navigator.onLine ? 'Could not reach the travel service.' : 'You are offline. Manual journey entry still works.',
      0,
    );
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function fetchTransportCapabilities(): Promise<TransportCapabilities> {
  const res = await request<TransportCapabilities>('/api/transport/capabilities');
  return res.data;
}

export async function searchStations(q: string): Promise<ApiStation[]> {
  const res = await request<{ stations: ApiStation[] }>(`/api/transport/stations?q=${encodeURIComponent(q)}`, {}, `stations:${q.toLowerCase()}`);
  return res.data.stations;
}

export async function searchTrainIdentities(
  q: string,
): Promise<{ trains: ProviderTrainIdentity[]; meta: TransportMeta; degraded: boolean }> {
  const key = `train-identities:${q.toLowerCase()}`;
  const res = await request<{ trains: ProviderTrainIdentity[] }>(
    `/api/transport/trains/search?q=${encodeURIComponent(q)}`,
    {},
    key,
  );
  return { trains: res.data.trains, meta: res.meta, degraded: res.degraded };
}

export async function searchTrainJourneys(input: {
  from: string;
  to: string;
  date: string;
  mustArriveBy?: number | null;
  boardingBufferMin?: number;
}): Promise<{ trains: TrainService[]; meta: TransportMeta; degraded: boolean }> {
  const key = `journeys:${input.from}:${input.to}:${input.date}`;
  const res = await request<{ trains: TrainService[]; count: number }>(
    '/api/transport/journeys/search',
    { method: 'POST', body: JSON.stringify(input) },
    key,
  );
  return { trains: res.data.trains, meta: res.meta, degraded: res.degraded };
}

export async function fetchTrainStatus(
  number: string,
  date: string,
  segment: { from?: string; to?: string } = {},
): Promise<{ status: TrainLiveStatus; meta: TransportMeta; degraded: boolean }> {
  const qs = new URLSearchParams({ date });
  if (segment.from) qs.set('from', segment.from);
  if (segment.to) qs.set('to', segment.to);
  const key = `status:${number}:${date}:${segment.from ?? ''}:${segment.to ?? ''}`;
  const res = await request<TrainLiveStatus | { status: TrainLiveStatus }>(
    `/api/transport/trains/${encodeURIComponent(number)}/status?${qs}`,
    {},
    key,
  );
  const raw = res.data;
  const data = typeof raw.status === 'string' ? (raw as TrainLiveStatus) : (raw as { status: TrainLiveStatus }).status;
  return { status: data, meta: res.meta, degraded: res.degraded };
}

export async function fetchTrainSchedule(
  number: string,
  serviceDate: string,
  segment: { from?: string; to?: string } = {},
): Promise<{ schedule: TrainSchedule; meta: TransportMeta; degraded: boolean }> {
  const qs = new URLSearchParams({ serviceDate });
  if (segment.from) qs.set('from', segment.from);
  if (segment.to) qs.set('to', segment.to);
  const res = await request<TrainSchedule>(`/api/transport/trains/${encodeURIComponent(number)}/schedule?${qs}`);
  return { schedule: res.data, meta: res.meta, degraded: res.degraded };
}

export function clearTransportCache(): void {
  memory.clear();
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // ignore
  }
}
