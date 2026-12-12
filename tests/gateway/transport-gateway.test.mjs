import { describe, expect, it, vi } from 'vitest';
import { createTransportHandler } from '../../worker/transport-gateway.mjs';
import {
  createRailRadarAdapter,
  normalizeBetween,
  normalizeLive,
  normalizeSchedule,
  normalizeStations,
  normalizeTrainSearch,
  ProviderError,
} from '../../worker/providers/railradar.mjs';

const key = 'rg_test_secret_never_expose';
const env = { RAILRADAR_API_KEY: key, TRANSPORT_ENABLED: 'true', TRANSPORT_CACHE_TTL_SEC: '600' };

const betweenFixture = {
  success: true,
  data: {
    from: { code: 'UJN', name: 'Ujjain Jn' },
    to: { code: 'INDB', name: 'Indore Jn' },
    count: 1,
    trains: [
      {
        train: { number: '19304', name: 'Bhopal - Indore Express', type: 'Mail/Express', runDays: ['mon', 'tue'] },
        from: { code: 'UJN', name: 'Ujjain Jn', departure: '03:05', day: 2, sequence: 25 },
        to: { code: 'INDB', name: 'Indore Jn', arrival: '04:45', day: 2, sequence: 37 },
        distance: 79.4,
        duration: 100,
      },
    ],
  },
  meta: { source: 'database' },
};

const scheduleFixture = {
  success: true,
  data: {
    train: { number: '12919', name: 'Malwa SF Express', source: { code: 'DADN', name: 'Dr. Ambedkar Nagar' }, destination: { code: 'SVDK', name: 'Shri Mata Vaishno Devi Katra' }, classes: ['SL'] },
    route: [
      { sequence: 1, station: { code: 'DADN', name: 'Dr. Ambedkar Nagar' }, departure: '23:30', departureDay: 1 },
      { sequence: 2, station: { code: 'UJN', name: 'Ujjain Jn' }, arrival: '00:15', arrivalDay: 2, departure: '00:25', departureDay: 2, platform: '3' },
      { sequence: 3, station: { code: 'INDB', name: 'Indore Jn' }, arrival: '02:10', arrivalDay: 2 },
    ],
  },
};

const liveFixture = {
  success: true,
  data: {
    trainNumber: '12919',
    trainName: 'Malwa SF Express',
    startDate: '2026-12-12',
    status: 'running',
    delayMinutes: 18,
    isLive: true,
    route: [
      { sequence: 1, stationCode: 'DADN', stationName: 'Dr. Ambedkar Nagar', scheduledDeparture: '2026-12-12T23:30:00+05:30' },
      { sequence: 2, stationCode: 'UJN', stationName: 'Ujjain Jn', scheduledDeparture: '2026-12-13T00:25:00+05:30', expectedDeparture: '2026-12-13T00:43:00+05:30', platform: '3' },
      { sequence: 3, stationCode: 'INDB', stationName: 'Indore Jn', scheduledArrival: '2026-12-13T02:10:00+05:30', expectedArrival: '2026-12-13T02:28:00+05:30' },
    ],
    exceptions: [],
  },
};

function fakeFetch(payload, status = 200) {
  return vi.fn(async () => ({ ok: status >= 200 && status < 300, status, headers: { get: () => null }, text: async () => JSON.stringify(payload) }));
}

function adapterReturning(overrides = {}) {
  return {
    id: 'railradar',
    configured: true,
    stations: vi.fn(async () => [{ code: 'ERS', name: 'Ernakulam Junction' }]),
    trains: vi.fn(async () => normalizeTrainSearch({ data: [{ number: '12952', name: 'New Delhi - Mumbai Central Tejas Rajdhani Express', source: 'NDLS', sourceName: 'New Delhi', dest: 'MMCT', destName: 'Mumbai Central', runDays: ['mon'] }] })),
    between: vi.fn(async () => normalizeBetween(betweenFixture, 'UJN', 'INDB', '2026-12-13')),
    schedule: vi.fn(async () => normalizeSchedule(scheduleFixture, '2026-12-12', { from: 'UJN', to: 'INDB' })),
    status: vi.fn(async () => normalizeLive(liveFixture, { from: 'UJN', to: 'INDB', number: '12919', serviceDate: '2026-12-12' })),
    ...overrides,
  };
}

async function call(handler, pathname, { method = 'GET', query = {}, body = '', origin = '', host = 'planshift.test' } = {}) {
  const url = new URL(`https://planshift.test${pathname}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const result = await handler.handle({ method, pathname, searchParams: url.searchParams, bodyText: body, ip: '1.2.3.4', origin, host });
  return { ...result, json: JSON.parse(result.body || '{}') };
}

describe('provider normalization', () => {
  it('normalizes documented train autocomplete data', () => {
    const rows = normalizeTrainSearch({ data: [{ number: '12952', name: 'Tejas Rajdhani', source: 'NDLS', sourceName: 'New Delhi', dest: 'MMCT', destName: 'Mumbai Central' }] });
    expect(rows[0]).toMatchObject({ number: '12952', source: { code: 'NDLS' }, destination: { code: 'MMCT' }, verifiedIdentity: true });
  });

  it('normalizes documented station search data', () => {
    expect(normalizeStations({ data: [{ code: 'NDLS', name: 'New Delhi', isActive: true }] })).toEqual([{ code: 'NDLS', name: 'New Delhi', active: true }]);
  });

  it('computes origin date separately from an overnight boarding date', () => {
    const data = normalizeBetween(betweenFixture, 'UJN', 'INDB', '2026-12-13');
    expect(data.trains[0].serviceStartDate).toBe('2026-12-12');
    expect(data.trains[0].boardingDate).toBe('2026-12-13');
    expect(Date.parse(data.trains[0].arrival) - Date.parse(data.trains[0].departure)).toBe(100 * 60000);
  });

  it('builds absolute schedule legs across midnight and validates a segment', () => {
    const data = normalizeSchedule(scheduleFixture, '2026-12-12', { from: 'UJN', to: 'INDB' });
    expect(data.stops[0].scheduledDeparture).toBe(Date.parse('2026-12-12T23:30:00+05:30'));
    expect(data.stops[2].scheduledArrival).toBe(Date.parse('2026-12-13T02:10:00+05:30'));
    expect(data.segment.valid).toBe(true);
    expect(data.segment.from.code).toBe('UJN');
  });

  it('normalizes live delay, expected times and a valid segment', () => {
    const data = normalizeLive(liveFixture, { from: 'UJN', to: 'INDB', number: '12919' });
    expect(data.status).toBe('delayed');
    expect(data.delayMin).toBe(18);
    expect(data.segment.valid).toBe(true);
    expect(data.segment.boarding.platform).toBe('3');
    expect(data.sourceUrl).toContain('12919');
  });

  it('turns cancellation exceptions into a cancelled status', () => {
    const data = normalizeLive({ ...liveFixture, data: { ...liveFixture.data, exceptions: [{ type: 'cancellation', message: 'Cancelled' }] } });
    expect(data.status).toBe('cancelled');
  });
});

describe('secure transport gateway', () => {
  it('reports provider configuration without exposing a key', async () => {
    const handler = createTransportHandler(env, { adapter: adapterReturning() });
    const res = await call(handler, '/api/transport/capabilities');
    expect(res.status).toBe(200);
    expect(res.json.data.transportEnabled).toBe(true);
    expect(res.json.data.providers[0].configured).toBe(true);
    expect(res.body).not.toContain(key);
  });

  it('stays usable with manual entry when no provider key exists', async () => {
    const handler = createTransportHandler({}, { adapter: adapterReturning({ configured: false }) });
    const caps = await call(handler, '/api/transport/capabilities');
    expect(caps.json.data.transportEnabled).toBe(false);
    expect(caps.json.data.manualEntryAlwaysAvailable).toBe(true);
    const search = await call(handler, '/api/transport/trains', { query: { from: 'ERS', to: 'KTYM', date: '2026-12-12' } });
    expect(search.status).toBe(503);
    expect(search.json.error.code).toBe('provider_not_configured');
  });

  it('validates stations, dates and methods before calling the provider', async () => {
    const adapter = adapterReturning();
    const handler = createTransportHandler(env, { adapter });
    expect((await call(handler, '/api/transport/trains', { query: { from: 'ERS', to: 'ERS', date: '2026-12-12' } })).status).toBe(400);
    expect((await call(handler, '/api/transport/trains', { query: { from: 'ERS', to: 'KTYM', date: '2026-02-30' } })).status).toBe(400);
    expect((await call(handler, '/api/transport/trains/12919/status', { method: 'POST' })).status).toBe(405);
    expect(adapter.between).not.toHaveBeenCalled();
  });

  it('rejects an unlisted browser origin', async () => {
    const handler = createTransportHandler(env, { adapter: adapterReturning() });
    const res = await call(handler, '/api/transport/capabilities', { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(res.json.error.code).toBe('origin_not_allowed');
  });

  it('caches station results and deduplicates concurrent requests', async () => {
    const adapter = adapterReturning();
    const handler = createTransportHandler(env, { adapter });
    const first = await call(handler, '/api/transport/stations', { query: { q: 'Erna' } });
    const second = await call(handler, '/api/transport/stations', { query: { q: 'Erna' } });
    expect(first.json.meta.cached).toBe(false);
    expect(second.json.meta.cached).toBe(true);
    expect(adapter.stations).toHaveBeenCalledTimes(1);
  });

  it('returns provider train identities and caches them', async () => {
    const adapter = adapterReturning();
    const handler = createTransportHandler(env, { adapter });
    const first = await call(handler, '/api/transport/trains/search', { query: { q: '12952' } });
    const second = await call(handler, '/api/transport/trains/search', { query: { q: '12952' } });
    expect(first.status).toBe(200);
    expect(first.json.data.trains[0].number).toBe('12952');
    expect(first.json.meta.dataKind).toBe('schedule');
    expect(second.json.meta.cached).toBe(true);
    expect(adapter.trains).toHaveBeenCalledTimes(1);
  });

  it('returns verified journey results with boarding feasibility', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-13T00:00:00+05:30') });
    try {
    const handler = createTransportHandler(env, { adapter: adapterReturning() });
    const res = await call(handler, '/api/transport/journeys/search', {
      method: 'POST',
      body: JSON.stringify({ from: 'UJN', to: 'INDB', date: '2026-12-13', boardingBufferMin: 30, mustArriveBy: Date.parse('2026-12-13T04:00:00+05:30') }),
    });
    expect(res.status).toBe(200);
    expect(res.json.data.trains[0].serviceNumber).toBe('19304');
    expect(res.json.data.trains[0].feasible).toBe(false);
    expect(res.json.data.trains[0].reasons[0]).toMatch(/deadline/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns live status without pretending cached data is live', async () => {
    const handler = createTransportHandler(env, { adapter: adapterReturning() });
    const first = await call(handler, '/api/transport/trains/12919/status', { query: { date: '2026-12-12', from: 'UJN', to: 'INDB' } });
    const second = await call(handler, '/api/transport/trains/12919/status', { query: { date: '2026-12-12', from: 'UJN', to: 'INDB' } });
    expect(first.json.data.status).toBe('delayed');
    expect(first.json.meta.dataKind).toBe('live');
    expect(second.json.meta.cached).toBe(true);
    expect(second.json.meta.dataKind).toBe('cached');
  });

  it('enforces the per-IP limiter', async () => {
    const limiter = { hit: vi.fn(async () => ({ allowed: false, retryAfterSec: 60 })) };
    const handler = createTransportHandler(env, { adapter: adapterReturning(), limiter });
    const res = await call(handler, '/api/transport/stations', { query: { q: 'Erna' } });
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('60');
  });
});

describe('RailRadar adapter failures', () => {
  it('sends the key only in the server Authorization header', async () => {
    const fetchImpl = fakeFetch(betweenFixture);
    const adapter = createRailRadarAdapter(env, { fetchImpl });
    await adapter.between('UJN', 'INDB', '2026-12-13');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).not.toContain(key);
    expect(init.headers.authorization).toBe(`Bearer ${key}`);
  });

  it('maps provider quota errors to a safe message', async () => {
    const fetchImpl = fakeFetch({ success: false, error: { code: 'RATE_LIMIT', message: 'quota' } }, 429);
    const adapter = createRailRadarAdapter(env, { fetchImpl });
    await expect(adapter.between('UJN', 'INDB', '2026-12-13')).rejects.toMatchObject({ code: 'provider_rate_limited', status: 429 });
  });

  it('rejects a train that is not running on the date without inventing times', async () => {
    const fetchImpl = fakeFetch({ success: false, error: { code: 'TRAIN_NOT_RUNNING', message: 'Train does not run on this date' } }, 422);
    const adapter = createRailRadarAdapter(env, { fetchImpl });
    await expect(adapter.status('12919', '2026-12-12')).rejects.toMatchObject({ code: 'not_running', status: 422 });
  });

  it('does not expose provider bodies through the gateway', async () => {
    const handler = createTransportHandler(env, {
      adapter: adapterReturning({
        stations: vi.fn(async () => {
          throw new ProviderError('provider_bad_shape', 'safe provider message', 502);
        }),
      }),
    });
    const res = await call(handler, '/api/transport/stations', { query: { q: 'Erna' } });
    expect(res.status).toBe(502);
    expect(res.body).not.toContain(key);
    expect(res.json.error.code).toBe('provider_bad_shape');
  });
});
