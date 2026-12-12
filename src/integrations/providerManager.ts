import {
  fetchTrainSchedule,
  fetchTrainStatus,
  fetchTransportCapabilities,
  searchStations,
  searchTrainIdentities,
  searchTrainJourneys,
  type ApiStation,
  type ProviderTrainIdentity,
  type TrainLiveStatus,
  type TrainSchedule,
  type TrainService,
  type TransportCapabilities,
  type TransportMeta,
} from './transport';
import {
  lokoLiveStatus,
  lokoSchedule,
  lokoSearchJourneys,
  lokoSearchStations,
  lokoSearchTrainIdentities,
} from './loko';

export type RailProviderId = 'railradar' | 'loko';

export interface RailProviderState {
  capabilities: TransportCapabilities | null;
  capabilitiesError: string | null;
  railradarConfigured: boolean;
  lokoAvailable: boolean;
  preferred: RailProviderId;
  attribution: TransportCapabilities['providers'][number]['attribution'] | null;
}

let capabilityCache: { at: number; value: TransportCapabilities } | null = null;
let capabilityFailure: { at: number; message: string } | null = null;
let capabilityPromise: Promise<TransportCapabilities | null> | null = null;

export function clearProviderCapabilityCache(): void {
  capabilityCache = null;
  capabilityFailure = null;
  capabilityPromise = null;
}

export async function getTransportCapabilities(force = false): Promise<TransportCapabilities | null> {
  const now = Date.now();
  if (!force && capabilityCache && now - capabilityCache.at < 60_000) return capabilityCache.value;
  if (!force && capabilityFailure && now - capabilityFailure.at < 20_000) return null;
  if (!force && capabilityPromise) return capabilityPromise;
  capabilityPromise = fetchTransportCapabilities()
    .then((value) => {
      capabilityCache = { at: Date.now(), value };
      capabilityFailure = null;
      return value;
    })
    .catch((err: Error) => {
      capabilityFailure = { at: Date.now(), message: err.message };
      return null;
    })
    .finally(() => {
      capabilityPromise = null;
    });
  return capabilityPromise;
}

export async function getRailProviderState(force = false): Promise<RailProviderState> {
  const capabilities = await getTransportCapabilities(force);
  const railradar = capabilities?.providers.find((provider) => provider.id === 'railradar') ?? null;
  const loko = capabilities?.providers.find((provider) => provider.id === 'loko') ?? null;
  const railradarConfigured = Boolean(capabilities?.transportEnabled && railradar?.configured);
  // Loko is keyless and browser-direct. Even if the capability endpoint is
  // temporarily unreachable, a user-initiated Loko action remains possible.
  const lokoAvailable = loko ? loko.configured : true;
  const preferred: RailProviderId = railradarConfigured ? 'railradar' : 'loko';
  return {
    capabilities,
    capabilitiesError: capabilityFailure?.message ?? null,
    railradarConfigured,
    lokoAvailable,
    preferred,
    attribution: (preferred === 'railradar' ? railradar : loko)?.attribution ?? null,
  };
}

export function hasRailProvider(state: Pick<RailProviderState, 'railradarConfigured' | 'lokoAvailable'>): boolean {
  return state.railradarConfigured || state.lokoAvailable;
}

function canFallbackToLoko(state: RailProviderState): boolean {
  return state.lokoAvailable;
}

export async function searchRailIdentities(
  q: string,
  state?: RailProviderState,
): Promise<{ trains: ProviderTrainIdentity[]; meta: TransportMeta; provider: RailProviderId; degraded: boolean }> {
  const current = state ?? await getRailProviderState();
  if (current.railradarConfigured) {
    try {
      const result = await searchTrainIdentities(q);
      return { ...result, provider: 'railradar' };
    } catch (err) {
      if (!canFallbackToLoko(current)) throw err;
    }
  }
  const result = await lokoSearchTrainIdentities(q);
  return { trains: result.trains, meta: result.meta, provider: 'loko', degraded: current.railradarConfigured };
}

export async function searchRailStations(
  q: string,
  state?: RailProviderState,
): Promise<{ stations: ApiStation[]; meta: TransportMeta; provider: RailProviderId; degraded: boolean }> {
  const current = state ?? await getRailProviderState();
  if (current.railradarConfigured) {
    try {
      const stations = await searchStations(q);
      return {
        stations,
        provider: 'railradar',
        degraded: false,
        meta: { provider: 'railradar', fetchedAt: Date.now(), cached: false, dataKind: 'schedule', quality: 'identity' },
      };
    } catch (err) {
      if (!canFallbackToLoko(current)) throw err;
    }
  }
  const result = await lokoSearchStations(q);
  return { stations: result.stations, meta: result.meta, provider: 'loko', degraded: current.railradarConfigured };
}

export async function searchRailJourneys(input: {
  from: string;
  to: string;
  date: string;
  mustArriveBy?: number | null;
  boardingBufferMin?: number;
}, state?: RailProviderState): Promise<{ trains: TrainService[]; meta: TransportMeta; provider: RailProviderId; degraded: boolean }> {
  const current = state ?? await getRailProviderState();
  if (current.railradarConfigured) {
    try {
      const result = await searchTrainJourneys(input);
      return { ...result, provider: 'railradar' };
    } catch (err) {
      if (!canFallbackToLoko(current)) throw err;
    }
  }
  const result = await lokoSearchJourneys(input.from, input.to, input.date);
  return { trains: result.trains, meta: result.meta, provider: 'loko', degraded: current.railradarConfigured };
}

/** Replacement search is a dated journey search. Its provenance remains explicit. */
export async function searchRailReplacements(input: {
  from: string;
  to: string;
  date: string;
  mustArriveBy?: number | null;
  boardingBufferMin?: number;
}, state?: RailProviderState): Promise<{ trains: TrainService[]; meta: TransportMeta; provider: RailProviderId; degraded: boolean }> {
  return searchRailJourneys(input, state);
}

export async function fetchRailSchedule(
  number: string,
  serviceDate: string,
  segment: { from?: string; to?: string } = {},
  state?: RailProviderState,
): Promise<{ schedule: TrainSchedule; meta: TransportMeta; provider: RailProviderId; degraded: boolean }> {
  const current = state ?? await getRailProviderState();
  if (current.railradarConfigured) {
    try {
      const result = await fetchTrainSchedule(number, serviceDate, segment);
      return { ...result, provider: 'railradar' };
    } catch (err) {
      if (!canFallbackToLoko(current)) throw err;
    }
  }
  const result = await lokoSchedule(number, serviceDate, segment);
  return { schedule: result.schedule, meta: result.meta, provider: 'loko', degraded: current.railradarConfigured };
}

export async function fetchRailLiveStatus(
  number: string,
  serviceStartDate: string,
  segment: { from?: string; to?: string } = {},
  state?: RailProviderState,
): Promise<{ status: TrainLiveStatus; meta: TransportMeta; provider: RailProviderId; degraded: boolean }> {
  const current = state ?? await getRailProviderState();
  if (current.railradarConfigured) {
    try {
      const result = await fetchTrainStatus(number, serviceStartDate, segment);
      return { ...result, provider: 'railradar' };
    } catch (err) {
      if (!canFallbackToLoko(current)) throw err;
    }
  }
  const result = await lokoLiveStatus(number, serviceStartDate, segment);
  return { status: result.status, meta: result.meta, provider: 'loko', degraded: current.railradarConfigured };
}
