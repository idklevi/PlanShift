// RailRadar provider adapter. Server-side only.
// Documented at https://railradar.in/docs; independent provider, not IRCTC.
// Field names below follow the provider's documented example responses.

const IST = '+05:30';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export class ProviderError extends Error {
  constructor(code, message, status = 502, retryAfterSec = null) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

function validDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function istIso(date, time, day = 1) {
  if (!validDate(date) || !/^\d{2}:\d{2}$/.test(time ?? '')) return null;
  const base = addDays(date, Math.max(0, Number(day || 1) - 1));
  const value = `${base}T${time}:00${IST}`;
  return Number.isNaN(Date.parse(value)) ? null : value;
}

export function istToday(now = Date.now()) {
  return new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
}

function station(s) {
  if (!s || typeof s !== 'object') return { name: 'Unknown station' };
  const name = typeof s.name === 'string' ? s.name : typeof s.stationName === 'string' ? s.stationName : 'Unknown station';
  const code = typeof s.code === 'string' ? s.code : typeof s.stationCode === 'string' ? s.stationCode : undefined;
  return code ? { code, name } : { name };
}

function serviceStartDateForBoarding(boardingDate, day) {
  return addDays(boardingDate, -(Math.max(1, Number(day || 1)) - 1));
}

function departureFromBetween(train, boardingDate) {
  const from = train.from ?? {};
  return istIso(boardingDate, from.departure, 1);
}

function arrivalFromBetween(train, boardingDate) {
  const from = train.from ?? {};
  const to = train.to ?? {};
  const fromDay = Math.max(1, Number(from.day || 1));
  const toDay = Math.max(fromDay, Number(to.day || fromDay));
  return istIso(boardingDate, to.arrival, toDay - fromDay + 1);
}

export function normalizeBetween(payload, fromCode, toCode, boardingDate) {
  const data = payload?.data;
  if (!data || !Array.isArray(data.trains)) throw new ProviderError('provider_bad_shape', 'The provider returned an unexpected train list.', 502);
  return {
    from: station(data.from),
    to: station(data.to),
    boardingDate,
    trains: data.trains.map((entry) => {
      const tr = entry.train ?? {};
      const from = entry.from ?? {};
      const to = entry.to ?? {};
      const departure = departureFromBetween(entry, boardingDate);
      const arrival = arrivalFromBetween(entry, boardingDate);
      return {
        id: `railradar:${tr.number}:${boardingDate}:${fromCode}:${toCode}`,
        provider: 'railradar',
        mode: 'train',
        serviceNumber: String(tr.number ?? ''),
        serviceName: String(tr.name ?? ''),
        serviceType: tr.type ? String(tr.type) : undefined,
        runDays: Array.isArray(tr.runDays) ? tr.runDays.slice(0, 7).map(String) : [],
        from: station(from),
        to: station(to),
        boardingDate,
        serviceStartDate: serviceStartDateForBoarding(boardingDate, from.day),
        departure,
        arrival,
        durationMin: Number.isFinite(Number(entry.duration)) ? Number(entry.duration) : null,
        distanceKm: Number.isFinite(Number(entry.distance)) ? Number(entry.distance) : null,
        verified: true,
        provenance: 'live-provider',
        sourceUrl: `https://railradar.in/trains/${encodeURIComponent(String(tr.number ?? ''))}`,
      };
    }),
    count: Number(data.count ?? data.trains.length),
  };
}

export function normalizeStations(payload) {
  if (!Array.isArray(payload?.data)) throw new ProviderError('provider_bad_shape', 'The provider returned an unexpected station list.', 502);
  return payload.data.slice(0, 20).map((s) => ({
    ...station(s),
    city: typeof s.city === 'string' ? s.city : undefined,
    active: s.isActive !== false,
  }));
}

/** Normalize the documented /v1/lookup/search/trains autocomplete response. */
export function normalizeTrainSearch(payload) {
  if (!Array.isArray(payload?.data)) throw new ProviderError('provider_bad_shape', 'The provider returned an unexpected train search result.', 502);
  return payload.data.slice(0, 20).map((t) => ({
    number: String(t.number ?? '').slice(0, 20),
    name: String(t.name ?? '').slice(0, 160),
    type: t.type ? String(t.type).slice(0, 60) : null,
    source: t.source ? { code: String(t.source).slice(0, 10), name: String(t.sourceName ?? t.source).slice(0, 120) } : null,
    destination: t.dest ? { code: String(t.dest).slice(0, 10), name: String(t.destName ?? t.destination ?? t.dest).slice(0, 120) } : null,
    runDays: Array.isArray(t.runDays) ? t.runDays.slice(0, 7).map(String) : [],
    popularity: Number.isFinite(Number(t.popularity)) ? Number(t.popularity) : null,
    verifiedIdentity: true,
    provenance: 'live-provider',
  })).filter((t) => t.number && t.name);
}

/** Convert a schedule route (HH:mm + day offsets) into absolute legs. */
export function normalizeSchedule(payload, serviceDate, opts = {}) {
  const data = payload?.data;
  if (!data || !data.train || !Array.isArray(data.route)) {
    throw new ProviderError('provider_bad_shape', 'The provider returned an unexpected schedule.', 502);
  }
  const legs = [];
  for (const stop of data.route) {
    const st = station(stop.station ?? stop);
    const arrTime = stop.arrival;
    const depTime = stop.departure;
    const arrDay = Number(stop.arrivalDay ?? 1);
    const depDay = Number(stop.departureDay ?? arrDay);
    const depIso = depTime ? istIso(serviceDate, depTime, depDay) : null;
    const arrIso = arrTime ? istIso(serviceDate, arrTime, arrDay) : null;
    legs.push({
      id: `stop:${stop.sequence ?? legs.length + 1}`,
      mode: 'train',
      from: st,
      to: st,
      serviceNumber: String(data.train.number ?? ''),
      scheduledDeparture: depIso ? Date.parse(depIso) : null,
      scheduledArrival: arrIso ? Date.parse(arrIso) : null,
      platform: stop.platform ? String(stop.platform) : undefined,
    });
  }
  // A leg represents travel from this stop to the next. Keep every stop for
  // segment checks, but expose actual between-stop legs where times allow.
  const travelLegs = legs.map((leg, i) => {
    const next = legs[i + 1];
    return {
      ...leg,
      to: next ? next.from : station(data.train.destination),
      scheduledDeparture: leg.scheduledDeparture,
      scheduledArrival: next ? next.scheduledArrival : null,
    };
  });
  const train = data.train;
  const fromIndex = opts.from ? legs.findIndex((l) => l.from.code === opts.from.toUpperCase()) : -1;
  const toIndex = opts.to ? legs.findIndex((l) => l.from.code === opts.to.toUpperCase()) : -1;
  return {
    provider: 'railradar',
    mode: 'train',
    serviceNumber: String(train.number ?? ''),
    serviceName: String(train.name ?? ''),
    serviceType: train.type ? String(train.type) : undefined,
    serviceStartDate: serviceDate,
    runDays: Array.isArray(train.runDays) ? train.runDays.slice(0, 7).map(String) : [],
    classes: Array.isArray(train.classes) ? train.classes.slice(0, 12).map(String) : [],
    from: station(train.source),
    to: station(train.destination),
    stops: legs,
    legs: travelLegs,
    segment: opts.from && opts.to
      ? fromIndex >= 0 && toIndex >= 0 && fromIndex < toIndex
        ? {
            valid: true,
            fromIndex,
            toIndex,
            from: legs[fromIndex].from,
            to: legs[toIndex].from,
            scheduledDeparture: travelLegs[fromIndex].scheduledDeparture,
            scheduledArrival: legs[toIndex].scheduledArrival,
            platform: travelLegs[fromIndex].platform,
          }
        : { valid: false, reason: 'The schedule does not contain both stations in the requested order.' }
      : null,
    sourceUrl: `https://railradar.in/trains/${encodeURIComponent(String(train.number ?? ''))}`,
  };
}

function liveStatus(data) {
  const ex = Array.isArray(data.exceptions) ? data.exceptions : [];
  const text = ex.map((e) => `${e.type ?? ''} ${e.message ?? ''}`.toLowerCase()).join(' ');
  if (text.includes('cancel')) return 'cancelled';
  if (text.includes('divert')) return 'diverted';
  if (text.includes('resched')) return 'rescheduled';
  const status = String(data.status ?? '').toLowerCase();
  if (status.includes('cancel')) return 'cancelled';
  if (status.includes('completed') || status.includes('arrived')) return 'arrived';
  if ((Number(data.delayMinutes) || 0) >= 5) return 'delayed';
  if (status.includes('running') || data.isLive) return 'on-time';
  if (status.includes('not-started') || status.includes('scheduled')) return 'scheduled';
  return 'unknown';
}

export function normalizeLive(payload, opts = {}) {
  const data = payload?.data;
  if (!data || !Array.isArray(data.route)) throw new ProviderError('provider_bad_shape', 'The provider returned an unexpected live status.', 502);
  const route = data.route.map((stop) => {
    const st = station(stop);
    return {
      id: `live:${stop.sequence ?? 0}`,
      mode: 'train',
      from: st,
      to: st,
      serviceNumber: String(data.trainNumber ?? ''),
      scheduledDeparture: stop.scheduledDeparture ? String(stop.scheduledDeparture) : null,
      scheduledArrival: stop.scheduledArrival ? String(stop.scheduledArrival) : null,
      expectedDeparture: stop.expectedDeparture ? String(stop.expectedDeparture) : undefined,
      expectedArrival: stop.expectedArrival ? String(stop.expectedArrival) : undefined,
      actualDeparture: stop.actualDeparture ? String(stop.actualDeparture) : undefined,
      actualArrival: stop.actualArrival ? String(stop.actualArrival) : undefined,
      platform: stop.platform ? String(stop.platform) : undefined,
    };
  });
  const findIndex = (code) => route.findIndex((l) => l.from.code === String(code).toUpperCase());
  const fromIndex = opts.from ? findIndex(opts.from) : -1;
  const toIndex = opts.to ? findIndex(opts.to) : -1;
  const segment =
    fromIndex >= 0 && toIndex >= 0 && fromIndex < toIndex
      ? { valid: true, boarding: route[fromIndex], destination: route[toIndex] }
      : opts.from && opts.to
        ? { valid: false, reason: 'The live route does not contain both stations in the requested order.' }
        : null;
  const exceptions = Array.isArray(data.exceptions)
    ? data.exceptions.slice(0, 10).map((e) => ({
        type: String(e.type ?? 'unknown').slice(0, 40),
        message: String(e.message ?? '').slice(0, 240),
      }))
    : [];
  return {
    provider: 'railradar',
    mode: 'train',
    serviceNumber: String(data.trainNumber ?? opts.number ?? ''),
    serviceName: String(data.trainName ?? ''),
    serviceStartDate: typeof data.startDate === 'string' ? data.startDate : opts.serviceDate,
    status: liveStatus(data),
    delayMin: Number.isFinite(Number(data.delayMinutes)) ? Number(data.delayMinutes) : null,
    lastUpdatedAt: typeof data.lastUpdatedAt === 'string' ? data.lastUpdatedAt : null,
    isLive: Boolean(data.isLive),
    currentLocation: data.currentLocation
      ? {
          code: data.currentLocation.stationCode ? String(data.currentLocation.stationCode) : undefined,
          name: data.currentLocation.stationName ? String(data.currentLocation.stationName) : undefined,
          status: data.currentLocation.status ? String(data.currentLocation.status) : undefined,
        }
      : null,
    nextHalt: data.nextHalt ? station(data.nextHalt) : null,
    segment,
    exceptions,
    route,
    sourceUrl: `https://railradar.in/trains/${encodeURIComponent(String(data.trainNumber ?? opts.number ?? ''))}`,
  };
}

function providerMessage(status, body) {
  const err = body?.error;
  const code = typeof err?.code === 'string' ? err.code : '';
  const message = typeof err?.message === 'string' ? err.message : '';
  if (status === 401 || status === 403 && code.includes('AUTH')) return ['provider_auth', 'The transport provider rejected its server key.', 503];
  if (status === 403) return ['provider_plan', 'This journey is outside the provider plan or date range.', 422];
  if (status === 404) return ['not_found', 'The provider could not find that train or station.', 404];
  if (status === 422) return ['not_running', message || 'That service does not run on the requested date.', 422];
  if (status === 429) return ['provider_rate_limited', 'The provider rate limit was reached. Try later or enter details manually.', 429];
  return ['provider_unavailable', 'The transport provider is temporarily unavailable.', 502];
}

export function createRailRadarAdapter(env, deps = {}) {
  const base = String(env.RAILRADAR_BASE_URL || 'https://api.railradar.in').replace(/\/+$/, '');
  const key = env.RAILRADAR_API_KEY;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = Math.max(1000, Math.min(15000, Number(env.TRANSPORT_TIMEOUT_MS) || 8000));

  async function call(pathname, params = {}) {
    if (!key) throw new ProviderError('provider_not_configured', 'Live train data is not configured on this deployment.', 503);
    const url = new URL(`${base}${pathname}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'GET',
        headers: { authorization: `Bearer ${key}`, accept: 'application/json', 'user-agent': 'PlanShift/2.1 (transport gateway)' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new ProviderError(timedOut ? 'provider_timeout' : 'provider_network', timedOut ? 'The transport provider took too long to answer.' : 'Could not reach the transport provider.', 504);
    }
    const text = await res.text();
    if (text.length > 2_000_000) throw new ProviderError('provider_too_large', 'The provider response was too large.', 502);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ProviderError('provider_bad_json', 'The transport provider returned unreadable data.', 502);
    }
    if (!res.ok || body?.success === false) {
      const [code, msg, status] = providerMessage(res.status, body);
      throw new ProviderError(code, msg, status, res.headers.get('retry-after'));
    }
    return body;
  }

  return {
    id: 'railradar',
    configured: Boolean(key),
    async stations(q) {
      return normalizeStations(await call('/v1/lookup/search/stations', { q, limit: 10 }));
    },
    async trains(q) {
      return normalizeTrainSearch(await call('/v1/lookup/search/trains', { q, limit: 10, lang: 'en' }));
    },
    async between(from, to, date) {
      return normalizeBetween(await call(`/v1/trains/between/${encodeURIComponent(from)}/${encodeURIComponent(to)}`, { date, live: true }), from, to, date);
    },
    async schedule(number, serviceDate, opts = {}) {
      return normalizeSchedule(await call(`/v1/trains/${encodeURIComponent(number)}`, { haltsOnly: false }), serviceDate, opts);
    },
    async status(number, date, opts = {}) {
      return normalizeLive(await call(`/v1/trains/${encodeURIComponent(number)}/live`, { date, haltsOnly: true }), { ...opts, number, serviceDate: date });
    },
  };
}

export const providerAttribution = {
  name: 'RailRadar',
  url: 'https://railradar.in',
  note: 'RailRadar is an independent provider and is not affiliated with Indian Railways, CRIS or IRCTC. Live positions use anonymised GPS reports; verify critical travel details on official channels.',
  officialLinks: [
    { label: 'NTES train enquiry', url: 'https://enquiry.indianrail.gov.in/ntes/' },
    { label: 'IRCTC', url: 'https://www.irctc.co.in/' },
  ],
};

export const _test = { addDays, istIso, serviceStartDateForBoarding, departureFromBetween, arrivalFromBetween, MONTHS };
