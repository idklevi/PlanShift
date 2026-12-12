import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearProviderCapabilityCache,
  getRailProviderState,
  searchRailJourneys,
} from '../../src/integrations/providerManager';
import { lokoLiveStatus } from '../../src/integrations/loko';

const CAPABILITIES = {
  success: true,
  data: {
    transportEnabled: false,
    manualEntryAlwaysAvailable: true,
    providers: [
      {
        id: 'loko',
        configured: true,
        execution: 'browser-direct',
        modes: ['train'],
        liveStatus: true,
        attribution: { name: 'Loko', url: 'https://loko.devh.in', note: 'browser only', officialLinks: [] },
        limits: { note: 'user initiated' },
      },
      {
        id: 'railradar',
        configured: false,
        execution: 'server',
        modes: ['train'],
        liveStatus: false,
        attribution: { name: 'RailRadar', url: 'https://railradar.in', note: 'not configured', officialLinks: [] },
        limits: { note: 'key required' },
      },
    ],
    modes: [{ id: 'train', available: true }],
    version: 'test',
  },
};

function installBrowser() {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, String(value)),
    removeItem: (key: string) => storage.delete(key),
    clear: () => storage.clear(),
  });
  vi.stubGlobal('window', {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  });
}

beforeEach(() => {
  installBrowser();
  clearProviderCapabilityCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('shared rail provider manager', () => {
  it('chooses Loko when RailRadar is not configured and performs a dated route search', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('/capabilities')) return new Response(JSON.stringify(CAPABILITIES), { status: 200 });
      if (url.includes('/search/route')) {
        return new Response(JSON.stringify({
          count: 1,
          trains: [{
            number: '12602',
            name: 'Chennai Mail',
            dep_time: '00:30',
            duration: '2h 00m',
            runs_today: true,
            from_stop: { stn_code: 'CLT', stn_name: 'Kozhikode Main', dep_time: 30, day_num: 2 },
            to_stop: { stn_code: 'ERS', stn_name: 'Ernakulam Junction', arr_time: 150, day_num: 2 },
          }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'unexpected' }), { status: 500 });
    }));

    const state = await getRailProviderState();
    expect(state.preferred).toBe('loko');
    expect(state.railradarConfigured).toBe(false);
    const first = await searchRailJourneys({ from: 'CLT', to: 'ERS', date: '2026-12-13' }, state);
    expect(first.provider).toBe('loko');
    expect(first.trains).toHaveLength(1);
    const train = first.trains[0];
    expect(train.boardingDate).toBe('2026-12-13');
    expect(train.serviceStartDate).toBe('2026-12-12');
    expect(train.departure).toBe('2026-12-12T19:00:00.000Z');
    expect(train.serviceOriginDateConfirmed).toBe(true);
    expect(first.meta.quality).toBe('dated-timetable');
    expect(first.meta.dataKind).toBe('schedule');
    expect(calls.filter((url) => url.includes('/search/route'))).toHaveLength(1);
  });

  it('preserves the original retrieval timestamp and cache age on a cache hit', async () => {
    let routeCalls = 0;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/capabilities')) return new Response(JSON.stringify(CAPABILITIES), { status: 200 });
      routeCalls += 1;
      return new Response(JSON.stringify({
        trains: [{
          number: '16649',
          name: 'Parasuram Express',
          dep_time: '05:40',
          duration: '2h 47m',
          runs_today: true,
          from_stop: { stn_code: 'KGQ', stn_name: 'Kasaragod', day_num: 1 },
          to_stop: { stn_code: 'CLT', stn_name: 'Kozhikode Main', day_num: 1 },
        }],
      }), { status: 200 });
    }));
    const state = await getRailProviderState();
    const first = await searchRailJourneys({ from: 'KGQ', to: 'CLT', date: '2026-12-13' }, state);
    const second = await searchRailJourneys({ from: 'KGQ', to: 'CLT', date: '2026-12-13' }, state);
    expect(routeCalls).toBe(1);
    expect(second.meta.cached).toBe(true);
    expect(second.meta.dataKind).toBe('cached');
    expect(second.meta.fetchedAt).toBe(first.meta.fetchedAt);
    expect(second.meta.cacheAgeMs).toBeGreaterThanOrEqual(0);
    expect(second.meta.expiresAt).toBe(first.meta.expiresAt);
  });

  it('rejects an external route response that does not match the runtime schema', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/capabilities')) return new Response(JSON.stringify(CAPABILITIES), { status: 200 });
      return new Response(JSON.stringify({ trains: [{ number: 12602, name: 'Bad shape' }] }), { status: 200 });
    }));
    const state = await getRailProviderState();
    await expect(searchRailJourneys({ from: 'CLT', to: 'ERS', date: '2026-12-14' }, state))
      .rejects.toThrow(/could not verify/i);
  });
});

describe('Loko live-status segment adaptation', () => {
  const schedule = [
    {
      station_code: 'MAQ',
      sch_departure_tm: 1797063900,
      actual_departure_tm: 1797065789,
      delay_in_departure: 31,
      departed: true,
      platform: '2',
      updated_at: '2026-12-12T14:42:15.787036+05:30',
    },
    {
      station_code: 'KGQ',
      sch_departure_tm: 1797067200,
      delay_in_departure: 28,
      departed: false,
      platform: '1',
      updated_at: '2026-12-12T14:40:00.000000+05:30',
    },
    {
      station_code: 'CLT',
      sch_arrival_tm: 1797071400,
      departed: false,
    },
  ];

  it('reports a boarding departure only when the provider has an actual departure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      train_name: 'Chennai Mail',
      start_date: '12-12-2026',
      lastUpdateIsoDate: '2026-12-12T14:42:15.787036+05:30',
      curStn: 'MAQ',
      days_schedule: schedule,
      eta: false,
    }), { status: 200 })));
    const result = await lokoLiveStatus('12602', '2026-12-12', { from: 'MAQ', to: 'CLT' });
    expect(result.status.serviceStartDate).toBe('2026-12-12');
    expect(result.status.segment && 'valid' in result.status.segment && result.status.segment.valid).toBe(true);
    if (result.status.segment && 'valid' in result.status.segment && result.status.segment.valid) {
      expect(result.status.segment.boardingStatus).toBe('departed');
      expect((result.status.segment.boarding as { actualDeparture: number | null }).actualDeparture).toBe(1797065789000);
    }
    expect(result.status.status).toBe('departed');
    expect(result.status.lastReportedStation?.code).toBe('MAQ');
    expect(result.status.nextReportedStation?.code).toBe('KGQ');
    expect(result.status.sourceUpdatedAt).toBe(Date.parse('2026-12-12T14:42:15.787036+05:30'));
    expect(result.meta.quality).toBe('live-status');
  });

  it('does not treat train-wide location as proof of boarding at a later station', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      train_name: 'Chennai Mail',
      start_date: '12-12-2026',
      lastUpdateIsoDate: '2026-12-12T14:42:15.787036+05:30',
      curStn: 'MAQ',
      days_schedule: schedule,
      eta: false,
    }), { status: 200 })));
    const result = await lokoLiveStatus('12603', '2026-12-12', { from: 'KGQ', to: 'CLT' });
    if (result.status.segment && 'valid' in result.status.segment && result.status.segment.valid) {
      expect(result.status.segment.boardingStatus).toBe('unknown');
    }
    expect(result.status.exceptions.some((entry) => entry.type === 'boarding-unknown')).toBe(true);
    expect(result.status.status).not.toBe('departed');
  });
});
