import { z } from 'zod';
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
const memoryCache = new Map<string, { value: unknown; meta: TransportMeta }>();

const StationSchema = z.object({ code: z.string().min(1), name: z.string().min(1) });
const TrainRefSchema = z.record(z.string(), z.string());

const RouteStopSchema = z.object({
  stn_code: z.string().min(1),
  stn_name: z.string().min(1),
  arr_time: z.number().optional(),
  dep_time: z.number().optional(),
  day_num: z.number().int().positive().optional(),
  km: z.number().optional(),
  platform: z.string().optional(),
});
const RouteTrainSchema = z.object({
  number: z.string().min(1),
  name: z.string().min(1),
  type: z.number().optional(),
  dep_time: z.string().nullable().optional(),
  arr_time: z.string().nullable().optional(),
  duration: z.string().nullable().optional(),
  distance_km: z.number().nullable().optional(),
  runs_today: z.boolean().optional(),
  from_stop: RouteStopSchema.optional(),
  to_stop: RouteStopSchema.optional(),
});
const RouteResponseSchema = z.object({ count: z.number().optional(), trains: z.array(RouteTrainSchema) });

const ScheduleStopSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  arr_time: z.string().optional(),
  dep_time: z.string().optional(),
  distance_km: z.number().optional(),
  day: z.number().int().positive().optional(),
  platform: z.string().optional(),
});
const ScheduleResponseSchema = z.object({
  train_number: z.string().optional(),
  train_name: z.string().optional(),
  running_days: z.string().optional(),
  stations: z.array(ScheduleStopSchema),
});

const StatusStopSchema = z.object({
  station_code: z.string().min(1),
  sch_arrival_time: z.string().optional(),
  sch_departure_time: z.string().optional(),
  actual_arrival_time: z.string().optional(),
  actual_departure_time: z.string().optional(),
  sch_arrival_tm: z.number().optional(),
  sch_departure_tm: z.number().optional(),
  actual_arrival_tm: z.number().optional(),
  actual_departure_tm: z.number().optional(),
  sch_arrival_date: z.string().optional(),
  sch_departure_date: z.string().optional(),
  actual_arrival_date: z.string().optional(),
  actual_departure_date: z.string().optional(),
  delay_in_arrival: z.number().nullable().optional(),
  delay_in_departure: z.number().nullable().optional(),
  departed: z.boolean().optional(),
  updated_at: z.string().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  platform: z.string().nullable().optional(),
});
const StatusResponseSchema = z.object({
  train_name: z.string().optional(),
  start_date: z.string().optional(),
  lastUpdateIsoDate: z.string().optional(),
  curStn: z.string().optional(),
  source_station: z.string().optional(),
  destination_station: z.string().optional(),
  days_schedule: z.array(StatusStopSchema),
  eta: z.boolean().optional(),
});

type LokoRouteTrain = z.infer<typeof RouteTrainSchema>;
type LokoSchedule = z.infer<typeof ScheduleResponseSchema>;
type LokoStatus = z.infer<typeof StatusResponseSchema>;
type LokoStatusStop = z.infer<typeof StatusStopSchema>;

function rateDelay(): Promise<void> {
  let last = 0;
  try { last = Number(localStorage.getItem(LAST_CALL_KEY)) || 0; } catch { /* optional */ }
  const wait = Math.max(0, 300 - (Date.now() - last));
  try { localStorage.setItem(LAST_CALL_KEY, String(Date.now() + wait)); } catch { /* optional */ }
  return wait ? new Promise((resolve) => window.setTimeout(resolve, wait)) : Promise.resolve();
}

function meta(
  dataKind: TransportMeta['dataKind'],
  cached: boolean,
  fetchedAt: number,
  quality: NonNullable<TransportMeta['quality']>,
  sourceUpdatedAt: number | null,
  cacheAgeMs = 0,
  uncertainty?: string,
): TransportMeta {
  return {
    provider: 'loko',
    fetchedAt,
    cached,
    dataKind: cached ? 'cached' : dataKind,
    quality,
    sourceUpdatedAt,
    cacheAgeMs,
    expiresAt: fetchedAt + 60_000,
    ...(uncertainty ? { uncertainty } : {}),
  };
}

async function lokoFetch<T>(
  path: string,
  init: RequestInit,
  cacheMs: number,
  schema: z.ZodType<T>,
  quality: NonNullable<TransportMeta['quality']>,
  sourceTimestamp: (value: T) => number | null = () => null,
): Promise<{ data: T; meta: TransportMeta }> {
  const cacheKey = `${path}:${init.body ?? ''}`;
  const now = Date.now();
  const hit = memoryCache.get(cacheKey);
  if (hit && now - hit.meta.fetchedAt < cacheMs) {
    const parsed = schema.safeParse(hit.value);
    if (parsed.success) {
      return {
        data: parsed.data,
        meta: {
          ...hit.meta,
          cached: true,
          dataKind: 'cached',
          cacheAgeMs: now - hit.meta.fetchedAt,
        },
      };
    }
    memoryCache.delete(cacheKey);
  }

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
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { throw new Error('Loko returned an unreadable response. Manual entry still works.'); }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new Error('Loko returned data PlanShift could not verify. Manual entry still works.');
    const fetchedAt = Date.now();
    const sourceUpdatedAt = sourceTimestamp(parsed.data);
    const responseMeta = meta('schedule', false, fetchedAt, quality, sourceUpdatedAt);
    memoryCache.set(cacheKey, { value: parsed.data, meta: responseMeta });
    return { data: parsed.data, meta: responseMeta };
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

function durationMinutes(text: string | null | undefined): number | null {
  const match = text?.match(/(?:(\d+)h)?\s*(?:(\d+)m)?/i);
  if (!match || (!match[1] && !match[2])) return null;
  return (Number(match[1] ?? 0) * 60) + Number(match[2] ?? 0);
}

function normalizeRunDays(mask: string | undefined): string[] {
  const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  if (!mask || !/^[01]{7}$/.test(mask)) return [];
  return names.filter((_, i) => mask[i] === '1');
}

function epochSeconds(value: number | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return value > 10_000_000_000 ? value : value * 1000;
}

function isoDateFromProvider(value: string | undefined): string | null {
  if (!value) return null;
  const dmy = value.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso?.[1] ?? null;
}

function providerTimestamp(stop: LokoStatusStop | undefined): number | null {
  if (!stop?.updated_at) return null;
  const value = Date.parse(stop.updated_at);
  return Number.isNaN(value) ? null : value;
}

function statusSourceTimestamp(value: LokoStatus): number | null {
  const last = value.days_schedule
    .map(providerTimestamp)
    .filter((n): n is number => n !== null)
    .sort((a, b) => b - a)[0];
  if (last) return last;
  if (!value.lastUpdateIsoDate) return null;
  const parsed = Date.parse(value.lastUpdateIsoDate);
  return Number.isNaN(parsed) ? null : parsed;
}

function compactStop(stop: LokoStatusStop) {
  const scheduledArrival = epochSeconds(stop.sch_arrival_tm);
  const scheduledDeparture = epochSeconds(stop.sch_departure_tm);
  const actualArrival = epochSeconds(stop.actual_arrival_tm);
  const actualDeparture = epochSeconds(stop.actual_departure_tm);
  return {
    code: stop.station_code,
    name: stop.station_code,
    scheduledArrival,
    scheduledDeparture,
    actualArrival,
    actualDeparture,
    expectedArrival: null,
    expectedDeparture: null,
    delayArrivalMin: stop.delay_in_arrival ?? null,
    delayDepartureMin: stop.delay_in_departure ?? null,
    platform: stop.platform ?? null,
    departed: Boolean(stop.departed),
    latitude: stop.lat ?? null,
    longitude: stop.lng ?? null,
    providerUpdatedAt: providerTimestamp(stop),
  };
}

export async function lokoSearchStations(q: string): Promise<{ stations: ApiStation[]; meta: TransportMeta }> {
  const result = await lokoFetch(
    `/api/v1/search/station?q=${encodeURIComponent(q)}`,
    {},
    6 * 3600_000,
    z.array(StationSchema),
    'identity',
  );
  return {
    stations: result.data.slice(0, 12).map((row) => ({ code: row.code, name: row.name })),
    meta: result.meta,
  };
}

export async function lokoSearchTrainIdentities(q: string): Promise<{ trains: ProviderTrainIdentity[]; meta: TransportMeta }> {
  const result = await lokoFetch(
    `/api/v1/search/train?q=${encodeURIComponent(q)}`,
    {},
    6 * 3600_000,
    z.array(TrainRefSchema),
    'identity',
  );
  const trains: ProviderTrainIdentity[] = [];
  for (const row of result.data.slice(0, 12)) {
    const [number, name] = Object.entries(row)[0] ?? [];
    if (!number || !name) continue;
    trains.push({
      number,
      name,
      provider: 'loko',
      type: null,
      source: null,
      destination: null,
      runDays: [],
      popularity: null,
      verifiedIdentity: true,
      provenance: 'live-provider',
    });
  }
  return { trains, meta: result.meta };
}

/**
 * Dated route lookup. `date` is the boarding date at the requested from-stop.
 * Loko's `day_num` is relative to the train origin, so a day-2 boarding implies
 * an origin on the previous calendar day. This is a dated timetable, not live
 * running status.
 */
export async function lokoSearchJourneys(from: string, to: string, date: string): Promise<{ trains: TrainService[]; meta: TransportMeta }> {
  const body = JSON.stringify({ from: from.toUpperCase(), to: to.toUpperCase(), date });
  const result = await lokoFetch(
    '/api/v1/search/route',
    { method: 'POST', body },
    5 * 60_000,
    RouteResponseSchema,
    'dated-timetable',
  );
  const trains = result.data.trains.map((train): TrainService => {
    const depClock = train.dep_time ?? null;
    const dep = istEpoch(date, depClock);
    const fromStop = train.from_stop;
    const toStop = train.to_stop;
    const fromMinutes = fromStop?.dep_time;
    const toMinutes = toStop?.arr_time;
    const clockDuration = typeof fromMinutes === 'number' && typeof toMinutes === 'number'
      ? (toMinutes >= fromMinutes ? toMinutes - fromMinutes : 1440 - fromMinutes + toMinutes)
      : null;
    const minutes = durationMinutes(train.duration) ?? clockDuration;
    const arr = dep !== null && minutes !== null ? dep + minutes * 60000 : null;
    const dayNumber = Math.max(1, fromStop?.day_num ?? 1);
    const serviceStartDate = addDaysLocal(date, -(dayNumber - 1));
    const running = train.runs_today !== false;
    const originConfirmed = true;
    return {
      id: `loko:${train.number}:${from.toUpperCase()}:${to.toUpperCase()}:${date}`,
      provider: 'loko',
      mode: 'train',
      serviceNumber: train.number,
      serviceName: train.name,
      serviceType: train.type !== undefined ? `Type ${train.type}` : undefined,
      runDays: [],
      from: { code: fromStop?.stn_code ?? from, name: fromStop?.stn_name ?? from },
      to: { code: toStop?.stn_code ?? to, name: toStop?.stn_name ?? to },
      boardingDate: date,
      serviceStartDate,
      departure: dep !== null ? new Date(dep).toISOString() : null,
      arrival: arr !== null ? new Date(arr).toISOString() : null,
      durationMin: minutes,
      distanceKm: train.distance_km ?? (fromStop?.km !== undefined && toStop?.km !== undefined ? Math.abs(toStop.km - fromStop.km) : null),
      verified: Boolean(dep && arr && running),
      provenance: result.meta.cached ? 'cached-provider' : 'live-provider',
      sourceUrl: `${LOKO_BASE}/api/v1/search/route`,
      feasible: Boolean(dep && arr && running),
      reasons: [
        running ? 'Dated route returned directly by Loko; this is a timetable, not live tracking.' : 'Loko marks this service as not running on the selected date.',
        originConfirmed
          ? dayNumber === 1
            ? 'Boarding is on the service origin date.'
            : `Boarding is day ${dayNumber} of the run; origin date was derived as ${serviceStartDate} from Loko's day number.`
          : `Boarding is day ${dayNumber} of the run; origin date was derived as ${serviceStartDate}. Confirm the run before travel.`,
      ],
      serviceOriginDateConfirmed: originConfirmed,
      providerUpdatedAt: null,
      dataQuality: 'dated-timetable',
    };
  }).sort((a, b) => (Date.parse(a.departure ?? '') || Infinity) - (Date.parse(b.departure ?? '') || Infinity));
  return { trains, meta: result.meta };
}

/**
 * Full timetable. `serviceDate` is the service-origin date when the requested
 * segment includes a day number; otherwise it is the origin date.
 */
export async function lokoSchedule(number: string, serviceDate: string, segment: { from?: string; to?: string } = {}): Promise<{ schedule: TrainSchedule; meta: TransportMeta }> {
  const result = await lokoFetch(
    '/api/v1/train/schedule',
    {
      method: 'POST',
      body: JSON.stringify({ train: number, ...(segment.from ? { stop_from: segment.from.toUpperCase() } : {}), ...(segment.to ? { stop_to: segment.to.toUpperCase() } : {}) }),
    },
    6 * 3600_000,
    ScheduleResponseSchema,
    'schedule',
  );
  const rows = result.data.stations;
  const firstDay = rows.reduce((min, row) => Math.min(min, row.day ?? 1), Number.POSITIVE_INFINITY);
  const baselineDay = Number.isFinite(firstDay) ? firstDay : 1;
  const fromIndex = segment.from ? rows.findIndex((row) => row.code.toUpperCase() === segment.from!.toUpperCase()) : 0;
  const toIndex = segment.to ? rows.findIndex((row) => row.code.toUpperCase() === segment.to!.toUpperCase()) : rows.length - 1;
  const boardingDay = rows[fromIndex >= 0 ? fromIndex : 0]?.day ?? baselineDay;
  const originDate = addDaysLocal(serviceDate, -Math.max(0, boardingDay - baselineDay));
  const stops: ScheduleStop[] = rows.map((row) => {
    const dayOffset = Math.max(0, (row.day ?? baselineDay) - baselineDay);
    return {
      id: `${number}:${row.code}`,
      mode: 'train',
      from: { code: row.code, name: row.name },
      to: { code: row.code, name: row.name },
      scheduledDeparture: istEpoch(originDate, row.dep_time, dayOffset),
      scheduledArrival: istEpoch(originDate, row.arr_time, dayOffset),
      platform: row.platform && row.platform !== '0' ? row.platform : undefined,
    };
  });
  const valid = fromIndex >= 0 && toIndex > fromIndex;
  const schedule: TrainSchedule = {
    provider: 'loko',
    mode: 'train',
    serviceNumber: result.data.train_number ?? number,
    serviceName: result.data.train_name ?? number,
    serviceType: undefined,
    serviceStartDate: originDate,
    runDays: normalizeRunDays(result.data.running_days),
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
  return { schedule, meta: result.meta };
}

/**
 * Only call from an explicit "check running status" action, never a background
 * refresh. The route-level response is adapted to the person's boarding and
 * destination stops; train-wide location is not proof that boarding happened.
 */
export async function lokoLiveStatus(
  number: string,
  date: string,
  segment: { from?: string; to?: string } = {},
): Promise<{ status: TrainLiveStatus; meta: TransportMeta }> {
  const result = await lokoFetch(
    '/api/v1/train/live/status',
    { method: 'POST', body: JSON.stringify({ train_number: number, date }) },
    60_000,
    StatusResponseSchema,
    'live-status',
    statusSourceTimestamp,
  );
  const days = result.data.days_schedule;
  const route = days.map(compactStop);
  const departed = days.filter((stop) => stop.departed);
  const last = departed.at(-1) ?? null;
  const next = days.find((stop) => !stop.departed) ?? null;
  const lastReportedIndex = last ? days.indexOf(last) : -1;
  const nextReportedIndex = next ? days.indexOf(next) : -1;
  const delay = last?.delay_in_departure ?? last?.delay_in_arrival ?? null;
  const hasActuals = days.some((stop) => stop.actual_arrival_tm || stop.actual_departure_tm);
  const isLive = Boolean(result.data.lastUpdateIsoDate || hasActuals);

  const findIndex = (code: string | undefined) => code
    ? days.findIndex((stop) => stop.station_code.toUpperCase() === code.toUpperCase())
    : -1;
  const fromIndex = findIndex(segment.from);
  const toIndex = findIndex(segment.to);
  const boarding = fromIndex >= 0 ? compactStop(days[fromIndex]) : null;
  const destination = toIndex >= 0 ? compactStop(days[toIndex]) : null;
  const boardingStatus: 'departed' | 'at-station' | 'unknown' = boarding
    ? (boarding.actualDeparture !== null || boarding.departed
        ? 'departed'
        : (result.data.curStn && segment.from && result.data.curStn.toUpperCase() === segment.from.toUpperCase())
          ? 'at-station'
          : 'unknown')
    : 'unknown';

  let segmentResult: TrainLiveStatus['segment'] = null;
  if (segment.from || segment.to) {
    if (!boarding) segmentResult = { valid: false, reason: `Loko's route does not include boarding station ${segment.from}.` };
    else if (!destination) segmentResult = { valid: false, reason: `Loko's route does not include destination ${segment.to}.` };
    else if (fromIndex < 0 || toIndex <= fromIndex) segmentResult = { valid: false, reason: 'The boarding and destination stations are not in the expected order.' };
    else segmentResult = { valid: true, boarding, destination, boardingStatus };
  }

  let status: TransportStatus;
  if (destination?.actualArrival !== null && destination?.actualArrival !== undefined) status = 'arrived';
  else if (boardingStatus === 'departed') status = 'departed';
  else if (delay !== null && delay > 0) status = 'delayed';
  else if (isLive) status = 'on-time';
  else status = 'scheduled';

  const exceptions: { type: string; message: string }[] = [];
  if (result.data.eta) exceptions.push({ type: 'eta', message: 'Loko reports an estimated arrival rather than a measured position.' });
  if (!isLive) exceptions.push({ type: 'not-live', message: 'Loko returned the scheduled run but no confirmed live movement.' });
  if (segmentResult?.valid && boardingStatus === 'unknown') {
    exceptions.push({ type: 'boarding-unknown', message: 'Loko has not established a departure from your boarding station. This is not proof that you boarded.' });
  }
  if (segmentResult && !segmentResult.valid) exceptions.push({ type: 'segment', message: segmentResult.reason });
  const providerDate = isoDateFromProvider(result.data.start_date);
  if (providerDate && providerDate !== date) {
    exceptions.push({ type: 'service-date', message: `Loko identifies this run as starting ${providerDate}, not ${date}. Check that you opened the correct run.` });
  }

  return {
    status: {
      provider: 'loko',
      mode: 'train',
      serviceNumber: number,
      serviceName: result.data.train_name ?? number,
      serviceStartDate: providerDate ?? date,
      status,
      delayMin: delay,
      lastUpdatedAt: result.data.lastUpdateIsoDate ?? null,
      isLive,
      currentLocation: result.data.curStn ? { code: result.data.curStn, name: result.data.curStn } : null,
      nextHalt: next?.station_code ? { code: next.station_code, name: next.station_code } : null,
      segment: segmentResult,
      exceptions,
      route,
      sourceUrl: `${LOKO_BASE}/api/v1/train/live/status`,
      sourceUpdatedAt: result.meta.sourceUpdatedAt ?? null,
      retrievedAt: result.meta.fetchedAt,
      lastReportedStation: lastReportedIndex >= 0 ? { code: days[lastReportedIndex].station_code, name: days[lastReportedIndex].station_code } : null,
      nextReportedStation: nextReportedIndex >= 0 ? { code: days[nextReportedIndex].station_code, name: days[nextReportedIndex].station_code } : null,
    },
    meta: result.meta,
  };
}
