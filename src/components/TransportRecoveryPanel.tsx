import { useEffect, useRef, useState } from 'react';
import { navigate } from '../app/router';
import { store } from '../app/store';
import { formatTime } from '../domain/time';
import { transportModeLabel } from '../domain/transport';
import { trainIdentityLabel } from '../domain/trainIdentity';
import { assessRailCandidates, type RailCandidateAssessment } from '../domain/railCandidates';
import { assessMultimodal, type MultimodalLeg } from '../domain/transit';
import type { Activity, Plan } from '../domain/schemas';
import type { TrainService, TransportMeta } from '../integrations/transport';
import { getRailProviderState, searchRailReplacements, type RailProviderState } from '../integrations/providerManager';
import { sampleRailAlternatives } from '../data/seed';
import { usePlanNow } from '../hooks/usePlanNow';

function epoch(value: string | null): number | null {
  if (!value) return null;
  const n = Date.parse(value);
  return Number.isNaN(n) ? null : n;
}

function assessmentClass(assessment: RailCandidateAssessment): string {
  if (assessment.outcome === 'appears-feasible') return 'is-good';
  if (assessment.outcome === 'conditionally-feasible') return 'is-warn';
  return 'is-stale';
}

function demoMeta(): TransportMeta {
  return {
    provider: 'PlanShift example',
    fetchedAt: Date.now(),
    cached: false,
    dataKind: 'schedule',
    quality: 'schedule',
    demo: true,
    uncertainty: 'Preloaded example timetable; no live provider lookup was made.',
  };
}

export function TransportRecoveryPanel({
  plan,
  activity,
  kind,
}: {
  plan: Plan;
  activity: Activity;
  kind?: 'missed' | 'delay' | 'cancelled';
}) {
  const t = activity.transport;
  const now = usePlanNow();
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alternatives, setAlternatives] = useState<TrainService[]>([]);
  const [meta, setMeta] = useState<TransportMeta | null>(null);
  const [providerState, setProviderState] = useState<RailProviderState | null>(null);
  const [error, setError] = useState('');
  const [applying, setApplying] = useState('');
  const [notice, setNotice] = useState('');
  const autoStarted = useRef(false);

  const downstream = plan.activities.filter((a) => a.id !== activity.id && (a.dependencyIds.includes(activity.id) || (t?.downstreamActivityIds ?? []).includes(a.id)));
  const earliest = downstream
    .map((a) => a.scheduled?.start ?? null)
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b)[0] ?? null;
  const stationExitMin = t?.stationExitMin ?? null;
  const walkToDestinationMin = t?.walkToDestinationMin ?? null;
  const roadTransferMin = t?.roadTransferMin ?? null;
  const accessibilityBufferMin = t?.accessibilityBufferMin ?? null;
  const userBufferMin = t?.transferBufferMin ?? null;
  const breakdownComplete = stationExitMin !== null && walkToDestinationMin !== null && roadTransferMin !== null;
  const knownArrivalMinutes = (stationExitMin ?? 0) + (walkToDestinationMin ?? 0) + (roadTransferMin ?? 0) + (accessibilityBufferMin ?? 0);
  const arrivalChainTotalMin = breakdownComplete
    ? knownArrivalMinutes
    : userBufferMin !== null && userBufferMin > 0
      ? Math.max(userBufferMin, knownArrivalMinutes)
      : null;
  const arrivalChain = {
    stationExitMin,
    walkToDestinationMin,
    roadTransferMin,
    accessibilityBufferMin,
    userBufferMin,
    totalMin: arrivalChainTotalMin,
    breakdownUnknown: !breakdownComplete,
  };
  const finalDestinationDeadline = earliest;
  const stationDeadline = earliest === null ? activity.deadline : null;
  const mustArriveBy = finalDestinationDeadline ?? stationDeadline;
  const deadlineBasis: 'final-destination' | 'station' = finalDestinationDeadline !== null ? 'final-destination' : 'station';
  const boardingDate = plan.localDate;
  const isOfflineDemo = plan.demoScenario === 'train-missed-preloaded';

  useEffect(() => {
    void getRailProviderState().then(setProviderState);
  }, []);

  const search = async (reason: 'button' | 'missed' = 'button') => {
    if (!t?.from.code || !t.to.code) {
      setError('This journey does not have station codes, so a provider search is not possible. Edit the journey or check the official enquiry link.');
      return;
    }
    setLoading(true);
    setError('');
    setNotice('');
    const preloaded = sampleRailAlternatives(plan);
    try {
      const state = providerState ?? await getRailProviderState();
      setProviderState(state);
      const res = await searchRailReplacements({
        from: t.from.code,
        to: t.to.code,
        date: boardingDate,
        mustArriveBy,
        boardingBufferMin: t.boardingBufferMin ?? 30,
      }, state);
      setAlternatives(res.trains.length === 0 && preloaded.length > 0 ? preloaded : res.trains);
      setMeta(res.trains.length === 0 && preloaded.length > 0 ? demoMeta() : res.meta);
      setSearched(true);
      if (res.trains.length === 0) {
        setNotice(preloaded.length > 0
          ? 'No live replacement was returned. Showing the preloaded example timetable so you can still review the recovery flow.'
          : reason === 'missed'
            ? 'No dated direct replacement was returned for today. Keep the rest of the day unchanged, try another boarding station, or use the official enquiry link.'
            : 'No dated direct replacement was returned for today.');
      }
    } catch (err) {
      if (preloaded.length > 0) {
        setAlternatives(preloaded);
        setMeta(demoMeta());
        setError('Live lookup failed. Showing a preloaded example timetable instead; no provider result was used.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not search for alternatives. Manual recovery is still available.');
      }
      setSearched(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const preloaded = sampleRailAlternatives(plan);
    if (preloaded.length === 0) return;
    setAlternatives(preloaded);
    setMeta(demoMeta());
    setSearched(true);
  }, [plan.id, plan.demoScenario, plan.localDate, plan.timeZone]);

  useEffect(() => {
    if (kind !== 'missed' || autoStarted.current || !t?.from.code || !t.to.code) return;
    autoStarted.current = true;
    if (isOfflineDemo) return;
    void search('missed');
    // The explicit "I missed it" action starts exactly one permitted provider
    // search. Provider state is intentionally read inside that action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, t?.from.code, t?.to.code, isOfflineDemo, plan.id]);

  if (!t) return null;

  const demoMode = Boolean(meta?.demo);
  const assessments = demoMode ? [] : assessRailCandidates(alternatives, {
    now,
    fromCode: t.from.code ?? '',
    toCode: t.to.code ?? '',
    boardingDate,
    serviceStartDate: boardingDate,
    mustArriveBy,
    deadlineBasis,
    arrivalChain,
    boardingBufferMin: t.boardingBufferMin ?? 30,
    accessMin: 10,
    reachStationMin: 0,
    ticketStatus: t.reservation?.status ?? 'unknown',
    confirmedMissedOriginal: kind === 'missed',
    originalServiceNumber: t.serviceNumber ?? null,
    originalServiceStartDate: t.serviceStartDate ?? null,
    transfers: 0,
    meta,
  });
  const recommended = assessments.find((entry) => entry.assessment.recommended) ?? null;
  const otherFeasible = assessments.filter((entry) => entry !== recommended && entry.assessment.recommended);
  const uncertain = assessments.filter((entry) => entry.assessment.outcome === 'uncertain');
  const excluded = assessments.filter((entry) => entry.assessment.outcome === 'infeasible');
  const connectionFor = (candidate: TrainService) => {
    const arrival = candidate.arrival ? Date.parse(candidate.arrival) : NaN;
    if (!Number.isFinite(arrival)) return null;
    const legs: MultimodalLeg[] = [{
      mode: 'train',
      from: candidate.from.name,
      to: candidate.to.name,
      departure: candidate.departure ? Date.parse(candidate.departure) : null,
      arrival,
      boardingBufferMin: t.boardingBufferMin ?? 30,
    }];
    for (const activity of downstream) {
      if (!activity.scheduled) continue;
      legs.push({
        mode: activity.transport?.mode === 'metro' || activity.transport?.mode === 'water-metro' || activity.transport?.mode === 'bus'
          ? activity.transport.mode
          : 'walk',
        from: candidate.to.name,
        to: activity.title,
        departure: activity.scheduled.start,
        arrival: activity.scheduled.end,
        walkingMin: null,
        transferMin: null,
        boardingBufferMin: null,
      });
    }
    return assessMultimodal(legs);
  };

  const useAlternative = async (candidate: TrainService) => {
    setApplying(candidate.id);
    setError('');
    try {
      const staged = store.stageTransportAlternative(candidate, activity, Boolean(meta?.cached), meta);
      if (!staged) return;
      setNotice('Replacement staged. Nothing is saved until you approve the reviewed plan.');
      navigate('/review');
    } finally {
      setApplying('');
    }
  };

  const card = (entry: { candidate: TrainService; assessment: RailCandidateAssessment }, primary: boolean) => {
    const { candidate, assessment } = entry;
    return (
      <div key={candidate.id} className={`upcoming-row journey-result${primary ? ' journey-result--recommended' : ''}`}>
        <span className="upcoming-time">{candidate.departure ? formatTime(epoch(candidate.departure)!, plan.timeZone) : '—'}</span>
        <span className="upcoming-title">
          <strong>{trainIdentityLabel(candidate.serviceNumber, candidate.serviceName, ' ')}</strong>
          <span className="field-help" style={{ display: 'block' }}>
            Arrives {candidate.arrival ? formatTime(epoch(candidate.arrival)!, plan.timeZone) : 'unknown'}
            {mustArriveBy ? ` · ${deadlineBasis === 'final-destination' ? 'final destination' : 'station'} deadline ${formatTime(mustArriveBy, plan.timeZone)}` : ''}
            {assessment.latestStationArrival ? ` · latest station arrival ${formatTime(assessment.latestStationArrival, plan.timeZone)}` : ''}
          </span>
          <span className={`transport-freshness ${assessmentClass(assessment)}`}>{assessment.label}</span>
          {assessment.reasons.slice(0, 3).map((reason) => (
            <span key={reason} className="field-help" style={{ display: 'block' }}>{reason}</span>
          ))}
          {candidate.serviceOriginDateConfirmed === false ? (
            <span className="field-help" style={{ display: 'block' }}>Origin date is derived from the provider day number; confirm the run before travel.</span>
          ) : null}
        </span>
        <button type="button" className={`btn btn-sm ${primary ? 'btn-primary' : 'btn-secondary'}`} disabled={Boolean(applying)} onClick={() => void useAlternative(candidate)}>
          {applying === candidate.id ? 'Staging…' : primary ? 'Review this replacement' : 'Review'}
        </button>
      </div>
    );
  };

  return (
    <section className="card card-flat stack-sm" aria-labelledby="transport-recovery-heading">
      <p className="eyebrow">{kind === 'missed' ? 'Missed-train recovery' : 'Live disruption recovery'}</p>
      <h2 id="transport-recovery-heading">Find another {transportModeLabel(t.mode).toLowerCase()}</h2>
      <p className="muted">
        Reusing this journey: {t.from.name} → {t.to.name} on {boardingDate}
        {mustArriveBy ? `, ${deadlineBasis === 'final-destination' ? 'final destination' : 'station'} deadline ${formatTime(mustArriveBy, plan.timeZone)}` : ''}.
        {deadlineBasis === 'final-destination'
          ? arrivalChainTotalMin !== null
            ? ` The latest safe station arrival allows ${arrivalChainTotalMin} min for station exit, walking and road transfer${arrivalChain.breakdownUnknown ? ' (the user buffer is known, but its breakdown is not)' : ''}.`
            : ' The exit, walking or road transfer time is unknown, so PlanShift will not claim the final destination is reachable.'
          : ''}
        {' '}PlanShift checks each provider result independently; a dated timetable is never presented as a guaranteed seat or a live train.
      </p>
      {!demoMode && providerState?.preferred === 'loko' ? (
        <p className="faint">Using Loko directly from this browser because the RailRadar server key is not configured. No proxy, background polling or bulk lookup is used.</p>
      ) : null}
      <button type="button" className="btn btn-secondary" disabled={loading} onClick={() => void search()}>
        {loading ? 'Searching real services…' : demoMode ? 'Search live services instead' : searched ? 'Search again' : 'Search for alternatives'}
      </button>
      {demoMode ? (
        <p className="transport-freshness is-warn">
          Preloaded example timetable — synthetic data, not a live provider result. No network lookup was made.
        </p>
      ) : null}
      {meta?.cached ? <p className="transport-freshness is-stale">These are cached provider results from {new Date(meta.fetchedAt).toLocaleString()}; they are not live. Refresh when you have a connection.</p> : null}
      {meta && !meta.cached && !demoMode ? (
        <p className="transport-freshness is-good">
          {meta.provider === 'loko' ? 'Loko' : 'RailRadar'} returned this dated timetable at {new Date(meta.fetchedAt).toLocaleTimeString()}.
          {meta.sourceUpdatedAt ? ` Provider timestamp ${new Date(meta.sourceUpdatedAt).toLocaleTimeString()}.` : ' No provider update timestamp was returned.'}
        </p>
      ) : null}
      {error ? <div className="banner banner-warn" role="status">{error}</div> : null}
      {notice ? <div className="banner banner-info" role="status">{notice}</div> : null}
      {searched && !loading && alternatives.length === 0 && !error ? (
        <p className="muted">No direct service was returned. Check the official enquiry link, another station pair, or keep the rest of the day unchanged.</p>
      ) : null}
      {demoMode && alternatives.length > 0 ? (
        <div className="stack-sm" aria-live="polite">
          <h3>Preloaded replacement</h3>
          {alternatives.map((candidate) => {
            const departure = epoch(candidate.departure);
            const arrival = epoch(candidate.arrival);
            return (
              <div key={candidate.id} className="card card-flat stack-sm">
                <div className="row-between">
                  <span className="upcoming-time">{departure ? formatTime(departure, plan.timeZone) : '—'}</span>
                  <span className="transport-freshness is-warn">Example timetable — not live</span>
                </div>
                <strong>{trainIdentityLabel(candidate.serviceNumber, candidate.serviceName, ' ')}</strong>
                <span className="field-help">
                  Arrives {arrival ? formatTime(arrival, plan.timeZone) : 'unknown'}
                  {mustArriveBy ? ` · ${deadlineBasis === 'final-destination' ? 'final destination' : 'station'} deadline ${formatTime(mustArriveBy, plan.timeZone)}` : ''}
                </span>
                <span className="field-help">Synthetic demonstration data. Confirm any real journey with the operator.</span>
                <button type="button" className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }} disabled={Boolean(applying)} onClick={() => void useAlternative(candidate)}>
                  {applying === candidate.id ? 'Staging…' : 'Review this replacement'}
                </button>
              </div>
            );
          })}
          {downstream.length > 0 ? (
            <div className="banner banner-info" role="status">
              <div>
                <strong>Downstream impact:</strong> {downstream.map((a) => a.title).join(', ')} will be recalculated in review. Nothing changes until you approve.
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {recommended ? (
        <div className="stack-sm" aria-live="polite">
          <h3>Recommended replacement</h3>
          {card(recommended, true)}
          {(() => {
            const connection = connectionFor(recommended.candidate);
            if (!connection) return null;
            return (
              <div className={`banner ${connection.feasible === 'infeasible' ? 'banner-warn' : 'banner-info'}`} role="status">
                <strong>Downstream connection: {connection.feasible}.</strong>{' '}
                {connection.reasons.join(' ')}
                {connection.unknownFields.length > 0 ? ` Unknown: ${connection.unknownFields.join(', ')}.` : ''}
              </div>
            );
          })()}
          {otherFeasible.length > 0 ? (
            <details>
              <summary>Other practical options ({otherFeasible.length})</summary>
              <div className="stack-sm">{otherFeasible.slice(0, 4).map((entry) => card(entry, false))}</div>
            </details>
          ) : null}
          {uncertain.length > 0 ? (
            <details>
              <summary>Uncertain options ({uncertain.length}) — not recommended</summary>
              <div className="stack-sm">
                {uncertain.slice(0, 4).map((entry) => (
                  <p key={entry.candidate.id} className="field-help">
                    {trainIdentityLabel(entry.candidate.serviceNumber, entry.candidate.serviceName, ' ')}: {entry.assessment.reasons.join(' ')}
                  </p>
                ))}
              </div>
            </details>
          ) : null}
          {excluded.length > 0 ? <p className="faint">{excluded.length} departed, unreachable or otherwise ineligible service(s) excluded.</p> : null}
          {downstream.length > 0 ? (
            <div className="banner banner-info" role="status">
              <div>
                <strong>Downstream impact:</strong> {downstream.map((a) => a.title).join(', ')} will be recalculated in review. Nothing changes until you approve.
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      <p className="faint">The replacement is staged, then committed atomically only after you approve. The original is preserved in revision history, and Undo restores it.</p>
    </section>
  );
}
