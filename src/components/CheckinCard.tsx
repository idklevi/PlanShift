import { useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import type { AttentionAction, AttentionItem } from '../domain/attention';
import { transportFreshness } from '../domain/attention';
import type { Activity, Plan } from '../domain/schemas';
import { formatRange, formatTime } from '../domain/time';
import { trainIdentityLabel } from '../domain/trainIdentity';
import { Icon } from './Icon';
import { fetchRailLiveStatus } from '../integrations/providerManager';

interface Props {
  plan: Plan;
  activity: Activity | null;
  item: AttentionItem;
  now: number;
}

function serviceIdentity(t: NonNullable<Activity['transport']>): string {
  return trainIdentityLabel(t.serviceNumber, t.serviceName);
}

function calmMessage(item: AttentionItem): string {
  switch (item.kind) {
    case 'transport-cancelled':
    case 'transport-diverted':
      return 'This is a provider or manual report. No replacement is guaranteed.';
    case 'transport-delayed':
      return 'Times can change. Nothing has moved.';
    case 'transport-arrival':
      return 'This checks what comes next. Later activities stay unchanged.';
    case 'transport-board':
      return 'Tell PlanShift what happened. Departure time alone does not decide.';
    case 'transport-catch':
      return 'The scheduled departure has passed. That does not prove you missed it.';
    case 'transport-missed':
      return 'Nothing has moved yet. Choose a real alternative or decide later.';
    default:
      return item.message;
  }
}

/**
 * One question at a time. The card never decides an outcome by itself; every
 * button is an explicit report and every recovery still needs approval.
 */
export function CheckinCard({ plan, activity, item, now }: Props) {
  const app = useApp();
  const calm = Boolean(app.settings?.defaultPreferences.calmMode);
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
      const res = await fetchRailLiveStatus(transport.serviceNumber, transport.serviceStartDate ?? plan.localDate, {
        from: transport.from.code,
        to: transport.to.code,
      });
      const boarding = (res.status.segment && 'boarding' in res.status.segment ? res.status.segment.boarding : null) as Record<string, unknown> | null;
      const destination = (res.status.segment && 'destination' in res.status.segment ? res.status.segment.destination : null) as Record<string, unknown> | null;
      const readTime = (source: Record<string, unknown> | null, key: string): number | undefined => {
        const value = source?.[key];
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value !== 'string') return undefined;
        const n = Date.parse(value);
        return Number.isNaN(n) ? undefined : n;
      };
      const boardingStatus = res.status.segment && 'boardingStatus' in res.status.segment
        ? res.status.segment.boardingStatus
        : undefined;
      const uncertainty = res.status.exceptions.map((entry) => entry.message).join(' ');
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
            provenance: res.meta.cached || !res.status.isLive ? 'cached-provider' : 'live-provider',
            fetchedAt: res.meta.fetchedAt,
            validUntil: res.meta.expiresAt ?? res.meta.fetchedAt + 90_000,
            sourceUrl: res.status.sourceUrl,
            providerTimestamp: res.meta.sourceUpdatedAt ?? res.status.sourceUpdatedAt ?? null,
            cacheAgeMs: res.meta.cacheAgeMs ?? 0,
            cacheExpiresAt: res.meta.expiresAt,
            dataQuality: 'live-status',
            serviceOriginDateConfirmed: res.status.serviceStartDate === (transport.serviceStartDate ?? plan.localDate),
            boardingStatus: boardingStatus ?? 'unknown',
            lastReportedStation: res.status.lastReportedStation?.name,
            nextReportedStation: res.status.nextReportedStation?.name,
            liveStatusCheckedAt: Date.now(),
            liveStatusSource: res.provider,
            liveStatusIsLive: res.status.isLive,
            statusSourceTimestamp: res.status.sourceUpdatedAt ?? res.meta.sourceUpdatedAt ?? null,
            statusRetrievedAt: res.meta.fetchedAt,
            statusFreshnessMs: res.meta.cacheAgeMs ?? 0,
            statusUncertainty: uncertainty || undefined,
          },
        },
        { allowConflicts: true },
      );
      if (!updated) setStatusError('The updated status could not be saved.');
      if (res.meta.cached) setStatusError('Showing saved status, not a live update. Check the official source before travelling.');
      if (!res.status.isLive) setStatusError('The provider returned a timetable but no confirmed live movement. Do not treat this as live tracking.');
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
      <p className="checkin-message">{calm ? calmMessage(item) : item.message}</p>
      {calm && calmMessage(item) !== item.message ? (
        <details className="calm-detail">
          <summary>Full detail</summary>
          <p>{item.message}</p>
        </details>
      ) : null}

      {transport ? (
        <div className="transport-summary">
          <p>
            <strong>
              {serviceIdentity(transport) ? `${serviceIdentity(transport)} · ` : ''}
              {transport.from.name} → {transport.to.name}
            </strong>
          </p>
          {transport.serviceIdentityNote ? <p className="field-help">{transport.serviceIdentityNote}</p> : null}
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
          {!calm ? (
            <p className={`transport-freshness ${freshness?.stale ? 'is-stale' : ''}`}>
              {transport.status.replaceAll('-', ' ')}
              {transport.delayMin ? ` · ${transport.delayMin} min late` : ''}
              {freshness ? ` · ${freshness.label}` : ''}
            </p>
          ) : null}
          {transport.liveStatusCheckedAt ? (
            <details className="transport-live-details" open={!calm}>
              {calm ? <summary>Live check details</summary> : null}
            <div className="transport-status-detail">
              <p>
                <strong>Live check:</strong> {transport.liveStatusSource ?? transport.provider ?? 'provider'}
                {' · '}{transport.liveStatusIsLive ? 'provider reports movement' : 'no confirmed live movement'}
                {' · '}checked {formatTime(transport.liveStatusCheckedAt, plan.timeZone)}
              </p>
              <p className="muted">
                Scheduled departure {transport.scheduledDeparture ? formatTime(transport.scheduledDeparture, plan.timeZone) : 'unknown'}
                {' · '}expected {transport.expectedDeparture ? formatTime(transport.expectedDeparture, plan.timeZone) : 'not reported'}
                {' · '}actual {transport.actualDeparture ? formatTime(transport.actualDeparture, plan.timeZone) : 'not reported'}
              </p>
              <p className="muted">
                Scheduled arrival {transport.scheduledArrival ? formatTime(transport.scheduledArrival, plan.timeZone) : 'unknown'}
                {' · '}expected {transport.expectedArrival ? formatTime(transport.expectedArrival, plan.timeZone) : 'not reported'}
                {' · '}actual {transport.actualArrival ? formatTime(transport.actualArrival, plan.timeZone) : 'not reported'}
              </p>
              <p className="muted">
                Last reported station {transport.lastReportedStation ?? 'not reported'}
                {' · '}next {transport.nextReportedStation ?? 'not reported'}
                {' · '}boarding at {transport.from.name}: {transport.boardingStatus === 'departed' ? 'departure reported' : transport.boardingStatus === 'at-station' ? 'at station, departure not confirmed' : 'unknown'}
              </p>
              <p className="faint">
                Provider timestamp {transport.statusSourceTimestamp ? new Date(transport.statusSourceTimestamp).toLocaleString() : 'not returned'}
                {' · '}retrieved {transport.statusRetrievedAt ? new Date(transport.statusRetrievedAt).toLocaleString() : 'unknown'}
                {transport.statusFreshnessMs ? ` · cache age ${Math.round(transport.statusFreshnessMs / 60000)} min` : ' · fresh response'}
              </p>
              {transport.statusUncertainty ? <p className="banner banner-warn" role="status">{transport.statusUncertainty}</p> : null}
            </div>
            </details>
          ) : null}
          {transport.reservation?.status && transport.reservation.status !== 'not-required' && transport.reservation.status !== 'unknown' ? (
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
            className={`btn ${
              ['transport-board', 'transport-catch', 'transport-delayed', 'transport-arrival'].includes(item.kind)
                ? action.kind === 'dismiss'
                  ? 'btn-ghost'
                  : 'btn-secondary'
                : action.primary
                  ? 'btn-primary'
                  : action.kind === 'dismiss'
                    ? 'btn-ghost'
                    : 'btn-secondary'
            }`}
            disabled={busy}
            onClick={() => void run(action)}
          >
            {action.label}
          </button>
        ))}
      </div>
      <p className="faint">Only your answer changes this.</p>
      {calm ? (
        <details className="calm-detail">
          <summary>When will it ask again?</summary>
          <p>PlanShift asks again only when something new needs attention. You can also answer later.</p>
        </details>
      ) : (
        <p className="faint">PlanShift will ask again only when something new needs attention.</p>
      )}
    </section>
  );
}
