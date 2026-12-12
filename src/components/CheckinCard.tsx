import { useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import type { AttentionAction, AttentionItem } from '../domain/attention';
import { transportFreshness } from '../domain/attention';
import type { Activity, Plan } from '../domain/schemas';
import { formatRange, formatTime } from '../domain/time';
import { Icon } from './Icon';
import { fetchTrainStatus } from '../integrations/transport';

interface Props {
  plan: Plan;
  activity: Activity | null;
  item: AttentionItem;
  now: number;
}

/**
 * One question at a time. The card never decides an outcome by itself; every
 * button is an explicit report and every recovery still needs approval.
 */
export function CheckinCard({ plan, activity, item, now }: Props) {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusError, setStatusError] = useState('');
  const transport = activity?.transport;
  const freshness = transport ? transportFreshness(transport, now) : null;

  const run = async (action: AttentionAction) => {
    if (busy) return;
    setBusy(true);
    try {
      if (action.kind === 'snooze') {
        await store.snoozeCheckin(item.activityId, item.kind === 'transport-arrival' ? 15 : 10);
        return;
      }
      if (action.kind === 'dismiss') {
        await store.dismissCheckin(item.activityId);
        return;
      }
      if (action.kind === 'focus') {
        navigate('/focus');
        return;
      }
      if (action.kind === 'status') {
        if (action.response) await store.recordCheckin(item.activityId, action.response, { status: action.status });
        else if (action.status) await store.setStatus(item.activityId, action.status);
        return;
      }
      if (action.kind === 'recovery') {
        if (action.response) await store.recordCheckin(item.activityId, action.response);
        else if (action.disruption === 'missed') await store.recordCheckin(item.activityId, 'missed');
        const ok = await store.beginRecovery({
          activityId: item.activityId,
          kind: action.disruption ?? 'other',
        });
        if (ok) navigate('/recovery');
      }
    } finally {
      setBusy(false);
    }
  };

  const refreshStatus = async () => {
    if (!activity?.transport || !transport?.serviceNumber) return;
    setChecking(true);
    setStatusError('');
    try {
      const res = await fetchTrainStatus(transport.serviceNumber, transport.serviceStartDate ?? plan.localDate, {
        from: transport.from.code,
        to: transport.to.code,
      });
      const boarding = (res.status.segment && 'boarding' in res.status.segment ? res.status.segment.boarding : null) as Record<string, unknown> | null;
      const destination = (res.status.segment && 'destination' in res.status.segment ? res.status.segment.destination : null) as Record<string, unknown> | null;
      const readTime = (source: Record<string, unknown> | null, key: string): number | undefined => {
        const value = source?.[key];
        if (typeof value !== 'string') return undefined;
        const n = Date.parse(value);
        return Number.isNaN(n) ? undefined : n;
      };
      const updated = await store.updateActivity(
        {
          ...activity,
          transport: {
            ...transport,
            status: res.status.status,
            delayMin: res.status.delayMin ?? undefined,
            expectedDeparture: readTime(boarding, 'expectedDeparture'),
            expectedArrival: readTime(destination, 'expectedArrival'),
            actualDeparture: readTime(boarding, 'actualDeparture'),
            actualArrival: readTime(destination, 'actualArrival'),
            platform: typeof boarding?.platform === 'string' ? boarding.platform : transport.platform,
            provenance: res.meta.cached || res.degraded ? 'cached-provider' : 'live-provider',
            fetchedAt: res.meta.fetchedAt,
            validUntil: res.meta.fetchedAt + 90_000,
            sourceUrl: res.status.sourceUrl,
          },
        },
        { allowConflicts: true },
      );
      if (!updated) setStatusError('The updated status could not be saved.');
      if (res.degraded) setStatusError('Showing saved status, not a live update. Check the official source before travelling.');
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Status check failed. Check the official source.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <section className={`checkin-card card attention-${item.kind}`} aria-labelledby={`checkin-${item.id}`} aria-live="polite">
      <div className="checkin-heading">
        <span className="checkin-icon" aria-hidden="true">
          <Icon name={transport ? 'clock' : 'sparkle'} width={20} height={20} />
        </span>
        <div>
          <p className="eyebrow">Quick check-in · {activity?.title ? 'one question' : 'your day'}</p>
          <h2 id={`checkin-${item.id}`}>{item.title}</h2>
        </div>
      </div>
      <p className="checkin-message">{item.message}</p>

      {transport ? (
        <div className="transport-summary">
          <p>
            <strong>
              {transport.serviceNumber ? `${transport.serviceNumber} · ` : ''}
              {transport.from.name} → {transport.to.name}
            </strong>
          </p>
          {transport.scheduledDeparture ? (
            <p className="muted">
              Scheduled {formatRange({ start: transport.scheduledDeparture, end: transport.scheduledArrival ?? transport.scheduledDeparture + 60000 }, plan.timeZone)}
              {transport.expectedDeparture && transport.expectedDeparture !== transport.scheduledDeparture
                ? ` · expected ${formatTime(transport.expectedDeparture, plan.timeZone)}`
                : ''}
            </p>
          ) : (
            <p className="muted">Departure time not entered.</p>
          )}
          <p className={`transport-freshness ${freshness?.stale ? 'is-stale' : ''}`}>
            {transport.status.replaceAll('-', ' ')}
            {transport.delayMin ? ` · ${transport.delayMin} min late` : ''}
            {freshness ? ` · ${freshness.label}` : ''}
          </p>
          {transport.reservation?.status && transport.reservation.status !== 'not-required' ? (
            <p className="faint">
              Reservation: {transport.reservation.status}
              {transport.reservation.coach ? ` · coach ${transport.reservation.coach}` : ''}
              {transport.reservation.seat ? ` · seat ${transport.reservation.seat}` : ''}
            </p>
          ) : null}
          {transport.provenance !== 'live-provider' && transport.provenance !== 'manual' ? (
            <p className="faint">Not a live report. Confirm at the station before changing your plans.</p>
          ) : null}
          {transport.mode === 'train' && transport.serviceNumber && transport.from.code && transport.to.code && app.settings?.defaultPreferences.transportStatusRefresh !== false ? (
            <div className="btn-row" style={{ marginTop: 8 }}>
              <button type="button" className="btn btn-sm btn-secondary" disabled={checking || !app.online} onClick={() => void refreshStatus()}>
                {checking ? 'Checking…' : 'Check live status'}
              </button>
              {transport.sourceUrl ? <a className="btn btn-sm btn-ghost" href={transport.sourceUrl} target="_blank" rel="noreferrer">Provider page</a> : null}
              <a className="btn btn-sm btn-ghost" href="https://enquiry.indianrail.gov.in/ntes/" target="_blank" rel="noreferrer">Official NTES</a>
            </div>
          ) : null}
          {!app.online ? <p className="faint">Offline: saved journey details and manual reports still work. Live status needs a connection.</p> : null}
          {statusError ? <p className="banner banner-warn" role="status">{statusError}</p> : null}
        </div>
      ) : activity?.scheduled ? (
        <p className="checkin-meta">
          {formatRange(activity.scheduled, plan.timeZone)}
          {activity.deadline ? ` · due ${formatTime(activity.deadline, plan.timeZone)}` : ''}
        </p>
      ) : null}

      <div className="btn-row checkin-actions">
        {item.actions.map((action) => (
          <button
            key={action.id}
            type="button"
            className={`btn ${action.primary ? 'btn-primary' : action.kind === 'dismiss' ? 'btn-ghost' : 'btn-secondary'}`}
            disabled={busy}
            onClick={() => void run(action)}
          >
            {action.label}
          </button>
        ))}
      </div>
      <p className="faint">Only your answer changes this. PlanShift will ask again only when something new needs attention.</p>
    </section>
  );
}
