import metroData from '../../data/transit/kochi-metro.json';
import waterData from '../../data/transit/water-metro.json';

export type TransitMode = 'metro' | 'water-metro';
export type ScheduleQuality = 'official-exact' | 'official-frequency-derived';

export interface TransitStation {
  id: string;
  name: string;
  aliases: string[];
  mode: TransitMode;
}

export interface TransitDeparture {
  id: string;
  mode: TransitMode;
  operator: string;
  route: string;
  from: TransitStation;
  to: TransitStation;
  departure: number;
  arrival: number;
  departureWindowEnd: number | null;
  scheduleQuality: ScheduleQuality;
  serviceClass: string;
  ticket: string;
  source: string;
  attribution: string;
  notes: string[];
}

export interface MultimodalLeg {
  mode: TransitMode | 'train' | 'walk' | 'bus';
  from: string;
  to: string;
  departure: number | null;
  arrival: number | null;
  /** Latest departure in a published frequency window, when applicable. */
  departureLatest?: number | null;
  walkingMin?: number | null;
  transferMin?: number | null;
  boardingBufferMin?: number | null;
}

export interface MultimodalAssessment {
  feasible: 'feasible' | 'infeasible' | 'unknown';
  totalMin: number | null;
  waitMin: number | null;
  reasons: string[];
  unknownFields: string[];
}

interface MetroStationRow { id: string; name: string; offsetMin: number; lat: number; lon: number }
interface MetroPattern { first: string; last: string; headwayMin?: number; peakHeadwayMin?: number; offPeakHeadwayMin?: number }
interface MetroData {
  version: string;
  retrievedAt: string;
  source: { name: string; url: string; note: string };
  license: { name: string; url: string; note: string };
  gtfs: { url: string; feedVersion: string; serviceStart: string; serviceEnd: string; retrievedAt: string; stale: boolean };
  stations: MetroStationRow[];
  patterns: Record<'monday_saturday' | 'sunday' | 'public_holiday', MetroPattern>;
  directionMinutes: number;
}
interface WaterTime { departure: string; arrival: string }
interface WaterRoute { from: string; to: string; times: WaterTime[] }
interface WaterData {
  version: string;
  retrievedAt: string;
  source: { name: string; url: string; note: string };
  license: { name: string; url: string; note: string };
  routes: WaterRoute[];
}

const metro = metroData as MetroData;
const water = waterData as WaterData;

const METRO_ALIASES: Record<string, string[]> = {
  ALVA: ['Aluva', 'Alwaye', 'AWY', 'ആലുവ'],
  PNCU: ['Pulinchodu'],
  CPPY: ['Companypady', 'Companypadi'],
  ATTK: ['Ambattukavu'],
  MUTT: ['Muttom'],
  KLMT: ['Kalamassery'],
  CCUV: ['Cochin University', 'CUSAT'],
  PDPM: ['Pathadipalam'],
  EDAP: ['Edapally', 'Edappally'],
  CGPP: ['Changampuzha Park'],
  PARV: ['Palarivattom'],
  JLSD: ['JLN Stadium', 'Jawaharlal Nehru Stadium', 'Kaloor Stadium'],
  KALR: ['Kaloor'],
  TNHL: ['Town Hall'],
  MGRD: ['MG Road', 'M G Road'],
  MACE: ['Maharajas College', 'Maharaja College'],
  ERSH: ['Ernakulam South', 'Ernakulam Junction', 'ERS'],
  KVTR: ['Kadavanthra'],
  EMKM: ['Elamkulam'],
  VYTA: ['Vyttila', 'Vytilla', 'Vyttila Mobility Hub'],
  THYK: ['Thykoodam'],
  PETT: ['Pettah'],
  VAKK: ['Vadakkekotta'],
  SNJN: ['SN Junction'],
  TPHT: ['Tripunithura', 'Thripunithura', 'Tripunithura Terminal'],
};

const WATER_ALIASES: Record<string, string[]> = {
  HighCourt: ['High Court', 'Highcourt', 'Ernakulam High Court'],
  Vypin: ['Vypin Island'],
  Kakkanad: ['Kakkanad', 'Infopark'],
  Vytilla: ['Vyttila', 'Vytilla'],
  'South Chittoor': ['South Chittoor', 'Chittoor'],
  FortKochi: ['Fort Kochi', 'FortKochi'],
  Mattancherry: ['Mattancherry'],
  'Willingdon Island': ['Willingdon Island', 'Willingdon'],
  Cheranalloor: ['Cheranalloor'],
  Eloor: ['Eloor'],
  Bolgatty: ['Bolgatty'],
  'Mulavukadu North': ['Mulavukadu North', 'Mulavukad'],
};

function normalize(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('en-IN').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function clockToMin(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

function minToClock(value: number): string {
  const normalized = ((value % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

export function transitStations(mode: TransitMode): TransitStation[] {
  if (mode === 'metro') {
    return metro.stations.map((s) => ({ id: s.id, name: s.name, aliases: METRO_ALIASES[s.id] ?? [s.name], mode }));
  }
  const names = new Set<string>();
  for (const route of water.routes) { names.add(route.from); names.add(route.to); }
  return [...names].sort().map((name) => ({ id: name, name, aliases: WATER_ALIASES[name] ?? [name], mode }));
}

export function searchTransitStations(mode: TransitMode, query: string, limit = 8): TransitStation[] {
  const q = normalize(query);
  if (!q) return [];
  return transitStations(mode)
    .map((station) => {
      const values = [station.name, ...station.aliases].map(normalize);
      let score = 0;
      for (const value of values) {
        if (value === q) score = Math.max(score, 1);
        else if (value.startsWith(q)) score = Math.max(score, 0.92);
        else if (value.includes(q)) score = Math.max(score, 0.8);
      }
      return { station, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.station.name.localeCompare(b.station.name))
    .slice(0, limit)
    .map((x) => x.station);
}

function metroPattern(date: string, publicHoliday: boolean): MetroPattern {
  if (publicHoliday) return metro.patterns.public_holiday;
  const day = new Date(`${date}T12:00:00+05:30`).getUTCDay();
  return day === 0 ? metro.patterns.sunday : metro.patterns.monday_saturday;
}

function isPeak(min: number): boolean {
  return (min >= 7 * 60 && min < 10 * 60) || (min >= 16 * 60 && min < 20 * 60);
}

/** Frequency-derived metro departures. Exact per-trip 2026 times are not published. */
export function searchKochiMetro(input: {
  from: string;
  to: string;
  date: string;
  earliest?: string;
  publicHoliday?: boolean;
  limit?: number;
}): { departures: TransitDeparture[]; direction: 'forward' | 'reverse'; runtimeMin: number; source: string; quality: ScheduleQuality } {
  const forward = metro.stations.findIndex((s) => s.id === input.from);
  const backward = metro.stations.findIndex((s) => s.id === input.to);
  const direction = forward >= 0 && backward >= 0 && forward < backward ? 'forward' : 'reverse';
  const ordered = direction === 'forward' ? metro.stations : [...metro.stations].reverse();
  const fromIndex = ordered.findIndex((s) => s.id === input.from);
  const toIndex = ordered.findIndex((s) => s.id === input.to);
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= toIndex) {
    return { departures: [], direction, runtimeMin: 0, source: metro.source.url, quality: 'official-frequency-derived' };
  }
  const pattern = metroPattern(input.date, input.publicHoliday ?? false);
  const earliestMin = Math.max(clockToMin(pattern.first), clockToMin(input.earliest ?? '00:00'));
  const lastMin = clockToMin(pattern.last);
  const fromOffset = ordered[fromIndex].offsetMin;
  const toOffset = ordered[toIndex].offsetMin;
  // The GTFS snapshot publishes one cumulative offset per station. Reverse
  // services use the same station-order run times, so the directional runtime
  // is the absolute offset difference. Never clamp a negative value to 1 min.
  const runtimeMin = Math.abs(toOffset - fromOffset);
  const departures: TransitDeparture[] = [];
  for (let t = clockToMin(pattern.first) + fromOffset; t <= lastMin - runtimeMin; t += 1) {
    const headway = pattern.headwayMin ?? (isPeak(t) ? pattern.peakHeadwayMin ?? 8 : pattern.offPeakHeadwayMin ?? 9);
    // Only start a train when its scheduled frequency slot has been reached.
    if ((t - (clockToMin(pattern.first) + fromOffset)) % Math.max(1, Math.round(headway)) !== 0) continue;
    if (t < earliestMin) continue;
    departures.push({
      id: `kmrl:${direction}:${input.from}:${input.to}:${t}`,
      mode: 'metro',
      operator: 'Kochi Metro Rail Limited',
      route: 'Aluva ↔ Tripunithura',
      from: transitStations('metro').find((s) => s.id === input.from)!,
      to: transitStations('metro').find((s) => s.id === input.to)!,
      departure: t,
      arrival: t + runtimeMin,
      departureWindowEnd: t + Math.max(1, Math.round(headway)),
      scheduleQuality: 'official-frequency-derived',
      serviceClass: input.publicHoliday ? 'Public-holiday timetable' : new Date(`${input.date}T12:00:00+05:30`).getUTCDay() === 0 ? 'Sunday timetable' : 'Monday–Saturday timetable',
      ticket: 'Kochi1 card, UPI/token or QR at the station. A timetable result is not a confirmed ticket.',
      source: metro.source.url,
      attribution: 'Contains data provided by Kochi Metro Rail Limited.',
      notes: [
        'First/last and headway are from the official 17 February 2026 timetable.',
        'Station order and run time are derived from KMRL GTFS 1.0 (2024), whose published service period ended 31 December 2025. Confirm unusual or late services with KMRL.',
        'This is not live tracking. Exact departure within the headway window is not guaranteed.',
      ],
    });
    if (departures.length >= (input.limit ?? 6)) break;
  }
  return { departures, direction, runtimeMin, source: metro.source.url, quality: 'official-frequency-derived' };
}

export function searchWaterMetro(input: { from: string; to: string; earliest?: string; limit?: number }): TransitDeparture[] {
  const route = water.routes.find((r) => r.from === input.from && r.to === input.to);
  if (!route) return [];
  const earliest = clockToMin(input.earliest ?? '00:00');
  const fromStation = transitStations('water-metro').find((s) => s.id === input.from);
  const toStation = transitStations('water-metro').find((s) => s.id === input.to);
  if (!fromStation || !toStation) return [];
  return route.times
    .map((time) => ({ ...time, dep: clockToMin(time.departure), arr: clockToMin(time.arrival) }))
    .filter((time) => time.dep >= earliest)
    .sort((a, b) => a.dep - b.dep)
    .slice(0, input.limit ?? 6)
    .map((time) => ({
      id: `kwml:${input.from}:${input.to}:${time.departure}`,
      mode: 'water-metro',
      operator: 'Kochi Water Metro Limited',
      route: `${input.from} ↔ ${input.to}`,
      from: fromStation,
      to: toStation,
      departure: time.dep,
      arrival: time.arr >= time.dep ? time.arr : time.arr + 1440,
      departureWindowEnd: null,
      scheduleQuality: 'official-exact',
      serviceClass: 'Published boat schedule',
      ticket: 'Buy at the terminal or use the Kochi1 app/card. A timetable result is not a confirmed seat.',
      source: water.source.url,
      attribution: 'Kochi Water Metro published schedule.',
      notes: ['Official published departure and arrival times; weather, water level and operational delays can change them.'],
    }));
}

/** Compute transfer feasibility without turning unknown buffers into zero. */
export function assessMultimodal(legs: MultimodalLeg[]): MultimodalAssessment {
  const reasons: string[] = [];
  const unknownFields: string[] = [];
  let total = 0;
  let wait = 0;
  for (let i = 0; i < legs.length; i += 1) {
    const leg = legs[i];
    if (leg.departure === null || leg.arrival === null) {
      unknownFields.push(`leg ${i + 1} time`);
      continue;
    }
    if (leg.arrival < leg.departure) {
      reasons.push(`Leg ${i + 1} arrives before it departs.`);
      return { feasible: 'infeasible', totalMin: null, waitMin: null, reasons, unknownFields };
    }
    total += leg.arrival - leg.departure;
    if (i > 0) {
      const previous = legs[i - 1];
      if (previous.arrival === null) { unknownFields.push(`leg ${i} arrival`); continue; }
      const unknownBuffer = leg.boardingBufferMin == null || leg.transferMin == null || leg.walkingMin == null;
      if (leg.boardingBufferMin == null) unknownFields.push(`leg ${i + 1} boarding buffer`);
      if (leg.transferMin == null) unknownFields.push(`leg ${i + 1} transfer time`);
      if (leg.walkingMin == null) unknownFields.push(`leg ${i + 1} walking time`);
      const buffer = unknownBuffer
        ? null
        : (leg.boardingBufferMin ?? 0) + (leg.transferMin ?? 0) + (leg.walkingMin ?? 0);
      const available = leg.departure - previous.arrival;
      if (available < 0) {
        reasons.push(`Leg ${i + 1} departs before the previous leg arrives.`);
        return { feasible: 'infeasible', totalMin: total, waitMin: available, reasons, unknownFields };
      }
      if (buffer === null) {
        // Unknown is not zero. Keep the connection unknown even if the
        // earliest departure happens to leave a large gap.
        continue;
      }
      if (available < buffer) {
        const latestAvailable = leg.departureLatest != null ? leg.departureLatest - previous.arrival : null;
        if (latestAvailable != null && latestAvailable >= buffer) {
          unknownFields.push(`leg ${i + 1} frequency departure window`);
          continue;
        }
        reasons.push(`Only ${Math.max(0, available)} minutes between legs ${i} and ${i + 1}; ${buffer} minutes are required.`);
        return { feasible: 'infeasible', totalMin: total, waitMin: available, reasons, unknownFields };
      }
      wait += Math.max(0, available);
    }
  }
  if (unknownFields.length > 0) {
    reasons.push('Some walking, transfer or boarding times are unknown. PlanShift will not claim this connection is guaranteed.');
    return { feasible: 'unknown', totalMin: null, waitMin: null, reasons, unknownFields };
  }
  if (reasons.length === 0) reasons.push('Times and stated buffers fit. This is a timetable check, not a guarantee.');
  return { feasible: 'feasible', totalMin: total, waitMin: wait, reasons, unknownFields };
}

export function transitSnapshotInfo(): { metro: string; water: string; retrievedAt: string; stale: boolean; attribution: string } {
  return { metro: metro.version, water: water.version, retrievedAt: metro.retrievedAt, stale: metro.gtfs.stale, attribution: 'Contains data provided by Kochi Metro Rail Limited. Kochi Water Metro schedule used with attribution.' };
}

export const _test = { clockToMin, minToClock, metroPattern, isPeak };
