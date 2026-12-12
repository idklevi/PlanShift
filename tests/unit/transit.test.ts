import { describe, expect, it } from 'vitest';
import {
  assessMultimodal,
  searchKochiMetro,
  searchTransitStations,
  searchWaterMetro,
  transitSnapshotInfo,
} from '../../src/domain/transit';
import metroData from '../../data/transit/kochi-metro.json';

const MONDAY = '2026-12-14';
const SUNDAY = '2026-12-13';

describe('official Kochi transit timetable', () => {
  it('resolves station aliases without conflating metro and water stops', () => {
    expect(searchTransitStations('metro', 'Alwaye')[0]?.id).toBe('ALVA');
    expect(searchTransitStations('metro', 'JLN')[0]?.id).toBe('JLSD');
    expect(searchTransitStations('metro', 'Ernakulam South')[0]?.id).toBe('ERSH');
    expect(searchTransitStations('water-metro', 'High Court')[0]?.id).toBe('HighCourt');
    expect(searchTransitStations('water-metro', 'Vyttila')[0]?.id).toBe('Vytilla');
  });

  it('finds Aluva to Edappally in the forward direction with a frequency window', () => {
    const result = searchKochiMetro({ from: 'ALVA', to: 'EDAP', date: MONDAY, earliest: '07:00' });
    expect(result.direction).toBe('forward');
    expect(result.departures.length).toBeGreaterThan(0);
    expect(result.departures[0].departure).toBeGreaterThanOrEqual(7 * 60);
    expect(result.departures[0].arrival).toBeGreaterThan(result.departures[0].departure);
    expect(result.departures[0].scheduleQuality).toBe('official-frequency-derived');
    expect(result.departures[0].departureWindowEnd).toBeGreaterThan(result.departures[0].departure);
  });

  it('supports JLN Stadium to Ernakulam South, Kaloor to MG Road, and Vyttila to Tripunithura', () => {
    for (const [from, to] of [['JLSD', 'ERSH'], ['KALR', 'MGRD'], ['VYTA', 'TPHT']]) {
      const result = searchKochiMetro({ from, to, date: MONDAY, earliest: '08:00' });
      expect(result.direction, `${from}-${to}`).toBe('forward');
      expect(result.departures.length, `${from}-${to}`).toBeGreaterThan(0);
      expect(result.departures[0].arrival).toBeGreaterThan(result.departures[0].departure);
    }
  });

  it('supports the reverse direction and never silently swaps stations', () => {
    const reverse = searchKochiMetro({ from: 'TPHT', to: 'ALVA', date: MONDAY, earliest: '09:00' });
    expect(reverse.direction).toBe('reverse');
    expect(reverse.departures[0].from.id).toBe('TPHT');
    expect(reverse.departures[0].to.id).toBe('ALVA');
    const same = searchKochiMetro({ from: 'ALVA', to: 'ALVA', date: MONDAY });
    expect(same.departures).toEqual([]);
  });

  it('uses Sunday first/last times instead of weekday times', () => {
    const sunday = searchKochiMetro({ from: 'ALVA', to: 'TPHT', date: SUNDAY, earliest: '00:00' });
    expect(sunday.departures[0].departure).toBeGreaterThanOrEqual(7 * 60 + 30);
    expect(sunday.departures[0].serviceClass).toContain('Sunday');
    const monday = searchKochiMetro({ from: 'ALVA', to: 'TPHT', date: MONDAY, earliest: '00:00' });
    expect(monday.departures[0].departure).toBeGreaterThanOrEqual(6 * 60);
  });

  it('returns exact published Water Metro times only for actual route directions', () => {
    const forward = searchWaterMetro({ from: 'HighCourt', to: 'Vypin', earliest: '09:00' });
    expect(forward[0].scheduleQuality).toBe('official-exact');
    expect(forward[0].departure).toBeGreaterThanOrEqual(9 * 60);
    expect(forward[0].arrival).toBeGreaterThan(forward[0].departure);
    expect(searchWaterMetro({ from: 'Vypin', to: 'HighCourt' })).toEqual([]);
    expect(searchWaterMetro({ from: 'Kakkanad', to: 'Vypin' })).toEqual([]);
  });

  it('exposes versioned attribution and stale-GTFS disclosure', () => {
    const info = transitSnapshotInfo();
    expect(info.metro).toContain('2026-12-12');
    expect(info.attribution).toContain('Kochi Metro Rail Limited');
  });

  it('computes positive directional runtimes for all 600 ordered station pairs', () => {
    const stations = metroData.stations;
    expect(stations).toHaveLength(25);
    let checked = 0;
    for (const from of stations) {
      for (const to of stations) {
        if (from.id === to.id) continue;
        const result = searchKochiMetro({ from: from.id, to: to.id, date: MONDAY, earliest: '09:00', limit: 1 });
        expect(result.direction, `${from.id}->${to.id}`).toBe(stations.findIndex((s) => s.id === from.id) < stations.findIndex((s) => s.id === to.id) ? 'forward' : 'reverse');
        expect(result.runtimeMin, `${from.id}->${to.id}`).toBeGreaterThan(0);
        expect(result.departures[0]?.arrival, `${from.id}->${to.id}`).toBe(result.departures[0]?.departure + result.runtimeMin);
        checked += 1;
      }
    }
    expect(checked).toBe(600);
  });
});

describe('multimodal transfer feasibility', () => {
  it('accepts a connection only when walking, transfer and boarding buffers fit', () => {
    const ok = assessMultimodal([
      { mode: 'metro', from: 'ALVA', to: 'ERSH', departure: 480, arrival: 534, boardingBufferMin: 3 },
      { mode: 'train', from: 'ERS', to: 'TVC', departure: 570, arrival: 750, transferMin: 10, walkingMin: 8, boardingBufferMin: 15 },
    ]);
    expect(ok.feasible).toBe('feasible');
    expect(ok.waitMin).toBe(36);
  });

  it('rejects a connection that is too tight', () => {
    const tight = assessMultimodal([
      { mode: 'metro', from: 'ALVA', to: 'ERSH', departure: 480, arrival: 534, boardingBufferMin: 3 },
      { mode: 'train', from: 'ERS', to: 'TVC', departure: 545, arrival: 750, transferMin: 10, walkingMin: 8, boardingBufferMin: 15 },
    ]);
    expect(tight.feasible).toBe('infeasible');
  });

  it('preserves unknown transfer time as uncertainty rather than zero', () => {
    const unknown = assessMultimodal([
      { mode: 'water-metro', from: 'HighCourt', to: 'Vypin', departure: 540, arrival: 556 },
      { mode: 'bus', from: 'Vypin', to: 'Kakkanad', departure: 600, arrival: 660, transferMin: null },
    ]);
    expect(unknown.feasible).toBe('unknown');
    expect(unknown.unknownFields.length).toBeGreaterThan(0);
  });

  it('treats omitted optional walking or transfer durations as unknown, not zero', () => {
    const omitted = assessMultimodal([
      { mode: 'metro', from: 'ALVA', to: 'ERSH', departure: 480, arrival: 534 },
      { mode: 'walk', from: 'ERSH', to: 'Hotel', departure: 560, arrival: 570 },
    ]);
    expect(omitted.feasible).toBe('unknown');
    expect(omitted.unknownFields.join(' ')).toContain('walking');
  });
});
