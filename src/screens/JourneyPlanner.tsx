import { useEffect, useMemo, useState } from 'react';
import { goBack, navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { Icon } from '../components/Icon';
import { StationPicker } from '../components/StationPicker';
import { addDaysLocal, formatDuration, formatTime, wallToEpoch } from '../domain/time';
import { transportModeLabel } from '../domain/transport';
import { resolveTrainIdentity, trainIdentityLabel } from '../domain/trainIdentity';
import { RAIL_CATALOG, type RailService } from '../data/railCatalog';
import { interpretRailQuery, searchServices, serviceDirectionLabel, stationForCode } from '../domain/railSearch';
import { assessMultimodal, searchKochiMetro, searchWaterMetro, transitSnapshotInfo, transitStations, type MultimodalLeg, type TransitDeparture } from '../domain/transit';
import { loadNationalIndex, nationalTrainStops, searchNationalStations, searchNationalTrains, type NationalIndex, type NationalIndexStatus, type NationalTrain } from '../data/nationalIndex';
import type { ReservationStatus, TransportDetails, TransportMode, TransportStatus } from '../domain/schemas';
import {
  fetchRailSchedule,
  getRailProviderState,
  getTransportCapabilities,
  hasRailProvider,
  searchRailIdentities,
  searchRailJourneys,
  type RailProviderState,
} from '../integrations/providerManager';
import {
  type ProviderTrainIdentity,
  type TrainService,
  type TransportCapabilities,
  type TransportMeta,
} from '../integrations/transport';

const MODES: TransportMode[] = ['train', 'metro', 'water-metro', 'bus', 'walk', 'road', 'multimodal'];
const RESERVATIONS: ReservationStatus[] = ['confirmed', 'waitlisted', 'rac', 'unreserved', 'unknown', 'not-required'];

function parseIso(value: string | null | undefined): number | null {
  if (!value) return null;
  const n = Date.parse(value);
  return Number.isNaN(n) ? null : n;
}

export function JourneyPlanner() {
  const app = useApp();
  const plan = app.plan;
  const tz = plan?.timeZone ?? app.settings?.timeZone ?? 'UTC';
  const advanced = app.settings?.defaultPreferences.experience === 'advanced';
  const [caps, setCaps] = useState<TransportCapabilities | null>(null);
  const [providerState, setProviderState] = useState<RailProviderState | null>(null);
  const [capsError, setCapsError] = useState('');
  const [mode, setMode] = useState<TransportMode>('train');
  const [fromCode, setFromCode] = useState('');
  const [fromName, setFromName] = useState('');
  const [toCode, setToCode] = useState('');
  const [toName, setToName] = useState('');
  const [date, setDate] = useState(plan?.localDate ?? new Date().toISOString().slice(0, 10));
  const [searching, setSearching] = useState(false);
  const [searchMode, setSearchMode] = useState<'identity' | 'route'>('identity');
  const [trainQuery, setTrainQuery] = useState('');
  const [chosenIdentity, setChosenIdentity] = useState<RailService | null>(null);
  const [remoteIdentities, setRemoteIdentities] = useState<ProviderTrainIdentity[]>([]);
  const [remoteIdentityMeta, setRemoteIdentityMeta] = useState<TransportMeta | null>(null);
  const [remoteIdentityLoading, setRemoteIdentityLoading] = useState(false);
  const [remoteIdentityError, setRemoteIdentityError] = useState('');
  const [identitySource, setIdentitySource] = useState<'local' | 'national' | 'provider' | null>(null);
  const [identityProvider, setIdentityProvider] = useState<string | null>(null);
  const [routeSearched, setRouteSearched] = useState(false);
  const [results, setResults] = useState<TrainService[]>([]);
  const [excludedRouteCount, setExcludedRouteCount] = useState(0);
  const [meta, setMeta] = useState<TransportMeta | null>(null);
  const [degraded, setDegraded] = useState(false);
  const [selected, setSelected] = useState<TrainService | null>(null);
  const [manual, setManual] = useState(true);
  const [serviceNumber, setServiceNumber] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [depTime, setDepTime] = useState('');
  const [arrTime, setArrTime] = useState('');
  const [arrivalDayOffset, setArrivalDayOffset] = useState(0);
  const [platform, setPlatform] = useState('');
  const [reservation, setReservation] = useState<ReservationStatus>('unknown');
  const [pnr, setPnr] = useState('');
  const [coach, setCoach] = useState('');
  const [seat, setSeat] = useState('');
  const [buffer, setBuffer] = useState('30');
  const [transfer, setTransfer] = useState('15');
  const [stationExit, setStationExit] = useState('');
  const [walkToDestination, setWalkToDestination] = useState('');
  const [roadTransfer, setRoadTransfer] = useState('');
  const [accessibilityBuffer, setAccessibilityBuffer] = useState('');
  const [simpleArrivalTotal, setSimpleArrivalTotal] = useState('');
  const [noTransferNeeded, setNoTransferNeeded] = useState(false);
  const [downstreamIds, setDownstreamIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [creatingDay, setCreatingDay] = useState(!plan);
  const [transitFrom, setTransitFrom] = useState('');
  const [transitTo, setTransitTo] = useState('');
  const [transitEarliest, setTransitEarliest] = useState('');
  const [transitResults, setTransitResults] = useState<TransitDeparture[]>([]);
  const [transitError, setTransitError] = useState('');
  const [selectedTransit, setSelectedTransit] = useState<TransitDeparture | null>(null);
  const [naturalQuery, setNaturalQuery] = useState('');
  const [naturalPreview, setNaturalPreview] = useState('');
  const [nationalIndex, setNationalIndex] = useState<NationalIndex | null>(null);
  const [nationalStatus, setNationalStatus] = useState<NationalIndexStatus>('idle');
  const [nationalError, setNationalError] = useState('');
  const [nationalQuery, setNationalQuery] = useState('');

  useEffect(() => {
    if (plan) {
      setCreatingDay(false);
      return;
    }
    let active = true;
    void store.ensurePlan().finally(() => {
      if (active) setCreatingDay(false);
    });
    return () => {
      active = false;
    };
  }, [plan]);

  useEffect(() => {
    let live = true;
    Promise.all([getTransportCapabilities(), getRailProviderState()])
      .then(([capabilities, state]) => {
        if (!live) return;
        if (capabilities) setCaps(capabilities);
        setProviderState(state);
        if (!capabilities && state.capabilitiesError) setCapsError(state.capabilitiesError);
      })
      .catch((err: Error) => live && setCapsError(err.message));
    return () => {
      live = false;
    };
  }, []);

  const configured = Boolean(providerState?.railradarConfigured);
  const attribution = providerState?.attribution ?? caps?.providers.find((p) => p.id === 'loko')?.attribution;
  const lokoAvailable = providerState?.lokoAvailable ?? true;
  const anyRailProvider = providerState ? hasRailProvider(providerState) : lokoAvailable;
  const others = useMemo(() => plan?.activities.filter((a) => !a.transport) ?? [], [plan]);
  const identityMatches = useMemo(() => (trainQuery.trim().length >= 2 ? searchServices(trainQuery) : []), [trainQuery]);
  const nationalStations = useMemo(
    () => (nationalIndex && nationalQuery.trim() ? searchNationalStations(nationalIndex, nationalQuery, 6) : []),
    [nationalIndex, nationalQuery],
  );
  const nationalTrains = useMemo(
    () => (nationalIndex && nationalQuery.trim() ? searchNationalTrains(nationalIndex, nationalQuery, 6) : []),
    [nationalIndex, nationalQuery],
  );
  const nationalNames = useMemo(() => {
    if (!nationalIndex) return new Map<string, string>();
    return new Map(nationalIndex.stations.map((station) => [station.code, station.name]));
  }, [nationalIndex]);
  const displayStationName = (code: string) => stationForCode(code)?.name ?? nationalNames.get(code) ?? code;

  useEffect(() => {
    const q = trainQuery.trim();
    if (!anyRailProvider || q.length < 3) {
      setRemoteIdentities([]);
      setRemoteIdentityMeta(null);
      setRemoteIdentityError('');
      setRemoteIdentityLoading(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setRemoteIdentityLoading(true);
      setRemoteIdentityError('');
      searchRailIdentities(q, providerState ?? undefined)
        .then((result) => {
          if (cancelled) return;
          setRemoteIdentities(result.trains);
          setRemoteIdentityMeta(result.meta);
          setIdentityProvider(result.provider);
        })
        .catch((err: Error) => {
          if (!cancelled) setRemoteIdentityError(err.message);
        })
        .finally(() => {
          if (!cancelled) setRemoteIdentityLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [anyRailProvider, providerState, trainQuery]);

  const routeMatches = useMemo(
    () => (routeSearched && fromCode && toCode ? searchServices('', { from: fromCode, to: toCode, limit: 10 }) : []),
    [routeSearched, fromCode, toCode],
  );
  const knownStops = useMemo(
    () => chosenIdentity?.stops.filter((code) => Boolean(stationForCode(code)) || nationalNames.has(code)) ?? [],
    [chosenIdentity, nationalNames],
  );
  const chosenFromIndex = chosenIdentity ? knownStops.indexOf(fromCode) : -1;
  const manualIdentity = useMemo(() => resolveTrainIdentity(serviceNumber, serviceName), [serviceNumber, serviceName]);
  const destinationStops = chosenFromIndex >= 0 ? knownStops.slice(chosenFromIndex + 1) : knownStops;
  const horizonIssue = useMemo(() => {
    if (!plan) return null;
    const dep = manual ? wallToEpoch(date, depTime, tz).epoch : parseIso(selected?.departure);
    const arr = manual ? wallToEpoch(addDaysLocal(date, arrivalDayOffset), arrTime, tz).epoch : parseIso(selected?.arrival);
    if (dep && dep < plan.horizon.start) {
      return { edge: 'start' as const, at: dep, suggested: dep - 30 * 60000, text: `${formatTime(dep, tz)} is before this day starts at ${formatTime(plan.horizon.start, tz)}.` };
    }
    if (arr && arr > plan.horizon.end) {
      return { edge: 'end' as const, at: arr, suggested: arr + 30 * 60000, text: `The arrival at ${formatTime(arr, tz)} is after this day ends at ${formatTime(plan.horizon.end, tz)}.` };
    }
    return null;
  }, [plan, manual, date, depTime, arrivalDayOffset, arrTime, selected, tz]);

  const connectionAssessment = useMemo(() => {
    const dep = manual ? wallToEpoch(date, depTime, tz).epoch : parseIso(selected?.departure);
    const arr = manual ? wallToEpoch(addDaysLocal(date, arrivalDayOffset), arrTime, tz).epoch : parseIso(selected?.arrival);
    if (!dep || !arr) return null;
    const journeyMode = selectedTransit?.mode ?? (mode === 'train' || mode === 'bus' || mode === 'metro' || mode === 'water-metro' ? mode : 'walk');
    const legs: MultimodalLeg[] = [{
      mode: journeyMode,
      from: fromName,
      to: toName,
      departure: dep,
      arrival: arr,
      boardingBufferMin: Math.max(0, Math.min(180, Number(buffer) || 0)),
    }];
    for (const id of downstreamIds) {
      const activity = plan?.activities.find((a) => a.id === id);
      if (!activity?.scheduled) continue;
      legs.push({
        mode: 'walk',
        from: toName,
        to: activity.title,
        departure: activity.scheduled.start,
        arrival: activity.scheduled.end,
        walkingMin: null,
        transferMin: null,
        boardingBufferMin: null,
      });
    }
    return assessMultimodal(legs);
  }, [manual, date, depTime, arrivalDayOffset, arrTime, selected, tz, selectedTransit, mode, fromName, toName, buffer, downstreamIds, plan]);

  const search = async () => {
    setError('');
    setResults([]);
    setExcludedRouteCount(0);
    setSelected(null);
    if (!/^[A-Za-z0-9]{1,10}$/.test(fromCode) || !/^[A-Za-z0-9]{1,10}$/.test(toCode)) {
      setError('Enter valid station codes, such as ERS and KTYM.');
      return;
    }
    if (fromCode.toUpperCase() === toCode.toUpperCase()) {
      setError('Choose two different stations.');
      return;
    }
    setSearching(true);
    try {
      if (!anyRailProvider) {
        setError('No dated train provider is available. Enter the journey manually.');
        return;
      }
      const res = await searchRailJourneys(
        { from: fromCode.toUpperCase(), to: toCode.toUpperCase(), date },
        providerState ?? undefined,
      );
      const requestedFrom = fromCode.toUpperCase();
      const requestedTo = toCode.toUpperCase();
      const exact = res.trains.filter((train) => (train.from.code ?? '').toUpperCase() === requestedFrom && (train.to.code ?? '').toUpperCase() === requestedTo);
      setResults(exact);
      setExcludedRouteCount(res.trains.length - exact.length);
      setMeta(res.meta);
      setDegraded(Boolean(res.degraded));
      if (exact.length === 0) setError(res.trains.length > 0
        ? `Loko returned ${res.trains.length} service(s), but none boards at ${requestedFrom} and reaches ${requestedTo} on the returned segment. Check the station pair or enter the journey manually.`
        : 'No direct service was returned for this date. Try another station pair, or enter the journey manually.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed. You can still enter the journey manually.');
    } finally {
      setSearching(false);
    }
  };

  const choose = (t: TrainService) => {
    setSelected(t);
    setSelectedTransit(null);
    setManual(false);
    setFromCode(t.from.code ?? fromCode);
    setFromName(t.from.name);
    setToCode(t.to.code ?? toCode);
    setToName(t.to.name);
    setServiceNumber(t.serviceNumber);
    setServiceName(t.serviceName);
    setError('');
  };

  const chooseIdentity = (service: RailService, from?: string, to?: string) => {
    const stops = service.stops.filter((code) => Boolean(stationForCode(code)));
    const start = from && stops.includes(from) ? from : stops[0] ?? '';
    const startIndex = stops.indexOf(start);
    const end = to && stops.includes(to) && stops.indexOf(to) > startIndex ? to : stops[startIndex + 1] ?? '';
    setChosenIdentity(service);
    setIdentitySource('local');
    setSelected(null);
    setSelectedTransit(null);
    setManual(true);
    setTrainQuery(`${service.number} ${service.name}`);
    setServiceNumber(service.number);
    setServiceName(service.name);
    setFromCode(start);
    setFromName(stationForCode(start)?.name ?? start);
    setToCode(end);
    setToName(stationForCode(end)?.name ?? end);
    setDepTime('');
    setArrTime('');
    setError('');
  };

  const chooseProviderIdentity = async (identity: ProviderTrainIdentity) => {
    setError('');
    setRemoteIdentityError('');
    try {
      const result = await fetchRailSchedule(identity.number, date, {}, providerState ?? undefined);
      const provider = result.provider;
      const stops = result.schedule.stops.map((stop) => stop.from).filter((stop) => Boolean(stop.code));
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first?.code || !last?.code) {
        setError('The provider identity has no usable station order. Enter the journey manually.');
        return;
      }
      const verifiedIdentity = resolveTrainIdentity(identity.number, identity.name);
      setChosenIdentity({
        number: verifiedIdentity.number ?? identity.number,
        name: verifiedIdentity.name ?? identity.name,
        description: `${first.name} → ${last.name}`,
        type: identity.type ?? 'Train',
        stops: stops.map((stop) => stop.code as string),
        aliases: [],
      });
      setIdentitySource('provider');
      setIdentityProvider(provider);
      setSelected(null);
      setSelectedTransit(null);
      setManual(true);
      setTrainQuery(`${identity.number} ${identity.name}`);
      setServiceNumber(identity.number);
      setServiceName(identity.name);
      setFromCode(first.code);
      setFromName(first.name);
      setToCode(last.code);
      setToName(last.name);
      const dep = result.schedule.segment?.scheduledDeparture ?? result.schedule.legs[0]?.scheduledDeparture ?? null;
      const arr = result.schedule.segment?.scheduledArrival ?? result.schedule.legs[result.schedule.legs.length - 1]?.scheduledArrival ?? null;
      const clock = (value: number | null | undefined) => value
        ? new Date(value).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false })
        : '';
      setDepTime(clock(dep));
      setArrTime(clock(arr));
      setArrivalDayOffset(dep && arr && arr > dep ? Math.max(0, Math.floor((arr - dep) / 86_400_000)) : 0);
      setMeta(result.meta);
      setDegraded('degraded' in result ? Boolean(result.degraded) : false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load that provider schedule. Enter the journey manually.');
    }
  };

  const useIdentityDetails = () => {
    if (!chosenIdentity || !fromCode || !toCode) {
      setError('Choose a boarding station and a destination after the train identity.');
      return;
    }
    setFromName(displayStationName(fromCode));
    setToName(displayStationName(toCode));
    setServiceNumber(chosenIdentity.number);
    setServiceName(chosenIdentity.name);
    document.getElementById('journey-details-heading')?.scrollIntoView({ block: 'start' });
  };

  const searchTransit = () => {
    setTransitError('');
    setTransitResults([]);
    if (!transitFrom || !transitTo) {
      setTransitError('Choose a boarding station and a destination.');
      return;
    }
    if (transitFrom === transitTo) {
      setTransitError('Choose two different stations.');
      return;
    }
    const earliest = transitEarliest || undefined;
    const found = mode === 'metro'
      ? searchKochiMetro({ from: transitFrom, to: transitTo, date, earliest, limit: 8 }).departures
      : searchWaterMetro({ from: transitFrom, to: transitTo, earliest, limit: 8 });
    setTransitResults(found);
    if (found.length === 0) {
      setTransitError(mode === 'metro'
        ? 'No metro departure matches that direction, station pair and time. Check the last service or choose manual entry.'
        : 'No published boat departure matches that direction and time. Check the route list or choose manual entry.');
    }
  };

  const chooseTransit = (departure: TransitDeparture) => {
    const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
    setFromCode('');
    setToCode('');
    setFromName(departure.from.name);
    setToName(departure.to.name);
    setDepTime(clock(departure.departure));
    setArrTime(clock(departure.arrival));
    setArrivalDayOffset(departure.arrival >= 1440 ? 1 : 0);
    setServiceNumber('');
    setServiceName(`${departure.operator} ${departure.route}`);
    setSelected(null);
    setSelectedTransit(departure);
    setManual(true);
    setTransitError('');
    document.getElementById('journey-details-heading')?.scrollIntoView({ block: 'start' });
  };

  const openNationalIndex = () => {
    if (nationalStatus === 'ready' || nationalStatus === 'loading') return;
    setNationalStatus('loading');
    setNationalError('');
    loadNationalIndex()
      .then((index) => {
        setNationalIndex(index);
        setNationalStatus('ready');
      })
      .catch((err: Error) => {
        setNationalError(err.message);
        setNationalStatus('error');
      });
  };

  const chooseNationalTrain = (train: NationalTrain) => {
    const stops = nationalTrainStops(train);
    if (stops.length < 2) {
      setError('That national identity has no usable station order. Enter the journey manually.');
      return;
    }
    const lastStop = stops[stops.length - 1];
    const verifiedIdentity = resolveTrainIdentity(train.number, train.name);
    setChosenIdentity({
      number: verifiedIdentity.number ?? train.number,
      name: verifiedIdentity.name ?? train.name,
      description: `${nationalNames.get(stops[0]) ?? stops[0]} → ${nationalNames.get(lastStop) ?? lastStop}`,
      type: train.type ?? 'Train',
      stops,
      aliases: [],
    });
    setIdentitySource('national');
    setSelected(null);
    setSelectedTransit(null);
    setManual(true);
    setTrainQuery(`${train.number} ${train.name}`);
    setServiceNumber(train.number);
    setServiceName(train.name);
    setFromCode(stops[0]);
    setFromName(nationalNames.get(stops[0]) ?? stops[0]);
    setToCode(lastStop);
    setToName(nationalNames.get(lastStop) ?? lastStop);
    setDepTime('');
    setArrTime('');
    setError('');
  };

  const useNationalStation = (code: string, name: string, end: 'from' | 'to') => {
    if (end === 'from') {
      setFromCode(code);
      setFromName(name);
    } else {
      setToCode(code);
      setToName(name);
    }
    setRouteSearched(false);
  };

  const applyNaturalLanguage = () => {
    const text = naturalQuery.trim();
    if (!text) return;
    const result = interpretRailQuery(text);
    const firstTwo = result.stations.slice(0, 2);
    const ambiguousCity = Boolean(firstTwo.length === 2 && firstTwo[0].group && firstTwo[0].group === firstTwo[1].group);
    setNaturalPreview(`Understood: ${result.intent}${result.requestedTime ? `, around ${result.requestedTime}` : ''}. ${result.stations.length ? `Stations: ${result.stations.map((s) => s.id).join(', ')}.` : 'No station pair was assumed.'}${ambiguousCity ? ` ${firstTwo[0].group} has multiple stations; choose the right one instead of accepting a guess.` : ''} Choose a result; nothing is selected silently.`);
    if (result.intent === 'route' && result.stations.length >= 2 && !ambiguousCity) {
      setFromCode(result.stations[0].id);
      setFromName(result.stations[0].station.name);
      setToCode(result.stations[1].id);
      setToName(result.stations[1].station.name);
      setSearchMode('route');
      setRouteSearched(true);
    } else {
      setTrainQuery(result.trainQuery || text);
      setSearchMode('identity');
    }
    if (result.mode === 'metro') setMode('metro');
    else if (result.mode === 'bus') setMode('bus');
    else setMode('train');
  };

  const build = (): { ok: boolean; message?: string; transport?: TransportDetails; title?: string } => {
    const dep = manual ? wallToEpoch(date, depTime, tz).epoch : parseIso(selected?.departure);
    const arr = manual ? wallToEpoch(addDaysLocal(date, arrivalDayOffset), arrTime, tz).epoch : parseIso(selected?.arrival);
    if (manual && !fromName.trim()) return { ok: false, message: 'Enter the boarding station or stop.' };
    if (manual && !toName.trim()) return { ok: false, message: 'Enter the destination.' };
    if (manual && depTime && !dep) return { ok: false, message: 'The departure time is not valid on that date.' };
    if (manual && arrTime && !arr) return { ok: false, message: 'The arrival time is not valid on that date.' };
    if (dep && arr && arr <= dep) return { ok: false, message: 'Arrival must be after departure. Check the arrival day.' };
    if (dep && plan && dep < plan.horizon.start) return { ok: false, message: 'This journey starts before the day boundary. Extend the day start or choose a later service.' };
    if (arr && plan && arr > plan.horizon.end) return { ok: false, message: 'This journey ends after the day boundary. Extend the day end or choose an earlier service.' };
    if (!manual && (!selected || !selected.verified)) return { ok: false, message: 'Choose a service that the provider verified for this date.' };

    const from = { ...(fromCode.trim() ? { code: fromCode.trim().toUpperCase() } : {}), name: fromName.trim() || fromCode.trim().toUpperCase() || 'Boarding station' };
    const to = { ...(toCode.trim() ? { code: toCode.trim().toUpperCase() } : {}), name: toName.trim() || toCode.trim().toUpperCase() || 'Destination' };
    const snapshot = transitSnapshotInfo();
    const clockValue = (value: number) => `${String(Math.floor((value % 1440) / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
    const transitEarliest = selectedTransit ? wallToEpoch(date, clockValue(selectedTransit.departure), tz).epoch : null;
    const transitLatest = selectedTransit?.departureWindowEnd != null
      ? wallToEpoch(addDaysLocal(date, Math.floor(selectedTransit.departureWindowEnd / 1440)), clockValue(selectedTransit.departureWindowEnd), tz).epoch
      : transitEarliest;
    const windowMin = transitEarliest && transitLatest ? Math.round((transitLatest - transitEarliest) / 60000) : 0;
    const transport: TransportDetails = {
      mode,
      from,
      to,
      ...(manualIdentity.number ? { serviceNumber: manualIdentity.number.slice(0, 20) } : {}),
      ...(manualIdentity.name ? { serviceName: manualIdentity.name.slice(0, 120) } : {}),
      ...(manualIdentity.conflict ? { serviceIdentityNote: manualIdentity.conflict } : {}),
      ...(selected?.serviceStartDate ? { serviceStartDate: selected.serviceStartDate } : manual ? { serviceStartDate: date } : {}),
      scheduledDeparture: dep,
      scheduledArrival: arr,
      status: 'scheduled' as TransportStatus,
      ...(platform.trim() ? { platform: platform.trim().slice(0, 20) } : {}),
      reservation: {
        status: reservation,
        ...(pnr.trim() ? { pnr: pnr.trim().slice(0, 20) } : {}),
        ...(coach.trim() ? { coach: coach.trim().slice(0, 10) } : {}),
        ...(seat.trim() ? { seat: seat.trim().slice(0, 12) } : {}),
      },
      provenance: selectedTransit ? 'official-static' : selected ? (meta?.cached ? 'cached-provider' : 'live-provider') : 'manual',
      ...(selected ? {
        provider: selected.provider,
        providerServiceId: selected.id,
        fetchedAt: meta?.fetchedAt ?? Date.now(),
        sourceUrl: selected.sourceUrl,
        scheduleQuality: 'dated-provider' as const,
        scheduleVersion: meta?.provider ?? selected.provider,
        dataRetrievedAt: meta?.fetchedAt ?? Date.now(),
        serviceReference: selected.id,
        attribution: `${selected.provider} dated provider response`,
        stale: false,
      } : {}),
      ...(selectedTransit ? {
        operator: selectedTransit.operator,
        provider: selectedTransit.operator,
        providerServiceId: selectedTransit.id,
        fetchedAt: Date.parse(snapshot.retrievedAt),
        sourceUrl: selectedTransit.source,
        scheduleQuality: selectedTransit.scheduleQuality,
        scheduleVersion: selectedTransit.mode === 'metro' ? snapshot.metro : snapshot.water,
        dataRetrievedAt: Date.parse(snapshot.retrievedAt),
        serviceReference: selectedTransit.id,
        attribution: snapshot.attribution,
        stale: snapshot.stale,
        expectedDepartureEarliest: transitEarliest,
        expectedDepartureLatest: transitLatest,
        expectedArrivalEarliest: arr,
        expectedArrivalLatest: arr !== null ? arr + windowMin * 60000 : null,
        uncertaintyNote: selectedTransit.scheduleQuality === 'official-exact'
          ? 'Official published exact time; operations and weather can still change it.'
          : `Frequency-derived departure. The exact train may leave within a ${windowMin}-minute window; this is not live tracking.`,
      } : {}),
      scheduleQuality: selectedTransit ? selectedTransit.scheduleQuality : selected ? 'dated-provider' : 'manual',
      userModified: manual,
      ...(connectionAssessment ? {
        multimodalFeasibility: connectionAssessment.feasible,
        multimodalUnknownFields: connectionAssessment.unknownFields,
        multimodalReasons: connectionAssessment.reasons,
      } : {}),
      boardingBufferMin: Math.max(0, Math.min(180, Number(buffer) || 0)),
      ...(advanced
        ? {
            ...(transfer.trim() !== '' ? { transferBufferMin: Math.max(0, Math.min(180, Number(transfer) || 0)) } : {}),
            ...(stationExit.trim() !== '' ? { stationExitMin: Math.max(0, Math.min(180, Number(stationExit) || 0)) } : {}),
            ...(walkToDestination.trim() !== '' ? { walkToDestinationMin: Math.max(0, Math.min(180, Number(walkToDestination) || 0)) } : {}),
            ...(roadTransfer.trim() !== '' ? { roadTransferMin: Math.max(0, Math.min(180, Number(roadTransfer) || 0)) } : {}),
            ...(accessibilityBuffer.trim() !== '' ? { accessibilityBufferMin: Math.max(0, Math.min(180, Number(accessibilityBuffer) || 0)) } : {}),
          }
        : noTransferNeeded
          ? { transferBufferMin: 0, stationExitMin: 0, walkToDestinationMin: 0, roadTransferMin: 0, accessibilityBufferMin: 0 }
          : simpleArrivalTotal.trim() !== ''
            ? { transferBufferMin: Math.max(0, Math.min(180, Number(simpleArrivalTotal) || 0)) }
            : {}),
      ...(downstreamIds.length ? { downstreamActivityIds: downstreamIds } : {}),
    };
    const prefix = (selected?.serviceNumber ?? serviceNumber.trim()).trim();
    const title = `${prefix ? `${prefix} ` : ''}${transportModeLabel(mode)}: ${from.name} → ${to.name}`;
    return { ok: true, transport, title };
  };

  const save = async () => {
    const built = build();
    if (!built.ok || !built.transport || !built.title) {
      setError(built.message ?? 'Check the journey details.');
      return;
    }
    if (!plan) {
      setError('Open a day before adding a journey.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const dep = built.transport.scheduledDeparture;
      const arr = built.transport.scheduledArrival;
      const durationMin = dep && arr ? Math.max(1, Math.min(7 * 24 * 60, Math.round((arr - dep) / 60000))) : 60;
      const created = await store.addActivity({
        title: built.title,
        category: 'travel',
        priority: 'important',
        flexibility: 'fixed',
        durationMin,
        minDurationMin: 0,
        scheduled: dep ? { start: dep, end: arr ?? dep + durationMin * 60000 } : null,
        deadline: arr,
        locked: false,
        bufferBeforeMin: built.transport.boardingBufferMin ?? 0,
        bufferAfterMin: built.transport.transferBufferMin ?? 0,
        transport: built.transport,
        transportDownstreamIds: downstreamIds,
        dependencyIds: [],
      });
      if (!created) {
        setError('The journey could not be saved.');
        return;
      }
      for (const id of downstreamIds) {
        const a = plan.activities.find((x) => x.id === id);
        if (!a || a.dependencyIds.includes(created.id)) continue;
        await store.updateActivity({ ...a, dependencyIds: [...a.dependencyIds, created.id].slice(0, 20) }, { allowConflicts: true });
      }
      goBack('/');
    } finally {
      setSaving(false);
    }
  };

  if (!plan) {
    return (
      <div className="screen screen--narrow">
        <h1>{creatingDay ? 'Opening your day…' : 'No day is open'}</h1>
        <p className="muted">{creatingDay ? 'Preparing a local day for this journey.' : 'Open Today before adding a journey.'}</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>Go to Today</button>
      </div>
    );
  }

  return (
    <div className="screen screen--narrow">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Back" onClick={() => goBack('/')}><Icon name="back" /></button>
        <h1>Plan a journey</h1>
      </div>
      <p className="muted">A journey becomes a normal travel activity. You can still edit it, link what comes after it, and use recovery if it changes.</p>

      {capsError ? (
        <div className="banner banner-warn" role="status">
          <div><p className="banner-title">Live travel lookup is unavailable</p><p>{capsError} Manual entry still works.</p></div>
        </div>
      ) : null}

      <fieldset>
        <legend>How are you travelling?</legend>
        <div className="segmented segmented--wrap" role="group" aria-label="Transport mode">
          {MODES.map((m) => {
            const info = caps?.modes.find((x) => x.id === m);
            return (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setSelected(null); setResults([]); setManual(true); }}>
                {transportModeLabel(m)}
                {info && !info.available && !info.manualOnly ? ' · manual' : ''}
              </button>
            );
          })}
        </div>
        {mode !== 'train' ? <p className="field-help">Verified live data is not configured for {transportModeLabel(mode)}. Enter real details yourself; PlanShift will not invent a service or time.</p> : null}
      </fieldset>

      {(mode === 'metro' || mode === 'water-metro') ? (
        <section className="card card-flat stack-sm" aria-labelledby="transit-search-heading">
          <h2 id="transit-search-heading">{mode === 'metro' ? 'Kochi Metro timetable' : 'Kochi Water Metro schedule'}</h2>
          <p className="field-help">
            {mode === 'metro'
              ? 'Official first/last trains and 2026 headways. Exact departure is a headway window, not live tracking.'
              : 'Official published boat departure and arrival times. Weather and operations can change them.'}
          </p>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="transitFrom">Boarding station</label>
              <select id="transitFrom" value={transitFrom} onChange={(event) => { setTransitFrom(event.target.value); setTransitResults([]); }}>
                <option value="">Choose station</option>
                {transitStations(mode).map((station) => <option key={station.id} value={station.id}>{station.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="transitTo">Destination station</label>
              <select id="transitTo" value={transitTo} onChange={(event) => { setTransitTo(event.target.value); setTransitResults([]); }}>
                <option value="">Choose station</option>
                {transitStations(mode).map((station) => <option key={station.id} value={station.id}>{station.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid-2">
            <div className="field"><label htmlFor="transitEarliest">Earliest departure (optional)</label><input id="transitEarliest" type="time" value={transitEarliest} onChange={(event) => setTransitEarliest(event.target.value)} /></div>
            <div className="field align-end"><button type="button" className="btn btn-secondary" onClick={searchTransit}>Find timetable departures</button></div>
          </div>
          {transitError ? <p className="banner banner-warn" role="status">{transitError}</p> : null}
          {transitResults.length > 0 ? (
            <div className="identity-results" aria-live="polite">
              <p className="field-help">{transitResults.length} timetable {transitResults.length === 1 ? 'departure' : 'departures'} — choose one to review, not a confirmed ticket.</p>
              {transitResults.map((departure) => (
                <button key={departure.id} type="button" className="identity-result" onClick={() => chooseTransit(departure)}>
                  <strong>{String(Math.floor(departure.departure / 60)).padStart(2, '0')}:{String(departure.departure % 60).padStart(2, '0')} → {String(Math.floor((departure.arrival % 1440) / 60)).padStart(2, '0')}:{String(departure.arrival % 60).padStart(2, '0')}</strong>
                  <span>{departure.from.name} → {departure.to.name} · {departure.operator}</span>
                  <span className="faint">{departure.serviceClass}. {departure.scheduleQuality === 'official-exact' ? 'Published exact time.' : `Frequency-derived; next departure within about ${Math.max(1, (departure.departureWindowEnd ?? departure.departure + 1) - departure.departure)} minutes.`} {departure.ticket}</span>
                </button>
              ))}
              <p className="transport-freshness">{transitSnapshotInfo().attribution} Source versions {transitSnapshotInfo().metro} / {transitSnapshotInfo().water}; retrieved {transitSnapshotInfo().retrievedAt}. Not live.</p>
            </div>
          ) : null}
          <p className="field-help">Reservation status is separate from service existence. A timetable result never means a seat, ticket or reservation is confirmed.</p>
        </section>
      ) : null}

      {mode === 'train' ? (
        <section className="card card-flat stack-sm" aria-labelledby="train-search-heading">
          <h2 id="train-search-heading">Find your train</h2>
          <p className="field-help">Choose the path that fits what you know. Station codes and exact train names are not required.</p>
          {!configured && caps && !lokoAvailable ? (
            <div className="banner banner-info" role="status">
              <div><p className="banner-title">Live provider schedules are not configured</p><p>Dated train and station identity search still works, and manual journey entry is always available. Times must be confirmed before you rely on them.</p></div>
            </div>
          ) : null}
          {!configured && caps && lokoAvailable ? (
            <div className="banner banner-info" role="status">
              <div><p className="banner-title">RailRadar server key is not configured</p><p>Loko browser-direct lookup is available for lookups you start. PlanShift never proxies or polls it. Manual entry always works.</p></div>
            </div>
          ) : null}
          <div className="card card-flat stack-sm">
            <label htmlFor="naturalJourney">Describe the journey in your own words</label>
            <div className="grid-2">
              <input id="naturalJourney" type="text" value={naturalQuery} onChange={(e) => setNaturalQuery(e.target.value)} placeholder="I need to reach Kottayam from Ernakulam before 6 pm" />
              <button type="button" className="btn btn-secondary" onClick={applyNaturalLanguage}>Interpret description</button>
            </div>
            {naturalPreview ? <p className="field-help" role="status">{naturalPreview}</p> : null}
          </div>
          <div className="search-tabs" role="tablist" aria-label="Train search method">
            <button type="button" role="tab" aria-selected={searchMode === 'identity'} className={searchMode === 'identity' ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary'} onClick={() => setSearchMode('identity')}>I know my train</button>
            <button type="button" role="tab" aria-selected={searchMode === 'route'} className={searchMode === 'route' ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary'} onClick={() => setSearchMode('route')}>Find a train</button>
          </div>

          {searchMode === 'identity' ? (
            <div role="tabpanel" className="stack-sm" aria-label="I know my train">
              <div className="field">
                <label htmlFor="trainIdentity">Train number or name</label>
                <input
                  id="trainIdentity"
                  value={trainQuery}
                  onChange={(event) => { setTrainQuery(event.target.value); setChosenIdentity(null); }}
                  placeholder="12602, Chennai Mail, malbar, mavli, vande"
                  autoComplete="off"
                  aria-describedby="train-identity-help"
                />
                <p id="train-identity-help" className="field-help">A number fragment, common name, Malayalam name, Manglish alias, or a likely typo is accepted. Nothing is chosen silently.</p>
              </div>
              {trainQuery.trim().length >= 2 ? (
                identityMatches.length > 0 ? (
                  <div className="identity-results" aria-live="polite">
                    <p className="field-help">{identityMatches.length === 1 ? '1 identity match' : `${identityMatches.length} identity matches — choose one`}</p>
                    {identityMatches.map((match) => (
                      <button
                        key={match.service.number}
                        type="button"
                        className="identity-result"
                        aria-pressed={chosenIdentity?.number === match.service.number}
                        onClick={() => chooseIdentity(match.service)}
                      >
                        <strong>{match.service.number} · {match.service.name}</strong>
                        <span>{match.service.description}</span>
                        <span className="faint">{match.reason}. Route identity only; times still need confirmation.</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="banner banner-info" role="status">
                    <div><p className="banner-title">No indexed train identity matches</p><p>This is not proof that the train does not exist. Try a number fragment, another spelling, or enter the journey manually below.</p></div>
                  </div>
                )
              ) : null}
              {(configured || lokoAvailable) ? (
                <div className="identity-results" aria-live="polite">
                  <p className="field-help">
                    {remoteIdentityLoading
                      ? 'Checking the provider index…'
                      : remoteIdentities.length > 0
                        ? `${remoteIdentities.length} provider identities — choose one`
                        : 'Provider identity index'}
                  </p>
                  {remoteIdentityError ? <p className="banner banner-warn" role="status">{remoteIdentityError} Manual entry still works.</p> : null}
                  {remoteIdentities.map((identity) => (
                    <button key={`provider-${identity.number}`} type="button" className="identity-result" onClick={() => void chooseProviderIdentity(identity)}>
                      <strong>{trainIdentityLabel(identity.number, identity.name)}</strong>
                      <span>{identity.source?.name ?? 'Origin'} → {identity.destination?.name ?? 'Destination'}{identity.type ? ` · ${identity.type}` : ''}</span>
                      <span className="faint">{identity.provider === 'loko' || !configured ? 'Loko browser-direct identity. ' : 'RailRadar provider identity. '}The dated route is loaded before any times can be used.</span>
                    </button>
                  ))}
                  {remoteIdentityMeta ? <p className="transport-freshness">{remoteIdentityMeta.cached ? 'Cached provider identity index. ' : 'Fresh provider identity index. '}Updated {formatTime(remoteIdentityMeta.fetchedAt, tz)}.</p> : null}
                </div>
              ) : null}
              <details className="card card-flat" onToggle={(event) => { if ((event.target as HTMLDetailsElement).open) openNationalIndex(); }}>
                <summary>Search the national identity index — 8,990 stations and 5,208 trains</summary>
                <div className="stack-sm">
                  <p className="field-help">CC0 DataMeet snapshot gathered in 2016. This is historical identity and route evidence, not proof that a train runs today.</p>
                  {nationalStatus === 'loading' ? <p role="status">Loading the compressed national index…</p> : null}
                  {nationalError ? <p className="banner banner-warn" role="status">{nationalError}</p> : null}
                  {nationalStatus === 'ready' ? (
                    <>
                      <label htmlFor="nationalQuery">Any Indian station, station code or train</label>
                      <input id="nationalQuery" type="text" value={nationalQuery} onChange={(e) => setNationalQuery(e.target.value)} placeholder="Kollam, QLN, 12625" autoComplete="off" />
                      {nationalStations.length > 0 ? (
                        <div className="identity-results" aria-live="polite">
                          <p className="field-help">Stations</p>
                          {nationalStations.map((station) => (
                            <div key={station.code} className="identity-result">
                              <strong>{station.code} · {station.name}</strong>
                              <span>{station.state ?? 'State not recorded'}{station.zone ? ` · ${station.zone}` : ''}{station.lat !== null ? ` · ${station.lat.toFixed(3)}, ${station.lon?.toFixed(3)}` : ' · no coordinates'}</span>
                              <span className="btn-row">
                                <button type="button" className="btn btn-sm btn-secondary" onClick={() => useNationalStation(station.code, station.name, 'from')}>Use as from</button>
                                <button type="button" className="btn btn-sm btn-secondary" onClick={() => useNationalStation(station.code, station.name, 'to')}>Use as to</button>
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {nationalTrains.length > 0 ? (
                        <div className="identity-results" aria-live="polite">
                          <p className="field-help">Train identities</p>
                          {nationalTrains.map((train) => (
                            <button key={train.number} type="button" className="identity-result" onClick={() => chooseNationalTrain(train)}>
                              <strong>{trainIdentityLabel(train.number, train.name)}</strong>
                              <span>{nationalNames.get(train.from ?? '') ?? train.from ?? 'Origin'} → {nationalNames.get(train.to ?? '') ?? train.to ?? 'Destination'} · {train.route.length} route stops</span>
                              <span className="faint">Historical route identity. Times are not a current timetable.</span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </details>
            </div>
          ) : (
            <div role="tabpanel" className="stack-sm" aria-label="Find a train">
              <div className="grid-2">
                <StationPicker
                  label="From station or city"
                  value={fromName}
                  placeholder="Kochi, Calicut, Kasaragod"
                  onChange={(value) => { setFromName(value); setFromCode(''); setRouteSearched(false); }}
                  onSelect={(match) => { setFromCode(match.id); setFromName(match.station.name); setRouteSearched(false); }}
                />
                <StationPicker
                  label="To station or city"
                  value={toName}
                  placeholder="Kozhikode, Trivandrum, ERS"
                  onChange={(value) => { setToName(value); setToCode(''); setRouteSearched(false); }}
                  onSelect={(match) => { setToCode(match.id); setToName(match.station.name); setRouteSearched(false); }}
                />
              </div>
              <div className="grid-2">
                <div className="field"><label htmlFor="journeyDate">Boarding date</label><input id="journeyDate" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
                <div className="field align-end"><button type="button" className="btn btn-secondary" onClick={() => { setRouteSearched(true); setChosenIdentity(null); setError(''); }}>Find indexed trains</button></div>
              </div>
              <p className="field-help">Boarding date is the date at your station, not necessarily the date the train left its origin. PlanShift keeps both. Route results check station order and exclude reverse-direction identities.</p>
              {routeSearched && (!fromCode || !toCode) ? <p className="banner banner-warn" role="status">Choose a station from the suggestions for both ends. If a city has more than one station, PlanShift shows each one instead of guessing.</p> : null}
              {routeMatches.length > 0 ? (
                <div className="identity-results" aria-live="polite">
                  <p className="field-help">{routeMatches.length} indexed route {routeMatches.length === 1 ? 'identity' : 'identities'} in the requested direction</p>
                  {routeMatches.map((match) => (
                    <button key={match.service.number} type="button" className="identity-result" aria-pressed={chosenIdentity?.number === match.service.number} onClick={() => chooseIdentity(match.service, fromCode, toCode)}>
                      <strong>{match.service.number} · {match.service.name}</strong>
                      <span>{serviceDirectionLabel(match.service, fromCode, toCode)}</span>
                      <span className="faint">{match.direction === 'valid' ? 'Station order checked in this direction. ' : 'Route order could not be fully checked. '}Identity only; times still need confirmation.</span>
                    </button>
                  ))}
                </div>
              ) : routeSearched && fromCode && toCode ? (
                <div className="banner banner-info" role="status">
                  <div><p className="banner-title">No indexed identity route for this pair</p><p>This limited route index does not prove that no train runs. Check the official railway source or enter the journey manually.</p></div>
                </div>
              ) : null}
            </div>
          )}

          {chosenIdentity ? (
            <div className="card card-flat stack-sm">
              <p className="transport-freshness">
                Chosen identity: {trainIdentityLabel(chosenIdentity.number, chosenIdentity.name, ' ')}.{' '}
                {identitySource === 'provider'
                  ? `${identityProvider === 'loko' ? 'Loko' : 'RailRadar'} identity and dated schedule loaded; confirm times and ticket status before travel.`
                  : identitySource === 'national'
                    ? 'National historical identity loaded. Its 2016 route proves neither current operation nor a current timetable.'
                    : `Dated route index ${RAIL_CATALOG.version}, retrieved ${RAIL_CATALOG.retrievedAt}. Not a timetable.`}
              </p>
              <div className="grid-2">
                <div className="field"><label htmlFor="identityFrom">Boarding station on this route</label><select id="identityFrom" value={fromCode} onChange={(event) => { const code = event.target.value; setFromCode(code); setFromName(displayStationName(code)); if (chosenIdentity.stops.indexOf(toCode) <= chosenIdentity.stops.indexOf(code)) { const next = chosenIdentity.stops.slice(chosenIdentity.stops.indexOf(code) + 1).find((stop) => Boolean(stationForCode(stop)) || nationalNames.has(stop)) ?? ''; setToCode(next); setToName(displayStationName(next)); } }}>{knownStops.map((code) => <option key={code} value={code}>{displayStationName(code)}</option>)}</select></div>
                <div className="field"><label htmlFor="identityTo">Destination after boarding</label><select id="identityTo" value={toCode} onChange={(event) => { const code = event.target.value; setToCode(code); setToName(displayStationName(code)); }}>{destinationStops.map((code) => <option key={code} value={code}>{displayStationName(code)}</option>)}</select></div>
              </div>
              <button type="button" className="btn btn-secondary" onClick={useIdentityDetails}>Use this identity and enter times</button>
            </div>
          ) : null}

          <details className="card card-flat">
            <summary>Check provider schedules</summary>
            <div className="stack-sm">
              {!configured && caps ? <p className="field-help">A live provider key is not configured here. This control stays disabled; manual entry below remains available.</p> : null}
              <div className="grid-2">
                <div className="field"><label htmlFor="fromCode">Boarding station code</label><input id="fromCode" value={fromCode} maxLength={10} onChange={(e) => setFromCode(e.target.value.toUpperCase())} placeholder="ERS" autoComplete="off" /></div>
                <div className="field"><label htmlFor="toCode">Destination station code</label><input id="toCode" value={toCode} maxLength={10} onChange={(e) => setToCode(e.target.value.toUpperCase())} placeholder="KTYM" autoComplete="off" /></div>
              </div>
                <button type="button" className="btn btn-secondary" disabled={searching || (!configured && !lokoAvailable)} onClick={() => void search()}>{searching ? 'Searching…' : configured ? 'Check provider schedules' : 'Check dated Loko schedules'}</button>
              {attribution ? <p className="faint">Data: <a href={attribution.url} target="_blank" rel="noreferrer">{attribution.name}</a>. {attribution.note}</p> : null}
              {!configured && lokoAvailable ? <p className="faint">Data: <a href="https://loko.devh.in" target="_blank" rel="noreferrer">Loko</a>, called directly by this browser only after you press the button. No server proxy or background polling.</p> : null}
              {meta ? <p className={`transport-freshness ${meta.cached ? 'is-stale' : ''}`}>{meta.cached ? 'Cached provider result — not live. ' : 'Fresh provider result. '}Updated {formatTime(meta.fetchedAt, tz)}.</p> : null}
              {excludedRouteCount > 0 ? <p className="banner banner-warn" role="status">{excludedRouteCount} provider result(s) were excluded because the returned segment did not board at {fromCode.toUpperCase()} and reach {toCode.toUpperCase()}. They are not shown as direct options.</p> : null}
              {results.length > 0 ? (
                <div className="stack-sm" aria-live="polite">
                  {results.map((t) => (
                    <button key={t.id} type="button" className={`upcoming-row journey-result ${selected?.id === t.id ? 'is-selected' : ''}`} onClick={() => choose(t)} aria-pressed={selected?.id === t.id}>
                      <span className="upcoming-time">{t.departure ? formatTime(parseIso(t.departure)!, tz) : '—'}</span>
                      <span className="upcoming-title"><strong>{trainIdentityLabel(t.serviceNumber, t.serviceName, ' ')}</strong><span className="field-help" style={{ display: 'block' }}>{t.from.name} → {t.to.name} · arrives {t.arrival ? formatTime(parseIso(t.arrival)!, tz) : 'unknown'} · {t.feasible ? 'feasible' : t.reasons?.[0]}</span></span>
                      <span className="faint">{t.durationMin ? formatDuration(t.durationMin) : ''}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </details>
          <p className="faint">Identity source: {RAIL_CATALOG.source.name} ({RAIL_CATALOG.source.url}), {RAIL_CATALOG.retrievedAt}. {RAIL_CATALOG.source.note}</p>
        </section>
      ) : null}

      <section className="card card-flat stack-sm" aria-labelledby="journey-details-heading">
        <h2 id="journey-details-heading">{selected ? 'Selected service' : 'Journey details'}</h2>
        {selected ? (
          <p className="transport-freshness">Provider verified for {selected.boardingDate}; service started {selected.serviceStartDate}. <button type="button" className="link-btn" onClick={() => { setSelected(null); setManual(true); }}>Enter manually instead</button></p>
        ) : null}
        {selectedTransit ? (
          <div className="banner banner-info" role="status">
            <div>
              <p className="banner-title">{selectedTransit.operator} · {selectedTransit.scheduleQuality === 'official-exact' ? 'published exact time' : 'frequency-derived window'}</p>
              <p>{selectedTransit.notes[0]} {selectedTransit.scheduleQuality === 'official-frequency-derived' ? `The departure window ends about ${Math.max(1, (selectedTransit.departureWindowEnd ?? selectedTransit.departure + 1) - selectedTransit.departure)} minutes after the first possible train.` : ''} Not live tracking.</p>
            </div>
          </div>
        ) : null}
        <div className="grid-2">
          <div className="field"><label htmlFor="fromName">Boarding station / stop</label><input id="fromName" value={fromName} maxLength={120} onChange={(e) => setFromName(e.target.value)} placeholder="Ernakulam Junction" /></div>
          <div className="field"><label htmlFor="toName">Destination</label><input id="toName" value={toName} maxLength={120} onChange={(e) => setToName(e.target.value)} placeholder="Kottayam" /></div>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="serviceNumber">Service number (optional)</label>
            <input id="serviceNumber" value={serviceNumber} maxLength={20} onChange={(e) => { setServiceNumber(e.target.value); setChosenIdentity(null); if (selected && e.target.value.trim() !== selected.serviceNumber) { setSelected(null); setManual(true); } }} placeholder="12625" />
          </div>
          <div className="field">
            <label htmlFor="serviceName">Service name (optional)</label>
            <input id="serviceName" value={serviceName} maxLength={120} onChange={(e) => { setServiceName(e.target.value); setChosenIdentity(null); }} />
          </div>
        </div>
        {manualIdentity.verified && manualIdentity.number ? (
          <p className="field-help" role="status">Verified identity: {manualIdentity.number} · {manualIdentity.name}. Exact numbers use the current catalog name.</p>
        ) : null}
        {manualIdentity.conflict ? <p className="banner banner-warn" role="status">{manualIdentity.conflict}</p> : null}
        {manual ? (
          <>
            <div className="grid-2">
              <div className="field"><label htmlFor="depTime">Scheduled departure</label><input id="depTime" type="time" value={depTime} onChange={(e) => setDepTime(e.target.value)} /></div>
              <div className="field"><label htmlFor="arrTime">Scheduled arrival</label><input id="arrTime" type="time" value={arrTime} onChange={(e) => setArrTime(e.target.value)} /></div>
            </div>
            <div className="grid-2">
              <div className="field"><label htmlFor="arrOffset">Arrival day</label><select id="arrOffset" value={arrivalDayOffset} onChange={(e) => setArrivalDayOffset(Number(e.target.value))}><option value={0}>Same day</option><option value={1}>Next day</option><option value={2}>Two days later</option><option value={3}>Three days later</option></select></div>
              <div className="field"><label htmlFor="platform">Platform (optional)</label><input id="platform" value={platform} maxLength={20} onChange={(e) => setPlatform(e.target.value)} /></div>
            </div>
          </>
        ) : null}
        {horizonIssue ? (
          <div className="banner banner-warn" role="status">
            <div className="stack-sm">
              <p className="banner-title">This journey crosses your day boundary</p>
              <p>{horizonIssue.text} Extend the day explicitly, or change the journey time. Your inputs stay as they are.</p>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => void store.extendDayHorizon(horizonIssue.edge, horizonIssue.suggested)}
                >
                  Extend day {horizonIssue.edge} to {formatTime(horizonIssue.suggested, tz)}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setError('')}>
                  Keep the current day
                </button>
              </div>
            </div>
          </div>
        ) : null}
        <div className="grid-2">
          <div className="field"><label htmlFor="reservation">Reservation</label><select id="reservation" value={reservation} onChange={(e) => setReservation(e.target.value as ReservationStatus)}>{RESERVATIONS.map((r) => <option key={r} value={r}>{r.replace('-', ' ')}</option>)}</select></div>
          <div className="field"><label htmlFor="pnr">PNR (optional)</label><input id="pnr" value={pnr} maxLength={20} onChange={(e) => setPnr(e.target.value)} inputMode="numeric" /></div>
        </div>
        <div className="grid-2">
          <div className="field"><label htmlFor="coach">Coach (optional)</label><input id="coach" value={coach} maxLength={10} onChange={(e) => setCoach(e.target.value)} /></div>
          <div className="field"><label htmlFor="seat">Seat (optional)</label><input id="seat" value={seat} maxLength={12} onChange={(e) => setSeat(e.target.value)} /></div>
        </div>
        <div className={advanced ? 'grid-2' : 'field'}>
          <div className="field"><label htmlFor="boardingBuffer">Boarding buffer (min)</label><input id="boardingBuffer" type="number" min={0} max={180} value={buffer} onChange={(e) => setBuffer(e.target.value)} /><span className="field-help">Time you want at the station before departure.</span></div>
          {advanced ? <div className="field"><label htmlFor="transferBuffer">Personal buffer after arrival (min)</label><input id="transferBuffer" type="number" min={0} max={180} value={transfer} onChange={(e) => setTransfer(e.target.value)} /><span className="field-help">Extra time beyond the detailed breakdown below.</span></div> : null}
        </div>
        {advanced ? (
            <fieldset>
              <legend>Detailed arrival breakdown</legend>
              <p className="field-help">Enter the time after the train reaches the platform. Leave a field blank if you do not know; PlanShift will treat the final destination as uncertain rather than assume it is reachable. Enter 0 only when you mean no time is needed.</p>
              <div className="grid-2">
                <div className="field"><label htmlFor="stationExit">Station exit (min)</label><input id="stationExit" type="number" min={0} max={180} value={stationExit} onChange={(e) => setStationExit(e.target.value)} /></div>
                <div className="field"><label htmlFor="walkToDestination">Walking to destination (min)</label><input id="walkToDestination" type="number" min={0} max={180} value={walkToDestination} onChange={(e) => setWalkToDestination(e.target.value)} /></div>
                <div className="field"><label htmlFor="roadTransfer">Road transfer (min)</label><input id="roadTransfer" type="number" min={0} max={180} value={roadTransfer} onChange={(e) => setRoadTransfer(e.target.value)} /></div>
                <div className="field"><label htmlFor="accessibilityBuffer">Accessibility / mobility buffer (min)</label><input id="accessibilityBuffer" type="number" min={0} max={180} value={accessibilityBuffer} onChange={(e) => setAccessibilityBuffer(e.target.value)} /></div>
              </div>
            </fieldset>
        ) : (
          <fieldset>
            <legend>Getting from the station to your destination</legend>
            <p className="field-help">One number is enough. Include leaving the station, walking, any road transfer and extra time you need.</p>
            <div className="field">
              <label htmlFor="simpleArrivalTotal">Total time from station to final destination (min)</label>
              <input id="simpleArrivalTotal" type="number" min={0} max={180} disabled={noTransferNeeded} value={simpleArrivalTotal} onChange={(e) => setSimpleArrivalTotal(e.target.value)} />
              <span className="field-help">Leave blank if you do not know. PlanShift will not guess.</span>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={noTransferNeeded}
                onChange={(e) => {
                  setNoTransferNeeded(e.target.checked);
                  if (e.target.checked) setSimpleArrivalTotal('');
                }}
              />
              <span>No transfer needed — the station is my final destination.</span>
            </label>
          </fieldset>
        )}
        {others.length > 0 ? (
          <fieldset>
            <legend>What comes after this journey?</legend>
            <p className="field-help">These become linked downstream commitments. A fixed one will not be moved automatically.</p>
            <div className="stack-sm">
              {others.map((a) => (
                <label key={a.id} className="checkbox">
                  <input type="checkbox" checked={downstreamIds.includes(a.id)} onChange={(e) => setDownstreamIds(e.target.checked ? [...downstreamIds, a.id] : downstreamIds.filter((id) => id !== a.id))} />
                  <span>{a.title}{a.scheduled ? <span className="faint"> · {formatTime(a.scheduled.start, tz)}</span> : null}{a.flexibility === 'fixed' ? ' · fixed' : ''}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        {connectionAssessment ? (
          <div className={`banner ${connectionAssessment.feasible === 'feasible' ? 'banner-info' : 'banner-warn'}`} role="status">
            <div>
              <p className="banner-title">Connection check: {connectionAssessment.feasible}</p>
              <p>{connectionAssessment.reasons.join(' ')}</p>
              {connectionAssessment.unknownFields.length > 0 ? <p className="faint">Unknown, not assumed zero: {connectionAssessment.unknownFields.join(', ')}. This uncertainty is saved with the journey.</p> : null}
            </div>
          </div>
        ) : null}
      </section>

      {error ? <div className="banner banner-danger" role="alert"><div><p className="banner-title">Journey not saved yet</p><p>{error}</p></div></div> : null}

      <div className="sheet-actions">
        <button type="button" className="btn btn-secondary" onClick={() => goBack('/')}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={saving || app.busy} onClick={() => void save()}>{saving ? 'Saving…' : 'Add journey to today'}</button>
      </div>
    </div>
  );
}
