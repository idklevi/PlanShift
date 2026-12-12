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

export type RailQueryIntent = 'identity' | 'route' | 'missed' | 'delayed' | 'next' | 'deadline' | 'help' | 'unknown';

export interface RailQueryInterpretation {
  original: string;
  cleaned: string;
  intent: RailQueryIntent;
  trainQuery: string;
  stations: StationMatch[];
  mode: 'train' | 'metro' | 'bus' | 'unknown';
  requestedTime: string | null;
}

const COMBINING = /[\u0300-\u036f]/g;

// Curated transliterations and Malayalam names supplement the verified route
// identity records. They are aliases only: they never add a train, stop or time.
const SERVICE_ALIAS_EXTENSIONS: Record<string, string[]> = {
  '12601': ['ചെന്നൈ മെയിൽ', 'ചെന്നൈ മെയില്‍', 'mgr chennai central mail', 'mgr central mail', 'mgr mail', 'mas mail', 'chennai central train', 'mangalore chennai mail', 'mangaluru chennai mail'],
  '12602': ['ചെന്നൈ മെയിൽ', 'ചെന്നൈ മെയില്‍', 'mgr chennai central mail', 'mgr central mail', 'mgr mail', 'mas mail', 'chennai central train', 'mangalore chennai mail', 'mangaluru chennai mail'],
  '12623': ['ചെന്നൈ മെയിൽ', 'ചെന്നൈ മെയില്‍', 'mgr chennai central mail', 'mgr central mail', 'mgr mail', 'mas mail', 'chennai central train', 'mangalore chennai mail', 'mangaluru chennai mail'],
  '12624': ['ചെന്നൈ മെയിൽ', 'ചെന്നൈ മെയില്‍', 'mgr chennai central mail', 'mgr central mail', 'mgr mail', 'mas mail', 'chennai central train', 'mangalore chennai mail', 'mangaluru chennai mail'],
  '16629': ['മലബാർ എക്സ്പ്രസ്', 'മലബാർ', 'malabari', 'malbr'],
  '16630': ['മലബാർ എക്സ്പ്രസ്', 'മലബാർ', 'malabari', 'malbr'],
  '16603': ['മാവേലി', 'മാവേലി എക്സ്പ്രസ്', 'mavely'],
  '16604': ['മാവേലി', 'മാവേലി എക്സ്പ്രസ്', 'mavely'],
  '16605': ['ഏറനാട്', 'ഏറനാട് എക്സ്പ്രസ്', 'ernadu'],
  '16606': ['ഏറനാട്', 'ഏറനാട് എക്സ്പ്രസ്', 'ernadu'],
  '16649': ['പരശുറാം', 'പരശുറാം എക്സ്പ്രസ്', 'parashuram', 'parshuram', 'parasram'],
  '16650': ['പരശുറാം', 'പരശുറാം എക്സ്പ്രസ്', 'parashuram', 'parshuram', 'parasram'],
  '16345': ['നേത്രാവതി', 'നേത്രാവതി എക്സ്പ്രസ്', 'netravathi', 'nethravathi', 'netravathy', 'netrawati'],
  '16346': ['നേത്രാവതി', 'നേത്രാവതി എക്സ്പ്രസ്', 'netravathi', 'nethravathi', 'netravathy', 'netrawati'],
  '20631': ['വന്ദേ ഭാരത്', 'വന്ദേ ഭാരത് എക്സ്പ്രസ്', 'vandhe bharat', 'vande bharath', 'vandebharat', 'vb'],
  '20632': ['വന്ദേ ഭാരത്', 'വന്ദേ ഭാരത് എക്സ്പ്രസ്', 'vandhe bharat', 'vande bharath', 'vandebharat', 'vb'],
  '20633': ['വന്ദേ ഭാരത്', 'വന്ദേ ഭാരത് എക്സ്പ്രസ്', 'vandhe bharat', 'vande bharath', 'vandebharat', 'vb'],
  '20634': ['വന്ദേ ഭാരത്', 'വന്ദേ ഭാരത് എക്സ്പ്രസ്', 'vandhe bharat', 'vande bharath', 'vandebharat', 'vb'],
  '12075': ['ജനശതാബ്ദി', 'ജന ശതാബ്ദി', 'janashatabdi', 'janshat'],
  '12076': ['ജനശതാബ്ദി', 'ജന ശതാബ്ദി', 'janashatabdi', 'janshat'],
  '12081': ['ജനശതാബ്ദി', 'ജന ശതാബ്ദി', 'janashatabdi', 'janshat'],
  '12082': ['ജനശതാബ്ദി', 'ജന ശതാബ്ദി', 'janashatabdi', 'janshat'],
  '16347': ['mangalore express', 'mangaluru express'],
  '16348': ['mangalore express', 'mangaluru express'],
  '16307': ['alleppey executive', 'alappuzha executive'],
  '16308': ['alleppey executive', 'alappuzha executive'],
  '16305': ['ekm kannur', 'ernakulam kannur'],
  '16306': ['ekm kannur', 'ernakulam kannur'],
  '12685': ['chennai superfast', 'chennai sf', 'mangalore chennai sf', 'mangaluru chennai sf'],
  '12686': ['chennai superfast', 'chennai sf', 'mangalore chennai sf', 'mangaluru chennai sf'],
};

function serviceAliases(service: RailService): string[] {
  return [service.number, service.name, service.type, ...service.aliases, ...(SERVICE_ALIAS_EXTENSIONS[service.number] ?? [])];
}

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
  if (c.length >= 3 && q.includes(c)) return { score: 0.81, reason: 'known identity inside a longer phrase' };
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

const QUERY_FILLER = /\b(i|my|the|a|an|to|from|at|and|is|was|has|have|train|express|exp|mail|service|next|another|need|reach|home|before|after|missed|left|without|me|gone|delay|delayed|late|when|what|do|now|remember|name|catch|still|arrived|hasn't|havent|haven't|undo|which|goes|eppo|aanu|aayi|ninn|ilekku|pokanam|kittiyilla|poyi|vannilla)\b/giu;

function queryVariants(query: string): string[] {
  const cleaned = normalizeRailText(query);
  const residual = cleaned.replace(QUERY_FILLER, ' ').replace(/\s+/g, ' ').trim();
  return residual && residual !== cleaned ? [query, residual] : [query];
}

function findStationsInText(query: string): StationMatch[] {
  const cleaned = ` ${normalizeRailText(query)} `;
  const found: StationMatch[] = [];
  for (const [id, station] of Object.entries(RAIL_CATALOG.stations)) {
    if (!station.code) continue;
    const aliases = stationAliases(station)
      .map(normalizeRailText)
      .filter((alias) => alias.length >= 3)
      .sort((a, b) => b.length - a.length);
    if (aliases.some((alias) => cleaned.includes(` ${alias} `))) {
      found.push({ id, station, score: 0.9, reason: 'station name inside phrase' });
    }
  }
  return found.sort((a, b) => a.id.localeCompare(b.id)).slice(0, 5);
}

const INTENT_WORDS = {
  missed: /\b(missed|miss aayi|kittiyilla|poyi|left without me|gone)\b/iu,
  delayed: /\b(delay|delayed|late|late aanu|vannilla|hasn t arrived|hasn't arrived)\b/iu,
  next: /\b(next|eppo|when|another)\b/iu,
  deadline: /\b(before|by \d|reach home|deadline)\b/iu,
};

/** Interpret a natural-language or terse railway query without inventing facts. */
export function interpretRailQuery(query: string): RailQueryInterpretation {
  const cleaned = normalizeRailText(query);
  const directStations = searchStations(query, 5);
  const stations = directStations.length > 0 ? directStations : findStationsInText(query);
  const mode: RailQueryInterpretation['mode'] = /\bmetro\b/iu.test(cleaned)
    ? 'metro'
    : /\b(bus|ksrtc)\b/iu.test(cleaned)
      ? 'bus'
      : 'train';
  const timeMatch = cleaned.match(/\b([01]?\d|2[0-3])(?::([0-5]\d))?\s*(am|pm)\b/iu);
  let requestedTime: string | null = null;
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const minute = timeMatch[2] ?? '00';
    if (timeMatch[3].toLowerCase() === 'pm' && hour < 12) hour += 12;
    if (timeMatch[3].toLowerCase() === 'am' && hour === 12) hour = 0;
    requestedTime = `${String(hour).padStart(2, '0')}:${minute}`;
  }

  // If the whole phrase already identifies a service, keep it. Otherwise remove
  // filler and station words, leaving only a train-name/number fragment.
  const full = searchServices(query, { limit: 1 })[0];
  let trainQuery = '';
  if (full && full.score >= 0.9 && stations.length === 0) {
    trainQuery = query;
  } else {
    let residual = ` ${cleaned} `;
    for (const station of stations) {
      for (const alias of stationAliases(station.station)) {
        const normalized = normalizeRailText(alias);
        if (normalized.length >= 3) residual = residual.replace(new RegExp(` ${normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `, 'giu'), ' ');
      }
    }
    residual = residual
      .replace(QUERY_FILLER, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    trainQuery = residual;
  }
  const residualIdentity = trainQuery ? searchServices(trainQuery, { limit: 1 })[0] : undefined;
  let intent: RailQueryIntent = 'unknown';
  if (INTENT_WORDS.missed.test(cleaned)) intent = 'missed';
  else if (INTENT_WORDS.delayed.test(cleaned)) intent = 'delayed';
  else if (INTENT_WORDS.next.test(cleaned)) intent = 'next';
  else if (INTENT_WORDS.deadline.test(cleaned)) intent = 'deadline';
  else if (residualIdentity && residualIdentity.score >= 0.75) intent = 'identity';
  else if (stations.length >= 1) intent = 'route';
  else if (/\b(remember|don t know|don't know|which train|help|catch|waiting)\b/iu.test(cleaned)) intent = 'help';
  else if (full) intent = 'identity';
  return { original: query, cleaned, intent, trainQuery, stations, mode, requestedTime };
}

export function searchStations(query: string, limit = 8): StationMatch[] {
  const q = normalizeRailText(query);
  if (!q) return [];
  const matches: StationMatch[] = [];
  const codedNames = new Set(
    Object.values(RAIL_CATALOG.stations)
      .filter((station) => station.code)
      .flatMap((station) => stationAliases(station).map(normalizeRailText)),
  );
  for (const [id, station] of Object.entries(RAIL_CATALOG.stations)) {
    // Some route snapshots contain an uncoded placeholder for a station that
    // also has a canonical coded record. Never show the same place twice.
    if (!station.code && codedNames.has(normalizeRailText(station.name))) continue;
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
  const exactNumber = query.match(/\b\d{5}\b/)?.[0];
  const from = options.from ? RAIL_CATALOG.stations[options.from] : undefined;
  const to = options.to ? RAIL_CATALOG.stations[options.to] : undefined;
  const matches: ServiceMatch[] = [];
  for (const service of RAIL_CATALOG.services) {
    if (exactNumber && service.number !== exactNumber) continue;
    const identity = q
      ? queryVariants(query).reduce((best, variant) => {
          const scored = bestText(variant, serviceAliases(service));
          return scored.score > best.score ? scored : best;
        }, { score: 0, reason: '' })
      : { score: 0.5, reason: 'route match' };
    if (q && identity.score <= 0) continue;
    let direction: ServiceMatch['direction'] = 'unknown';
    let fromIndex: number | undefined;
    let toIndex: number | undefined;
    if (options.from && options.to) {
      fromIndex = from ? service.stops.indexOf(options.from) : -1;
      toIndex = to ? service.stops.indexOf(options.to) : -1;
      if (fromIndex < 0 || toIndex < 0) continue;
      direction = fromIndex < toIndex ? 'valid' : 'reverse';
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
