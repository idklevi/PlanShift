import { useEffect, useMemo, useState } from 'react';
import { goBack, navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { Icon } from '../components/Icon';
import { addDaysLocal, formatDuration, formatTime, wallToEpoch } from '../domain/time';
import { transportModeLabel } from '../domain/transport';
import type { ReservationStatus, TransportDetails, TransportMode, TransportStatus } from '../domain/schemas';
import {
  fetchTransportCapabilities,
  searchTrainJourneys,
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
  const [caps, setCaps] = useState<TransportCapabilities | null>(null);
  const [capsError, setCapsError] = useState('');
  const [mode, setMode] = useState<TransportMode>('train');
  const [fromCode, setFromCode] = useState('');
  const [fromName, setFromName] = useState('');
  const [toCode, setToCode] = useState('');
  const [toName, setToName] = useState('');
  const [date, setDate] = useState(plan?.localDate ?? new Date().toISOString().slice(0, 10));
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<TrainService[]>([]);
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
  const [downstreamIds, setDownstreamIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [creatingDay, setCreatingDay] = useState(!plan);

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
    fetchTransportCapabilities()
      .then((c) => live && setCaps(c))
      .catch((err: Error) => live && setCapsError(err.message));
    return () => {
      live = false;
    };
  }, []);

  const configured = Boolean(caps?.transportEnabled && caps.providers.some((p) => p.id === 'railradar' && p.configured));
  const attribution = caps?.providers.find((p) => p.id === 'railradar')?.attribution;
  const others = useMemo(() => plan?.activities.filter((a) => !a.transport) ?? [], [plan]);

  const search = async () => {
    setError('');
    setResults([]);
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
      const res = await searchTrainJourneys({ from: fromCode.toUpperCase(), to: toCode.toUpperCase(), date });
      setResults(res.trains);
      setMeta(res.meta);
      setDegraded(res.degraded);
      if (res.trains.length === 0) setError('No direct service was returned for this date. Try another station pair, or enter the journey manually.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed. You can still enter the journey manually.');
    } finally {
      setSearching(false);
    }
  };

  const choose = (t: TrainService) => {
    setSelected(t);
    setManual(false);
    setFromCode(t.from.code ?? fromCode);
    setFromName(t.from.name);
    setToCode(t.to.code ?? toCode);
    setToName(t.to.name);
    setServiceNumber(t.serviceNumber);
    setServiceName(t.serviceName);
    setError('');
  };

  const build = (): { ok: boolean; message?: string; transport?: TransportDetails; title?: string } => {
    const dep = manual ? wallToEpoch(date, depTime, tz).epoch : parseIso(selected?.departure);
    const arr = manual ? wallToEpoch(addDaysLocal(date, arrivalDayOffset), arrTime, tz).epoch : parseIso(selected?.arrival);
    if (manual && !fromName.trim()) return { ok: false, message: 'Enter the boarding station or stop.' };
    if (manual && !toName.trim()) return { ok: false, message: 'Enter the destination.' };
    if (manual && depTime && !dep) return { ok: false, message: 'The departure time is not valid on that date.' };
    if (manual && arrTime && !arr) return { ok: false, message: 'The arrival time is not valid on that date.' };
    if (dep && arr && arr <= dep) return { ok: false, message: 'Arrival must be after departure. Check the arrival day.' };
    if (!manual && (!selected || !selected.verified)) return { ok: false, message: 'Choose a service that the provider verified for this date.' };

    const from = { ...(fromCode.trim() ? { code: fromCode.trim().toUpperCase() } : {}), name: fromName.trim() || fromCode.trim().toUpperCase() || 'Boarding station' };
    const to = { ...(toCode.trim() ? { code: toCode.trim().toUpperCase() } : {}), name: toName.trim() || toCode.trim().toUpperCase() || 'Destination' };
    const transport: TransportDetails = {
      mode,
      from,
      to,
      ...(serviceNumber.trim() ? { serviceNumber: serviceNumber.trim().slice(0, 20) } : {}),
      ...(serviceName.trim() ? { serviceName: serviceName.trim().slice(0, 120) } : {}),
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
      provenance: selected ? 'live-provider' : 'manual',
      ...(selected ? { provider: 'railradar', providerServiceId: selected.id, fetchedAt: meta?.fetchedAt ?? Date.now(), sourceUrl: selected.sourceUrl } : {}),
      boardingBufferMin: Math.max(0, Math.min(180, Number(buffer) || 0)),
      transferBufferMin: Math.max(0, Math.min(180, Number(transfer) || 0)),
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

      {mode === 'train' ? (
        <section className="card card-flat stack-sm" aria-labelledby="train-search-heading">
          <h2 id="train-search-heading">Search Indian Railways</h2>
          {!configured && caps ? (
            <div className="banner banner-info" role="status">
              <div>
                <p className="banner-title">Live train search is not configured here</p>
                <p>You can enter the train number and times manually. Do not rely on remembered schedules; check the official source.</p>
              </div>
            </div>
          ) : null}
          <div className="grid-2">
            <div className="field"><label htmlFor="fromCode">From station code</label><input id="fromCode" value={fromCode} maxLength={10} onChange={(e) => setFromCode(e.target.value.toUpperCase())} placeholder="ERS" autoComplete="off" /></div>
            <div className="field"><label htmlFor="toCode">To station code</label><input id="toCode" value={toCode} maxLength={10} onChange={(e) => setToCode(e.target.value.toUpperCase())} placeholder="KTYM" autoComplete="off" /></div>
          </div>
          <div className="grid-2">
            <div className="field"><label htmlFor="journeyDate">Boarding date</label><input id="journeyDate" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="field align-end"><button type="button" className="btn btn-secondary" disabled={searching || !configured} onClick={() => void search()}>{searching ? 'Searching…' : 'Search trains'}</button></div>
          </div>
          <p className="field-help">Boarding date is the date at your station, not necessarily the date the train left its origin. PlanShift keeps both.</p>
          {attribution ? <p className="faint">Data: <a href={attribution.url} target="_blank" rel="noreferrer">{attribution.name}</a>. {attribution.note}</p> : null}
          {meta ? <p className={`transport-freshness ${degraded ? 'is-stale' : ''}`}>{degraded ? 'Showing saved search results — not live. ' : meta.cached ? 'Cached provider result. ' : 'Fresh provider result. '}Updated {formatTime(meta.fetchedAt, tz)}.</p> : null}
          {results.length > 0 ? (
            <div className="stack-sm" aria-live="polite">
              {results.map((t) => (
                <button key={t.id} type="button" className={`upcoming-row journey-result ${selected?.id === t.id ? 'is-selected' : ''}`} onClick={() => choose(t)} aria-pressed={selected?.id === t.id}>
                  <span className="upcoming-time">{t.departure ? formatTime(parseIso(t.departure)!, tz) : '—'}</span>
                  <span className="upcoming-title"><strong>{t.serviceNumber} {t.serviceName}</strong><span className="field-help" style={{ display: 'block' }}>{t.from.name} → {t.to.name} · arrives {t.arrival ? formatTime(parseIso(t.arrival)!, tz) : 'unknown'} · {t.feasible ? 'feasible' : t.reasons?.[0]}</span></span>
                  <span className="faint">{t.durationMin ? formatDuration(t.durationMin) : ''}</span>
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="card card-flat stack-sm" aria-labelledby="journey-details-heading">
        <h2 id="journey-details-heading">{selected ? 'Selected service' : 'Journey details'}</h2>
        {selected ? (
          <p className="transport-freshness">Provider verified for {selected.boardingDate}; service started {selected.serviceStartDate}. <button type="button" className="link-btn" onClick={() => { setSelected(null); setManual(true); }}>Enter manually instead</button></p>
        ) : null}
        <div className="grid-2">
          <div className="field"><label htmlFor="fromName">Boarding station / stop</label><input id="fromName" value={fromName} maxLength={120} onChange={(e) => setFromName(e.target.value)} placeholder="Ernakulam Junction" /></div>
          <div className="field"><label htmlFor="toName">Destination</label><input id="toName" value={toName} maxLength={120} onChange={(e) => setToName(e.target.value)} placeholder="Kottayam" /></div>
        </div>
        <div className="grid-2">
          <div className="field"><label htmlFor="serviceNumber">Service number (optional)</label><input id="serviceNumber" value={serviceNumber} maxLength={20} onChange={(e) => setServiceNumber(e.target.value)} placeholder="12625" /></div>
          <div className="field"><label htmlFor="serviceName">Service name (optional)</label><input id="serviceName" value={serviceName} maxLength={120} onChange={(e) => setServiceName(e.target.value)} /></div>
        </div>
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
        <div className="grid-2">
          <div className="field"><label htmlFor="reservation">Reservation</label><select id="reservation" value={reservation} onChange={(e) => setReservation(e.target.value as ReservationStatus)}>{RESERVATIONS.map((r) => <option key={r} value={r}>{r.replace('-', ' ')}</option>)}</select></div>
          <div className="field"><label htmlFor="pnr">PNR (optional)</label><input id="pnr" value={pnr} maxLength={20} onChange={(e) => setPnr(e.target.value)} inputMode="numeric" /></div>
        </div>
        <div className="grid-2">
          <div className="field"><label htmlFor="coach">Coach (optional)</label><input id="coach" value={coach} maxLength={10} onChange={(e) => setCoach(e.target.value)} /></div>
          <div className="field"><label htmlFor="seat">Seat (optional)</label><input id="seat" value={seat} maxLength={12} onChange={(e) => setSeat(e.target.value)} /></div>
        </div>
        <div className="grid-2">
          <div className="field"><label htmlFor="boardingBuffer">Boarding buffer (min)</label><input id="boardingBuffer" type="number" min={0} max={180} value={buffer} onChange={(e) => setBuffer(e.target.value)} /></div>
          <div className="field"><label htmlFor="transferBuffer">Transfer buffer after arrival (min)</label><input id="transferBuffer" type="number" min={0} max={180} value={transfer} onChange={(e) => setTransfer(e.target.value)} /></div>
        </div>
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
      </section>

      {error ? <div className="banner banner-danger" role="alert"><div><p className="banner-title">Journey not saved yet</p><p>{error}</p></div></div> : null}

      <div className="sheet-actions">
        <button type="button" className="btn btn-secondary" onClick={() => goBack('/')}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={saving || app.busy} onClick={() => void save()}>{saving ? 'Saving…' : 'Add journey to today'}</button>
      </div>
    </div>
  );
}
