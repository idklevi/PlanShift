#!/usr/bin/env node
/**
 * Build the offline national railway identity index.
 *
 * Source: DataMeet / Indian Railways, CC0, pinned commit.
 * The index contains historical identity and route snapshots only. It must never
 * be presented as a current running, availability or booking feed.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const gzip = promisify(zlib.gzip);
const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'public/data');
const reportDir = path.join(root, 'qa/artifacts/planshift-2.4');
const cacheDir = path.join(root, '.cache/railway-source');
const commit = 'e0c538a1e41ae5eace454d2818902e1065608e16';
const rawBase = `https://raw.githubusercontent.com/datameet/railways/${commit}`;
const retrievedAt = new Date().toISOString();

async function readSource(name) {
  await fs.mkdir(cacheDir, { recursive: true });
  const cached = path.join(cacheDir, name);
  try {
    return JSON.parse(await fs.readFile(cached, 'utf8'));
  } catch {
    const res = await fetch(`${rawBase}/${name}`, { headers: { 'user-agent': 'PlanShift-index-builder/1.0' } });
    if (!res.ok) throw new Error(`Source download failed: ${name} HTTP ${res.status}`);
    const text = await res.text();
    await fs.writeFile(cached, text);
    return JSON.parse(text);
  }
}

function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function timeValue(value) {
  if (!value || value === 'None' || value === 'null') return null;
  const match = String(value).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  return `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
}

function normalizeCode(value) {
  return cleanText(value).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

const [stationGeo, trainGeo, scheduleRows] = await Promise.all([
  readSource('stations.json'),
  readSource('trains.json'),
  readSource('schedules.json'),
]);

const stationFeatures = stationGeo.features ?? [];
const trainFeatures = trainGeo.features ?? [];

const stationsByCode = new Map();
let duplicateStationRows = 0;
let missingStationCodes = 0;
for (const feature of stationFeatures) {
  const p = feature.properties ?? {};
  const code = normalizeCode(p.code);
  if (!code) { missingStationCodes += 1; continue; }
  const [lon, lat] = feature.geometry?.coordinates ?? [];
  const row = {
    code,
    name: cleanText(p.name) || code,
    state: cleanText(p.state) || null,
    zone: cleanText(p.zone) || null,
    lat: Number.isFinite(Number(lat)) ? Number(Number(lat).toFixed(5)) : null,
    lon: Number.isFinite(Number(lon)) ? Number(Number(lon).toFixed(5)) : null,
  };
  if (stationsByCode.has(code)) duplicateStationRows += 1;
  // Prefer a row with coordinates when duplicates exist.
  if (!stationsByCode.has(code) || (row.lat !== null && stationsByCode.get(code).lat === null)) stationsByCode.set(code, row);
}

const schedulesByTrain = new Map();
for (const row of scheduleRows) {
  const number = cleanText(row.train_number);
  if (!number) continue;
  if (!schedulesByTrain.has(number)) schedulesByTrain.set(number, []);
  schedulesByTrain.get(number).push(row);
}

const trainsByNumber = new Map();
let duplicateTrainRows = 0;
let trainRowsWithoutSchedules = 0;
for (const feature of trainFeatures) {
  const p = feature.properties ?? {};
  const number = cleanText(p.number);
  if (!number) continue;
  const rows = (schedulesByTrain.get(number) ?? []).slice().sort((a, b) => Number(a.id) - Number(b.id));
  if (rows.length === 0) trainRowsWithoutSchedules += 1;
  const route = [];
  let previousCode = '';
  for (const row of rows) {
    const code = normalizeCode(row.station_code);
    if (!code || code === previousCode) continue;
    previousCode = code;
    route.push([
      code,
      cleanText(row.station_name) || stationsByCode.get(code)?.name || code,
      Number(row.day) || 1,
      timeValue(row.arrival),
      timeValue(row.departure),
    ]);
  }
  const row = {
    number,
    name: cleanText(p.name) || number,
    type: cleanText(p.type) || null,
    from: normalizeCode(p.from_station_code) || route[0]?.[0] || null,
    to: normalizeCode(p.to_station_code) || route.at(-1)?.[0] || null,
    runDays: cleanText(p.runs_on) || null,
    distanceKm: Number.isFinite(Number(p.distance)) ? Number(p.distance) : null,
    route,
  };
  if (trainsByNumber.has(number)) duplicateTrainRows += 1;
  if (!trainsByNumber.has(number) || trainsByNumber.get(number).route.length < route.length) trainsByNumber.set(number, row);
}

const stations = [...stationsByCode.values()].sort((a, b) => a.code.localeCompare(b.code));
const trains = [...trainsByNumber.values()].sort((a, b) => a.number.localeCompare(b.number));

const payload = {
  meta: {
    version: 'railway-index-1.0.0',
    generatedAt: retrievedAt,
    source: {
      name: 'DataMeet / Indian Railways',
      url: 'https://github.com/datameet/railways',
      commit,
      license: 'CC0 1.0',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      retrievedAt,
      note: 'Historical identity and route snapshot gathered in 2016. Not a current timetable, running-status, availability or booking feed.',
    },
    counts: { stations: stations.length, trains: trains.length, scheduleRows: scheduleRows.length, trainRouteStops: trains.reduce((sum, t) => sum + t.route.length, 0) },
    semantics: {
      station: '[code,name,state,zone,lat,lon]',
      train: 'object with route rows [code,name,journeyDay,arrival,departure]',
      currentOperation: false,
    },
  },
  stations,
  trains,
};

await fs.mkdir(outDir, { recursive: true });
await fs.mkdir(reportDir, { recursive: true });
const raw = Buffer.from(JSON.stringify(payload));
const compressed = await gzip(raw, { level: 9 });
const outFile = path.join(outDir, 'railway-index.v1.json.gz');
await fs.writeFile(outFile, compressed);
const digest = crypto.createHash('sha256').update(compressed).digest('hex');

const quality = {
  generatedAt: retrievedAt,
  source: payload.meta.source,
  counts: payload.meta.counts,
  stationCoverage: {
    withCoordinates: stations.filter((s) => s.lat !== null && s.lon !== null).length,
    missingCoordinates: stations.filter((s) => s.lat === null || s.lon === null).length,
    withState: stations.filter((s) => s.state).length,
    withZone: stations.filter((s) => s.zone).length,
    duplicateRowsRemoved: duplicateStationRows,
    missingCodes: missingStationCodes,
  },
  trainCoverage: {
    withRoute: trains.filter((t) => t.route.length >= 2).length,
    withOneOrNoStop: trains.filter((t) => t.route.length < 2).length,
    withDistance: trains.filter((t) => t.distanceKm !== null).length,
    duplicateNumbersRemoved: duplicateTrainRows,
    trainRowsWithoutSchedule: trainRowsWithoutSchedules,
  },
  integrity: {
    sortedAndUniqueStationCodes: new Set(stations.map((s) => s.code)).size === stations.length,
    sortedAndUniqueTrainNumbers: new Set(trains.map((t) => t.number)).size === trains.length,
    routeEndpointsPresentInStationIndex: trains.filter((t) => t.route.length).every((t) => t.route.every((r) => stationsByCode.has(r[0]))),
  },
  artifact: { file: 'public/data/railway-index.v1.json.gz', bytes: compressed.length, rawBytes: raw.length, sha256: digest },
  limitations: [
    'Source was gathered in 2016 and does not establish current train operation.',
    'Schedule rows may include historical, seasonal or special services; they are identity evidence only.',
    'No fares, availability, platform allocations, live delays or booking status are included.',
  ],
};
await fs.writeFile(path.join(reportDir, 'railway-index-quality.json'), `${JSON.stringify(quality, null, 2)}\n`);
await fs.writeFile(path.join(root, 'docs/national-railway-index.md'), `# National railway identity index

PlanShift's national offline identity index is generated by \`npm run railway:build-index\` from DataMeet's [Indian Railways dataset](https://github.com/datameet/railways), pinned at commit \`${commit}\`. DataMeet publishes the dataset as CC0 1.0. The repository README describes data gathered by volunteers; this build retrieved it on ${retrievedAt}.

The index contains ${stations.length.toLocaleString('en-IN')} unique station codes and ${trains.length.toLocaleString('en-IN')} unique train numbers, built from ${scheduleRows.length.toLocaleString('en-IN')} source schedule rows. ${quality.stationCoverage.withCoordinates.toLocaleString('en-IN')} stations have coordinates. The compressed artifact is ${(compressed.length / 1024).toFixed(1)} KiB (SHA-256 \`${digest}\`).

This is a **historical identity and route index, not a current operating timetable**. It must never be used to claim that a train runs today, that a seat is available or that a platform is assigned. Current operation requires a dated provider response. The browser loads the artifact lazily, caches the parsed result in IndexedDB and keeps the main application bundle small. Missing coordinates, duplicate rows removed and other quality findings are recorded in \`qa/artifacts/planshift-2.4/railway-index-quality.json\`.
`);

console.log(JSON.stringify({ output: outFile, bytes: compressed.length, sha256: digest, stations: stations.length, trains: trains.length, scheduleRows: scheduleRows.length }, null, 2));
