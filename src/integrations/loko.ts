import type { ApiStation, ProviderTrainIdentity, ScheduleStop, TrainLiveStatus, TrainSchedule, TrainService, TransportMeta } from './transport';
import type { TransportStatus } from '../domain/schemas';
import { addDaysLocal } from '../domain/time';

/**
 * Loko is a keyless, browser-only provider. PlanShift calls it only after an
 * explicit person action. Requests are never proxied, polled or run in bulk.
 * Docs: https://loko.devh.in/docs, base: https://lokox.devh.in
 */
export const LOKO_BASE = 'https://lokox.devh.in';
export const LOKO_ATTRIBUTION = {
  name: 'Loko',
  url: 'https://loko.devh.in',
  note: 'Direct, user-initiated browser requests under Loko terms. 4 requests/second. Not a booking or guaranteed live feed.',
  officialLinks: [{ label: 'Loko API documentation', url: 'https://loko.devh.in/docs' }],
};

const LAST_CALL_KEY = 'planshift.loko.last-call';
const memoryCache = new Map<string, { at: number; value: unknown }>();

interface LokoStation { code: string; name: string }
interface LokoTrainRef { [number: string]: string }
interface LokoRouteStop { stn_code: string; stn_name: string; arr_time: number; dep_time: number; day_num: number; km?: number; platform?: string }
interface LokoRouteTrain {
  number: string; name: string; type?: number; from_code?: string; from_name?: string; to_code?: string; to_name?: string;
  dep_time?: string; arr_time?: string; duration?: string; distance_km?: number; runs_today?: boolean;
  from_stop?: LokoRouteStop; to_stop?: LokoRouteStop;
}
interface LokoScheduleStop { code: string; name: string; arr_time: string; dep_time: string; halt_min?: number; distance_km?: number; day?: number; platform?: string; lat?: number; lng?: number }
interface LokoSchedule { train_number: string; train_name: string; from_stn?: string; to_stn?: string; running_days?: string; stations: LokoScheduleStop[] }
interface LokoStatusStop {
  station_code: string; sch_arrival_time?: string; sch_departure_time?: string; actual_arrival_time?: string; actual_departure_time?: string;
  delay_in_arrival?: number; delay_in_departure?: number; departed?: boolean; lat?: number; lng?: number; platform?: string;
}
interface LokoStatus {
  train_name?: string; start_date?: string; lastUpdateIsoDate?: string; curStn?: string; source_station?: string; destination_station?: string;
  days_schedule?: LokoStatusStop[]; eta?: boolean;
}

function rateDelay(): Promise<void> {
  let last = 0;
  try { last = Number(localStorage.getItem(LAST_CALL_KEY)) || 0; } catch { /* optional */ }
  const wait = Math.max(0, 300 - (Date.now() - last));
  try { localStorage.setItem(LAST_CALL_KEY, String(Date.now() + wait)); } catch { /* optional */ }
  return wait ? new Promise((resolve) => window.setTimeout(resolve, wait)) : Promise.resolve();
}

async function lokoRequest<T>(path: string, init: RequestInit = {}, cacheMs = 0): Promise<T> {
  const cacheKey = `${path}:${init.body ?? ''}`;
  const hit = memoryCache.get(cacheKey);
  if (hit && Date.now() - hit.at < cacheMs) return hit.value as T;
  await rateDelay();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${LOKO_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers },
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Loko returned HTTP ${res.status}. Try again, or enter the journey manually.`);
    let value: T;
    try { value = JSON.parse(text) as T; } catch { throw new Error('Loko returned an unreadable response. Manual entry still works.'); }
    memoryCache.set(cacheKey, { at: Date.now(), value });
    return value;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw new Error('Loko took too long to respond. Manual entry still works.');
    throw err;
  } finally {
    window.clearTimeout(timeout);
  }
}

function istEpoch(date: string, clock: string | null | undefined, dayOffset = 0): number | null {
  if (!clock || !/^\d{2}:\d{2}$/.test(clock)) return null;
  const base = addDaysLocal(date, dayOffset);
  const value = Date.parse(`${base}T${clock}:00+05:30`);
  return Number.isNaN(value) ? null : value;
}

function durationMinutes(text: string | undefined): number | null {
  const match = text?.match(/(?:(\d+)h)?\s*(?:(\d+)m)?/i);
  if (!match || (!match[1] && !match[2])) return null;
  return (Number(match[1] ?? 0) * 60) + Number(match[2] ?? 0);
}

function normalizeRunDays(mask: string | undefined): string[] {
  const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  if (!mask || !/^[01]{7}$/.test(mask)) return [];
  return names.filter((_, i) => mask[i] === '1');
}

function lokoMeta(cached = false): TransportMeta {
  return { provider: 'loko', fetchedAt: Date.now(), cached, dataKind: cached ? 'cached' : 'live' };
}

export async function lokoSearchStations(q: string): Promise<{ stations: ApiStation[]; meta: TransportMeta }> {
  const rows = await lokoRequest<LokoStation[]>(`/api/v1/search/station?q=${encodeURIComponent(q)}`, {}, 6 * 3600_000);
  return { stations: rows.slice(0, 12).map((row) => ({ code: row.code, name: row.name, active: undefined })), meta: lokoMeta() };
}

export async function lokoSearchTrainIdentities(q: string): Promise<{ trains: ProviderTrainIdentity[]; meta: TransportMeta }> {
  const rows = await lokoRequest<LokoTrainRef[]>(`/api/v1/search/train?q=${encodeURIComponent(q)}`, {}, 6 * 3600_000);
  const trains: ProviderTrainIdentity[] = [];
  for (const row of rows.slice(0, 12)) {
    const [number, name] = Object.entries(row)[0] ?? [];
    if (!number || !name) continue;
    trains.push({ number, name, provider: 'loko', type: null, source: null, destination: null, runDays: [], popularity: null, verifiedIdentity: true, provenance: 'live-provider' });
  }
  return { trains, meta: lokoMeta() };
}

/** Dated route lookup. This is the production journey search when RailRadar is absent. */
export async function lokoSearchJourneys(from: string, to: string, date: string): Promise<{ trains: TrainService[]; meta: TransportMeta }> {
  const body = JSON.stringify({ from: from.toUpperCase(), to: to.toUpperCase(), date });
  const result = await lokoRequest<{ count: number; trains: LokoRouteTrain[] }>('/api/v1/search/route', { method: 'POST', body }, 5 * 60_000);
  const trains = (result.trains ?? []).map((train): TrainService => {
    const depClock = train.dep_time ?? null;
    const dep = istEpoch(date, depClock);
    const minutes = durationMinutes(train.duration);
    const arr = dep !== null && minutes !== null ? dep + minutes * 60000 : null;
    const fromStop = train.from_stop;
    const toStop = train.to_stop;
    return {
      id: `loko:${train.number}:${from}:${to}:${date}`,
      provider: 'loko',
      mode: 'train',
      serviceNumber: train.number,
      serviceName: train.name,
      serviceType: train.type !== undefined ? `Type ${train.type}` : undefined,
      runDays: [],
      from: { code: fromStop?.stn_code ?? from, name: fromStop?.stn_name ?? from },
      to: { code: toStop?.stn_code ?? to, name: toStop?.stn_name ?? to },
      boardingDate: date,
      serviceStartDate: date,
      departure: dep !== null ? new Date(dep).toISOString() : null,
      arrival: arr !== null ? new Date(arr).toISOString() : null,
      durationMin: minutes,
      distanceKm: train.distance_km ?? (fromStop?.km !== undefined && toStop?.km !== undefined ? Math.abs(toStop.km - fromStop.km) : null),
      verified: Boolean(dep && arr && train.runs_today !== false),
      provenance: 'live-provider',
      sourceUrl: `${LOKO_BASE}/api/v1/search/route`,
      feasible: Boolean(dep && arr && train.runs_today !== false),
      reasons: [train.runs_today === false ? 'Loko marks this service as not running on the selected date.' : 'Dated route returned directly by Loko; confirm before travel.'],
    };
  }).sort((a, b) => (Date.parse(a.departure ?? '') || Infinity) - (Date.parse(b.departure ?? '') || Infinity));
  return { trains, meta: lokoMeta() };
}

export async function lokoSchedule(number: string, serviceDate: string, segment: { from?: string; to?: string } = {}): Promise<{ schedule: TrainSchedule; meta: TransportMeta }> {
  const result = await lokoRequest<LokoSchedule>('/api/v1/train/schedule', {
    method: 'POST',
    body: JSON.stringify({ train: number, ...(segment.from ? { stop_from: segment.from } : {}), ...(segment.to ? { stop_to: segment.to } : {}) }),
  }, 6 * 3600_000);
  const rows = result.stations ?? [];
  const firstDay = rows[0]?.day ?? 1;
  const serviceStartDate = addDaysLocal(serviceDate, -Math.max(0, firstDay - 1));
  const stops: ScheduleStop[] = rows.map((row) => {
    const dayOffset = Math.max(0, (row.day ?? firstDay) - firstDay);
    return {
      id: `${number}:${row.code}`,
      mode: 'train',
      from: { code: row.code, name: row.name },
      to: { code: row.code, name: row.name },
      scheduledDeparture: istEpoch(serviceStartDate, row.dep_time, dayOffset),
      scheduledArrival: istEpoch(serviceStartDate, row.arr_time, dayOffset),
      platform: row.platform && row.platform !== '0' ? row.platform : undefined,
    };
  });
  const fromIndex = segment.from ? stops.findIndex((stop) => stop.from.code === segment.from) : 0;
  const toIndex = segment.to ? stops.findIndex((stop) => stop.from.code === segment.to) : stops.length - 1;
  const valid = fromIndex >= 0 && toIndex > fromIndex;
  const schedule: TrainSchedule = {
    provider: 'loko',
    mode: 'train',
    serviceNumber: result.train_number ?? number,
    serviceName: result.train_name ?? number,
    serviceType: undefined,
    serviceStartDate,
    runDays: normalizeRunDays(result.running_days),
    classes: [],
    from: stops[0]?.from ?? { code: segment.from ?? '', name: segment.from ?? '' },
    to: stops.at(-1)?.to ?? { code: segment.to ?? '', name: segment.to ?? '' },
    stops,
    legs: stops,
    segment: valid ? {
      valid: true,
      fromIndex,
      toIndex,
      from: stops[fromIndex].from,
      to: stops[toIndex].to,
      scheduledDeparture: stops[fromIndex].scheduledDeparture,
      scheduledArrival: stops[toIndex].scheduledArrival,
      platform: stops[fromIndex].platform,
    } : { valid: false, reason: 'The selected stations are not in that order on this train.' },
    sourceUrl: `${LOKO_BASE}/api/v1/train/schedule`,
  };
  return { schedule, meta: lokoMeta() };
}

/** Only call from an explicit "check running status" action, never a background refresh. */
export async function lokoLiveStatus(number: string, date: string): Promise<{ status: TrainLiveStatus; meta: TransportMeta }> {
  const result = await lokoRequest<LokoStatus>('/api/v1/train/live/status', {
    method: 'POST',
    body: JSON.stringify({ train_number: number, date }),
  }, 60_000);
  const days = result.days_schedule ?? [];
  const departed = days.filter((stop) => stop.departed);
  const last = departed.at(-1) ?? null;
  const next = days.find((stop) => !stop.departed) ?? null;
  const delay = last?.delay_in_departure ?? last?.delay_in_arrival ?? null;
  const status: TransportStatus = delay !== null && delay > 0 ? 'delayed' : last ? 'departed' : 'scheduled';
  const route = days.map((stop) => ({
    stationCode: stop.station_code,
    scheduledArrival: stop.sch_arrival_time ?? null,
    scheduledDeparture: stop.sch_departure_time ?? null,
    actualArrival: stop.actual_arrival_time ?? null,
    actualDeparture: stop.actual_departure_time ?? null,
    delayArrivalMin: stop.delay_in_arrival ?? null,
    delayDepartureMin: stop.delay_in_departure ?? null,
    platform: stop.platform ?? null,
    departed: Boolean(stop.departed),
    latitude: stop.lat ?? null,
    longitude: stop.lng ?? null,
  }));
  return {
    status: {
      provider: 'loko',
      mode: 'train',
      serviceNumber: number,
      serviceName: result.train_name ?? number,
      serviceStartDate: result.start_date,
      status,
      delayMin: delay,
      lastUpdatedAt: result.lastUpdateIsoDate ?? null,
      isLive: true,
      currentLocation: result.curStn ? { code: result.curStn } : null,
      nextHalt: next?.station_code ? { code: next.station_code, name: next.station_code } : null,
      segment: null,
      exceptions: result.eta ? [{ type: 'eta', message: 'Loko reports an estimated arrival rather than a measured position.' }] : [],
      route,
      sourceUrl: `${LOKO_BASE}/api/v1/train/live/status`,
    },
    meta: lokoMeta(),
  };
}
