import { normalizeRailText } from '../domain/railSearch';

export interface NationalStation {
  code: string;
  name: string;
  state: string | null;
  zone: string | null;
  lat: number | null;
  lon: number | null;
}

export type NationalRouteStop = [code: string, name: string, day: number, arrival: string | null, departure: string | null];

export interface NationalTrain {
  number: string;
  name: string;
  type: string | null;
  from: string | null;
  to: string | null;
  runDays: string | null;
  distanceKm: number | null;
  route: NationalRouteStop[];
}

export interface NationalIndex {
  meta: {
    version: string;
    generatedAt: string;
    source: { name: string; url: string; commit: string; license: string; licenseUrl: string; retrievedAt: string; note: string };
    counts: { stations: number; trains: number; scheduleRows: number; trainRouteStops: number };
    semantics: { station: string; train: string; currentOperation: false };
  };
  stations: NationalStation[];
  trains: NationalTrain[];
}

export type NationalIndexStatus = 'idle' | 'loading' | 'ready' | 'error';

const DB_NAME = 'planshift.national-index';
const STORE = 'snapshots';
const KEY = 'railway-index-1.0.0';
let cached: NationalIndex | null = null;
let pending: Promise<NationalIndex> | null = null;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readCache(): Promise<NationalIndex | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve((req.result as NationalIndex | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeCache(index: NationalIndex): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(index, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // IndexedDB is an optimisation, not a prerequisite for online loading.
  }
}

async function decompressGzip(buffer: ArrayBuffer): Promise<string> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot decompress the national index. Use a current browser.');
  }
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** Loaded only after a person opens nationwide search; never part of the initial bundle. */
export function loadNationalIndex(): Promise<NationalIndex> {
  if (cached) return Promise.resolve(cached);
  if (pending) return pending;
  pending = (async () => {
    const local = await readCache();
    if (local?.meta?.version === KEY) {
      cached = local;
      return local;
    }
    const base = import.meta.env.BASE_URL || '/';
    const res = await fetch(`${base}data/railway-index.v1.json.gz`, { cache: 'force-cache' });
    if (!res.ok) throw new Error(`National identity index could not be loaded (HTTP ${res.status}).`);
    const index = JSON.parse(await decompressGzip(await res.arrayBuffer())) as NationalIndex;
    if (index.meta.version !== KEY || index.meta.semantics.currentOperation !== false) {
      throw new Error('The national identity index failed its provenance check.');
    }
    cached = index;
    void writeCache(index);
    return index;
  })().finally(() => {
    pending = null;
  });
  return pending;
}

function score(q: string, values: Array<string | null | undefined>): number {
  let best = 0;
  for (const value of values) {
    if (!value) continue;
    const text = normalizeRailText(value);
    if (text === q) best = Math.max(best, 1);
    else if (text.startsWith(q)) best = Math.max(best, 0.92);
    else if (text.includes(q)) best = Math.max(best, 0.8);
  }
  return best;
}

export function searchNationalStations(index: NationalIndex, query: string, limit = 8): NationalStation[] {
  const q = normalizeRailText(query);
  if (!q) return [];
  return index.stations
    .map((station) => ({ station, score: score(q, [station.code, station.name, station.state]) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.station.name.localeCompare(b.station.name))
    .slice(0, limit)
    .map((row) => row.station);
}

export function searchNationalTrains(index: NationalIndex, query: string, limit = 8): NationalTrain[] {
  const q = normalizeRailText(query);
  if (!q) return [];
  return index.trains
    .map((train) => ({ train, score: score(q, [train.number, train.name, train.type]) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.train.name.localeCompare(b.train.name))
    .slice(0, limit)
    .map((row) => row.train);
}

export function nationalTrainStops(train: NationalTrain): string[] {
  return train.route.map((stop) => stop[0]);
}
