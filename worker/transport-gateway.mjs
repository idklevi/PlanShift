// Secure transport gateway. Same code runs in the Worker and the local demo
// server. The provider key never leaves this process, and responses are
// normalized so the browser never becomes a general-purpose paid API proxy.

import { memoryLimiter } from './gateway.mjs';
import { createRailRadarAdapter, ProviderError, providerAttribution, istToday } from './providers/railradar.mjs';

export const TRANSPORT_VERSION = '1.1.0';
const MAX_BODY = 8 * 1024;
const NUMBER_RE = /^[0-9A-Za-z _/-]{1,20}$/;
const CODE_RE = /^[A-Za-z0-9]{1,10}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function json(status, body, extra = {}) {
  return {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      ...extra,
    },
    body: JSON.stringify(body),
  };
}

function fail(status, code, message, extra = {}) {
  return json(status, { success: false, error: { code, message } }, extra);
}

function dateValid(value) {
  if (!DATE_RE.test(value ?? '')) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function allowedOrigin(origin, host, env) {
  if (!origin) return true; // native app / same-origin fetch without Origin
  const list = String(env.TRANSPORT_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.includes(origin)) return true;
  try {
    const u = new URL(origin);
    return Boolean(host) && u.host === host;
  } catch {
    return false;
  }
}

export function capabilities(env, adapter) {
  const configured = Boolean(adapter.configured);
  return {
    success: true,
    data: {
      transportEnabled: configured && env.TRANSPORT_ENABLED !== 'false',
      manualEntryAlwaysAvailable: true,
      providers: [
        {
          id: 'loko',
          configured: true,
          execution: 'browser-direct',
          modes: ['train'],
          liveStatus: true,
          attribution: {
            name: 'Loko',
            url: 'https://loko.devh.in',
            note: 'Keyless, direct browser requests only after a person acts. 4 requests/second. Not proxied or polled by PlanShift.',
            officialLinks: [{ label: 'Loko API documentation', url: 'https://loko.devh.in/docs' }],
          },
          limits: { note: 'User-initiated requests only. PlanShift does not proxy, scrape, mirror or poll this provider.' },
        },
        {
          id: 'railradar',
          configured,
          execution: 'server',
          modes: ['train'],
          liveStatus: configured,
          attribution: providerAttribution,
          limits: {
            note: 'Server-side quota applies. Cached results are labelled and do not claim to be live.',
          },
        },
      ],
      modes: [
        { id: 'train', available: true, reason: configured ? 'RailRadar server provider configured; Loko browser fallback also available.' : 'Loko browser-direct provider available; no server key needed.' },
        { id: 'metro', available: true, liveStatus: false, scheduleKind: 'official-static', reason: 'Official KMRL timetable snapshot. No live metro feed is configured.' },
        { id: 'water-metro', available: true, liveStatus: false, scheduleKind: 'official-static', reason: 'Official Kochi Water Metro schedule snapshot. No live feed is configured.' },
        { id: 'bus', available: false, reason: 'No current licensed KSRTC/private-bus feed is configured. Manual entry only.' },
        { id: 'walk', available: true, manualOnly: true },
        { id: 'road', available: true, manualOnly: true },
        { id: 'multimodal', available: true, manualOnly: true },
      ],
      version: TRANSPORT_VERSION,
    },
  };
}

export function createTransportHandler(env, deps = {}) {
  const adapter = deps.adapter ?? createRailRadarAdapter(env, deps);
  const limiter =
    deps.limiter ??
    memoryLimiter({
      perIpPerHour: Math.max(1, Number(env.TRANSPORT_PER_IP_PER_HOUR) || 30),
      dailyCap: Math.max(1, Number(env.TRANSPORT_DAILY_CAP) || 150),
    });
  const cache = new Map();
  const inFlight = new Map();
  const cacheTtlMs = Math.max(15_000, Math.min(6 * 3600_000, Number(env.TRANSPORT_CACHE_TTL_SEC) * 1000 || 10 * 60_000));
  const liveTtlMs = Math.min(cacheTtlMs, 90_000);

  function cached(key) {
    const hit = cache.get(key);
    if (!hit) return null;
    if (Date.now() >= hit.expiresAt) {
      cache.delete(key);
      return null;
    }
    return hit;
  }

  async function withCache(key, ttl, fn) {
    const hit = cached(key);
    if (hit) return { value: hit.value, cached: true, fetchedAt: hit.fetchedAt };
    if (inFlight.has(key)) return inFlight.get(key);
    const promise = (async () => {
      const value = await fn();
      const fetchedAt = Date.now();
      cache.set(key, { value, fetchedAt, expiresAt: fetchedAt + ttl });
      if (cache.size > 250) {
        const oldest = [...cache.entries()].sort((a, b) => a[1].fetchedAt - b[1].fetchedAt)[0];
        if (oldest) cache.delete(oldest[0]);
      }
      return { value, cached: false, fetchedAt };
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  }

  async function handle({ method, pathname, searchParams, bodyText = '', ip = 'unknown', origin = '', host = '' }) {
    if (!allowedOrigin(origin, host, env)) return fail(403, 'origin_not_allowed', 'This origin is not allowed to use the transport gateway.');
    if (pathname === '/api/transport/capabilities') {
      if (method !== 'GET' && method !== 'HEAD') return fail(405, 'method_not_allowed', 'Use GET.', { allow: 'GET, HEAD' });
      return json(200, capabilities(env, adapter));
    }
    if (method === 'OPTIONS') return { status: 204, headers: { allow: 'GET, POST, OPTIONS' }, body: '' };
    if (method !== 'GET' && method !== 'POST') return fail(405, 'method_not_allowed', 'Use GET or POST.');
    const knownRoute =
      pathname === '/api/transport/stations' ||
      pathname === '/api/transport/trains' ||
      pathname === '/api/transport/trains/search' ||
      pathname === '/api/transport/journeys/search' ||
      /^\/api\/transport\/trains\/[^/]+\/(schedule|status)$/.test(pathname);
    if (!knownRoute) return fail(404, 'not_found', 'Unknown transport route.');
    const isReadRoute =
      pathname === '/api/transport/stations' ||
      pathname === '/api/transport/trains' ||
      pathname === '/api/transport/trains/search' ||
      /^\/api\/transport\/trains\/[^/]+\/(schedule|status)$/.test(pathname);
    if (isReadRoute && method !== 'GET') return fail(405, 'method_not_allowed', 'Use GET for this lookup.', { allow: 'GET' });
    if (pathname === '/api/transport/journeys/search' && method !== 'POST') return fail(405, 'method_not_allowed', 'Use POST for journey search.', { allow: 'POST' });
    const limited = await limiter.hit(ip);
    if (!limited.allowed) return fail(429, 'rate_limited', 'Too many transport requests. Try again later.', limited.retryAfterSec ? { 'retry-after': String(limited.retryAfterSec) } : {});
    if (bodyText.length > MAX_BODY) return fail(413, 'too_large', 'The request is too large.');
    if (env.TRANSPORT_ENABLED === 'false') return fail(503, 'transport_disabled', 'Live transport lookup is turned off on this deployment.');
    if (!adapter.configured) return fail(503, 'provider_not_configured', 'Live train data is not configured. You can still enter journey details manually.');

    try {
      if (pathname === '/api/transport/stations') {
        const q = (searchParams.get('q') ?? '').trim();
        if (q.length < 2 || q.length > 100) return fail(400, 'validation_error', 'Enter at least two characters.');
        const result = await withCache(`stations:${q.toLowerCase()}`, 6 * 3600_000, () => adapter.stations(q));
        return json(200, {
          success: true,
          data: { stations: result.value, attribution: providerAttribution },
          meta: { provider: 'railradar', fetchedAt: result.fetchedAt, cached: result.cached, dataKind: 'schedule' },
        });
      }

      if (pathname === '/api/transport/trains/search') {
        const q = (searchParams.get('q') ?? '').trim();
        if (q.length < 2 || q.length > 100) return fail(400, 'validation_error', 'Enter at least two characters.');
        const result = await withCache(`train-search:${q.toLowerCase()}`, 6 * 3600_000, () => adapter.trains(q));
        return json(200, {
          success: true,
          data: { trains: result.value, attribution: providerAttribution },
          meta: { provider: 'railradar', fetchedAt: result.fetchedAt, cached: result.cached, dataKind: 'schedule' },
        });
      }

      const journeyMatch = pathname === '/api/transport/journeys/search';
      const trainsMatch = pathname === '/api/transport/trains';
      const scheduleMatch = pathname.match(/^\/api\/transport\/trains\/([^/]+)\/schedule$/);
      const statusMatch = pathname.match(/^\/api\/transport\/trains\/([^/]+)\/status$/);

      if (journeyMatch) {
        if (method !== 'POST') return fail(405, 'method_not_allowed', 'Use POST for journey search.');
        let body;
        try {
          body = JSON.parse(bodyText || '{}');
        } catch {
          return fail(400, 'bad_json', 'Send valid JSON.');
        }
        const from = String(body.from ?? '').toUpperCase();
        const to = String(body.to ?? '').toUpperCase();
        const date = String(body.date ?? istToday());
        if (!CODE_RE.test(from) || !CODE_RE.test(to) || from === to) return fail(400, 'validation_error', 'Enter two different station codes.');
        if (!dateValid(date)) return fail(400, 'validation_error', 'Use a real YYYY-MM-DD date.');
        const result = await withCache(`between:${from}:${to}:${date}`, cacheTtlMs, () => adapter.between(from, to, date));
        const mustArriveBy = Number.isFinite(Number(body.mustArriveBy)) ? Number(body.mustArriveBy) : null;
        const bufferMin = Math.max(0, Math.min(180, Number(body.boardingBufferMin) || 30));
        const now = Date.now();
        const trains = result.value.trains
          .map((t) => {
            const dep = t.departure ? Date.parse(t.departure) : null;
            const arr = t.arrival ? Date.parse(t.arrival) : null;
            const reasons = [];
            let feasible = t.verified;
            if (dep === null) { feasible = false; reasons.push('Departure time is unknown.'); }
            else if (dep < now + bufferMin * 60000) { feasible = false; reasons.push('Not enough time to board.'); }
            if (mustArriveBy !== null) {
              if (arr === null) { feasible = false; reasons.push('Arrival time is unknown.'); }
              else if (arr > mustArriveBy) { feasible = false; reasons.push('Arrives after your deadline.'); }
            }
            if (reasons.length === 0) reasons.push('Real service returned by the provider for this date.');
            return { ...t, feasible, reasons };
          })
          .sort((a, b) => Number(b.feasible) - Number(a.feasible) || (Date.parse(a.departure ?? '') || Infinity) - (Date.parse(b.departure ?? '') || Infinity));
        return json(200, {
          success: true,
          data: { ...result.value, trains, mustArriveBy, boardingBufferMin: bufferMin },
          meta: { provider: 'railradar', fetchedAt: result.fetchedAt, cached: result.cached, dataKind: result.cached ? 'cached' : 'live' },
        });
      }

      if (trainsMatch) {
        const from = (searchParams.get('from') ?? '').toUpperCase();
        const to = (searchParams.get('to') ?? '').toUpperCase();
        const date = searchParams.get('date') ?? istToday();
        if (!CODE_RE.test(from) || !CODE_RE.test(to) || from === to) return fail(400, 'validation_error', 'Enter two different station codes.');
        if (!dateValid(date)) return fail(400, 'validation_error', 'Use a real YYYY-MM-DD date.');
        const result = await withCache(`between:${from}:${to}:${date}`, cacheTtlMs, () => adapter.between(from, to, date));
        return json(200, {
          success: true,
          data: result.value,
          meta: { provider: 'railradar', fetchedAt: result.fetchedAt, cached: result.cached, dataKind: result.cached ? 'cached' : 'live' },
        });
      }

      if (scheduleMatch) {
        const number = decodeURIComponent(scheduleMatch[1]);
        if (!NUMBER_RE.test(number)) return fail(400, 'validation_error', 'That train number is not valid.');
        const serviceDate = searchParams.get('serviceDate') ?? istToday();
        if (!dateValid(serviceDate)) return fail(400, 'validation_error', 'Use a real service date.');
        const from = (searchParams.get('from') ?? '').toUpperCase() || undefined;
        const to = (searchParams.get('to') ?? '').toUpperCase() || undefined;
        if ((from && !CODE_RE.test(from)) || (to && !CODE_RE.test(to))) return fail(400, 'validation_error', 'Station codes are not valid.');
        const result = await withCache(`schedule:${number}:${serviceDate}:${from ?? ''}:${to ?? ''}`, 6 * 3600_000, () => adapter.schedule(number, serviceDate, { from, to }));
        return json(200, {
          success: true,
          data: result.value,
          meta: { provider: 'railradar', fetchedAt: result.fetchedAt, cached: result.cached, dataKind: 'schedule' },
        });
      }

      if (statusMatch) {
        const number = decodeURIComponent(statusMatch[1]);
        if (!NUMBER_RE.test(number)) return fail(400, 'validation_error', 'That train number is not valid.');
        const date = searchParams.get('date') ?? istToday();
        if (!dateValid(date)) return fail(400, 'validation_error', 'Use a real journey start date.');
        const from = (searchParams.get('from') ?? '').toUpperCase() || undefined;
        const to = (searchParams.get('to') ?? '').toUpperCase() || undefined;
        if ((from && !CODE_RE.test(from)) || (to && !CODE_RE.test(to))) return fail(400, 'validation_error', 'Station codes are not valid.');
        const result = await withCache(`status:${number}:${date}:${from ?? ''}:${to ?? ''}`, liveTtlMs, () => adapter.status(number, date, { from, to }));
        return json(200, {
          success: true,
          data: result.value,
          meta: { provider: 'railradar', fetchedAt: result.fetchedAt, cached: result.cached, dataKind: result.cached ? 'cached' : 'live' },
        });
      }

      return fail(404, 'not_found', 'Unknown transport route.');
    } catch (err) {
      if (err instanceof ProviderError) {
        return fail(err.status, err.code, err.message, err.retryAfterSec ? { 'retry-after': String(err.retryAfterSec) } : {});
      }
      // Do not include provider payloads, keys or user details in errors/logs.
      return fail(502, 'provider_error', 'Transport lookup failed safely. Enter details manually or try again later.');
    }
  }

  return { handle, adapter, _cache: cache };
}
