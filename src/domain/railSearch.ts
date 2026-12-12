import { RAIL_CATALOG, type RailService, type RailStation } from '../data/railCatalog';

export interface StationMatch {
  id: string;
  station: RailStation;
  score: number;
  reason: string;
  group?: string;
}

export interface ServiceMatch {
  service: RailService;
  score: number;
  reason: string;
  direction: 'valid' | 'reverse' | 'unknown';
  fromIndex?: number;
  toIndex?: number;
}

const COMBINING = /[\u0300-\u036f]/g;

export function normalizeRailText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(COMBINING, '')
    .toLocaleLowerCase('en-IN')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function compact(value: string): string {
  return normalizeRailText(value).replace(/\s+/g, '');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function scoreText(query: string, candidate: string): { score: number; reason: string } {
  const q = normalizeRailText(query);
  const c = normalizeRailText(candidate);
  if (!q || !c) return { score: 0, reason: '' };
  if (q === c) return { score: 1, reason: 'exact' };
  const qc = compact(q);
  const cc = compact(c);
  if (qc === cc) return { score: 0.99, reason: 'exact ignoring spacing and punctuation' };
  if (/^\d+$/.test(qc)) {
    if (cc.startsWith(qc)) return { score: 0.96, reason: 'train number prefix' };
    if (cc.includes(qc)) return { score: 0.86, reason: 'partial train number' };
  }
  if (c.startsWith(q)) return { score: 0.92, reason: 'starts with' };
  if (c.includes(q)) return { score: 0.8, reason: 'contains' };
  const qTokens = q.split(' ');
  if (qTokens.length > 1 && qTokens.every((token) => c.includes(token))) {
    return { score: 0.76, reason: 'all words match' };
  }
  if (q.length >= 3) {
    const distance = levenshtein(qc, cc);
    const tolerance = qc.length <= 4 ? 1 : 2;
    if (distance <= tolerance) return { score: 0.72 - distance * 0.04, reason: 'likely typo' };
  }
  return { score: 0, reason: '' };
}

function bestText(query: string, values: string[]): { score: number; reason: string } {
  let best = { score: 0, reason: '' };
  for (const value of values) {
    const scored = scoreText(query, value);
    if (scored.score > best.score) best = scored;
  }
  return best;
}

function stationAliases(station: RailStation): string[] {
  return [station.name, ...(station.code ? [station.code] : []), ...station.aliases];
}

export function searchStations(query: string, limit = 8): StationMatch[] {
  const q = normalizeRailText(query);
  if (!q) return [];
  const matches: StationMatch[] = [];
  for (const [id, station] of Object.entries(RAIL_CATALOG.stations)) {
    const best = bestText(query, stationAliases(station));
    if (best.score <= 0) continue;
    const group = RAIL_CATALOG.cityGroups.find(
      (candidate) => candidate.codes.includes(id) && bestText(query, [candidate.label, candidate.id]).score >= 0.8,
    );
    matches.push({
      id,
      station,
      score: best.score + (station.code && compact(query) === compact(station.code) ? 0.1 : 0),
      reason: best.reason,
      ...(group ? { group: group.label } : {}),
    });
  }
  matches.sort((a, b) => b.score - a.score || a.station.name.localeCompare(b.station.name));
  const bestScore = matches[0]?.score ?? 0;
  return matches.slice(0, limit).map((match) => ({
    ...match,
    reason: bestScore - match.score < 0.001 && matches.filter((x) => bestScore - x.score < 0.001).length > 1 ? 'multiple matches' : match.reason,
  }));
}

export function stationForCode(code: string): RailStation | null {
  return RAIL_CATALOG.stations[code] ?? null;
}

export function searchServices(
  query: string,
  options: { from?: string; to?: string; limit?: number } = {},
): ServiceMatch[] {
  const q = normalizeRailText(query);
  const from = options.from ? RAIL_CATALOG.stations[options.from] : undefined;
  const to = options.to ? RAIL_CATALOG.stations[options.to] : undefined;
  const matches: ServiceMatch[] = [];
  for (const service of RAIL_CATALOG.services) {
    const identity = q
      ? bestText(query, [service.number, service.name, service.type, ...service.aliases])
      : { score: 0.5, reason: 'route match' };
    if (q && identity.score <= 0) continue;
    let direction: ServiceMatch['direction'] = 'unknown';
    let fromIndex: number | undefined;
    let toIndex: number | undefined;
    if (options.from && options.to) {
      fromIndex = from ? service.stops.indexOf(options.from) : -1;
      toIndex = to ? service.stops.indexOf(options.to) : -1;
      if (fromIndex < 0 || toIndex < 0) direction = 'unknown';
      else direction = fromIndex < toIndex ? 'valid' : 'reverse';
      if (direction === 'reverse') continue;
    }
    const routeBoost = direction === 'valid' ? 0.08 : 0;
    matches.push({ service, score: identity.score + routeBoost, reason: identity.reason, direction, fromIndex, toIndex });
  }
  matches.sort((a, b) => b.score - a.score || a.service.number.localeCompare(b.service.number));
  return matches.slice(0, options.limit ?? 6);
}

export function serviceDirectionLabel(service: RailService, fromCode?: string, toCode?: string): string {
  if (fromCode && toCode) {
    const a = RAIL_CATALOG.stations[fromCode];
    const b = RAIL_CATALOG.stations[toCode];
    if (a && b) return `${a.name} → ${b.name}`;
  }
  return service.description;
}
