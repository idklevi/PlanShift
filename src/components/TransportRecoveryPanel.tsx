import { useState } from 'react';
import { navigate } from '../app/router';
import { store } from '../app/store';
import { formatTime } from '../domain/time';
import { transportModeLabel } from '../domain/transport';
import type { Activity, Plan } from '../domain/schemas';
import { searchTrainJourneys, type TrainService } from '../integrations/transport';

function epoch(value: string | null): number | null {
  if (!value) return null;
  const n = Date.parse(value);
  return Number.isNaN(n) ? null : n;
}

export function TransportRecoveryPanel({ plan, activity }: { plan: Plan; activity: Activity }) {
  const t = activity.transport;
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alternatives, setAlternatives] = useState<TrainService[]>([]);
  const [cached, setCached] = useState(false);
  const [error, setError] = useState('');
  const [applying, setApplying] = useState('');
  const [notice, setNotice] = useState('');

  if (!t) return null;
  const downstream = plan.activities.filter((a) => a.id !== activity.id && (a.dependencyIds.includes(activity.id) || (t.downstreamActivityIds ?? []).includes(a.id)));
  const earliest = downstream
    .map((a) => a.scheduled?.start ?? null)
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b)[0] ?? null;
  const transfer = (t.transferBufferMin ?? 0) * 60000;
  const mustArriveBy = earliest !== null ? earliest - transfer : activity.deadline;
  const date = plan.localDate;

  const search = async () => {
    if (!t.from.code || !t.to.code) {
      setError('This journey does not have station codes, so a provider search is not possible. Edit the journey or check the official enquiry link.');
      return;
    }
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const res = await searchTrainJourneys({
        from: t.from.code,
        to: t.to.code,
        date,
        mustArriveBy,
        boardingBufferMin: t.boardingBufferMin ?? 30,
      });
      setAlternatives(res.trains);
      setCached(res.meta.cached || res.degraded);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not search for alternatives.');
      setSearched(true);
    } finally {
      setLoading(false);
    }
  };

  const useAlternative = async (candidate: TrainService) => {
    const dep = epoch(candidate.departure);
    const arr = epoch(candidate.arrival);
    if (!dep || !arr) {
      setError('This service has an incomplete time, so it cannot be used safely.');
      return;
    }
    if (!candidate.feasible) {
      setError(candidate.reasons?.[0] ?? 'This service is not feasible for your deadline.');
      return;
    }
    setApplying(candidate.id);
    setError('');
    try {
      const durationMin = Math.max(1, Math.min(7 * 24 * 60, Math.round((arr - dep) / 60000)));
      const replacement = await store.addActivity({
        title: `${candidate.serviceNumber} ${transportModeLabel(candidate.mode)}: ${candidate.from.name} → ${candidate.to.name}`,
        category: 'travel',
        priority: activity.priority,
        flexibility: 'fixed',
        durationMin,
        minDurationMin: 0,
        scheduled: { start: dep, end: arr },
        deadline: arr,
        locked: true,
        bufferBeforeMin: t.boardingBufferMin ?? 0,
        bufferAfterMin: t.transferBufferMin ?? 0,
        transport: {
          mode: 'train',
          from: candidate.from,
          to: candidate.to,
          serviceNumber: candidate.serviceNumber,
          serviceName: candidate.serviceName,
          serviceStartDate: candidate.serviceStartDate,
          scheduledDeparture: dep,
          scheduledArrival: arr,
          status: 'scheduled',
          reservation: { status: 'unknown' },
          provenance: cached ? 'cached-provider' : 'live-provider',
          provider: 'railradar',
          providerServiceId: candidate.id,
          fetchedAt: Date.now(),
          validUntil: Date.now() + 15 * 60000,
          sourceUrl: candidate.sourceUrl,
          boardingBufferMin: t.boardingBufferMin ?? 30,
          transferBufferMin: t.transferBufferMin ?? 0,
          downstreamActivityIds: downstream.map((a) => a.id),
        },
        transportDownstreamIds: downstream.map((a) => a.id),
      });
      if (!replacement) {
        setError('The replacement could not be saved.');
        return;
      }
      await store.recordCheckin(activity.id, 'missed', { status: 'skipped', note: 'Replaced after a real provider search.' });
      for (const a of downstream) {
        const ids = a.dependencyIds.map((id) => (id === activity.id ? replacement.id : id));
        if (!ids.includes(replacement.id)) ids.push(replacement.id);
        await store.updateActivity({ ...a, dependencyIds: ids.slice(0, 20) }, { allowConflicts: true });
      }
      const ok = await store.beginRecovery({ activityId: replacement.id, kind: 'new-commitment' });
      setNotice('Replacement added and the original marked as missed. Review the downstream changes before approving.');
      if (ok) navigate('/recovery');
    } finally {
      setApplying('');
    }
  };

  return (
    <section className="card card-flat stack-sm" aria-labelledby="transport-recovery-heading">
      <p className="eyebrow">Real alternatives</p>
      <h2 id="transport-recovery-heading">Find another {transportModeLabel(t.mode).toLowerCase()}</h2>
      <p className="muted">
        Searching {t.from.name} → {t.to.name} on {date}
        {mustArriveBy ? `, arriving by ${formatTime(mustArriveBy, plan.timeZone)}` : ''}.
        Only services returned by the provider for that date are shown. PlanShift will not invent a timetable or reservation.
      </p>
      <button type="button" className="btn btn-secondary" disabled={loading} onClick={() => void search()}>
        {loading ? 'Searching real services…' : 'Search for alternatives'}
      </button>
      {cached ? <p className="transport-freshness is-stale">These are saved results, not live. Refresh when you have a connection.</p> : null}
      {error ? <div className="banner banner-warn" role="status">{error}</div> : null}
      {notice ? <div className="banner banner-info" role="status">{notice}</div> : null}
      {searched && !loading && alternatives.length === 0 && !error ? (
        <p className="muted">No direct service was returned. Check the official enquiry link, another station pair, or keep the rest of the day unchanged.</p>
      ) : null}
      {alternatives.length > 0 ? (
        <div className="stack-sm" aria-live="polite">
          {alternatives.slice(0, 5).map((candidate) => (
            <div key={candidate.id} className="upcoming-row journey-result">
              <span className="upcoming-time">{candidate.departure ? formatTime(epoch(candidate.departure)!, plan.timeZone) : '—'}</span>
              <span className="upcoming-title">
                <strong>{candidate.serviceNumber} {candidate.serviceName}</strong>
                <span className="field-help" style={{ display: 'block' }}>
                  Arrives {candidate.arrival ? formatTime(epoch(candidate.arrival)!, plan.timeZone) : 'unknown'}
                  {candidate.feasible ? ' · feasible' : ` · ${candidate.reasons?.[0] ?? 'not feasible'}`}
                </span>
              </span>
              <button type="button" className="btn btn-sm btn-primary" disabled={!candidate.feasible || Boolean(applying)} onClick={() => void useAlternative(candidate)}>
                {applying === candidate.id ? 'Adding…' : 'Use this'}
              </button>
            </div>
          ))}
        </div>
      ) : null}
      <p className="faint">A replacement is saved as a fixed, locked travel activity. The original is marked missed only after you choose a replacement.</p>
    </section>
  );
}
