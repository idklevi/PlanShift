import { useEffect, useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CheckinCard } from '../components/CheckinCard';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { Onboarding } from '../components/Onboarding';
import { Sheet } from '../components/Sheet';
import { Timeline } from '../components/Timeline';
import { SAMPLE_FIXTURES } from '../data/seed';
import { nextActionFor, progressOf, activityAt } from '../domain/planner';
import { primaryAttention, unansweredTransportAttention } from '../domain/attention';
import { downstreamImpacts } from '../domain/transport';
import { detectConflicts } from '../domain/validate';
import { addDaysLocal, formatCompactDate, formatDuration, formatLongDate, formatRange, formatTime, localDateOf } from '../domain/time';
import type { Activity, Plan } from '../domain/schemas';
import { useClock } from '../hooks/useClock';
import { usePlanNow } from '../hooks/usePlanNow';
import { useOfflineReady } from '../hooks/useOfflineReady';

interface DraftInfo {
  savedAt: number;
  stale: boolean;
}

function currentStatus(plan: Plan, activity: Activity | null, kind: string, now: number): string {
  if (!activity) return '';
  if (kind === 'continue') return 'In progress';
  if (activity.scheduled && now >= activity.scheduled.start && now < activity.scheduled.end) return 'Ready to start';
  if (activity.scheduled && now >= activity.scheduled.end) return "This activity hasn't been marked done.";
  if (activity.scheduled) return `Starts at ${formatTime(activity.scheduled.start, plan.timeZone)}`;
  return 'No time set';
}

export function TodayScreen() {
  const app = useApp();
  const now = usePlanNow(20000);
  const realNow = useClock(60000);
  const offlineReady = useOfflineReady();
  const [sampleOpen, setSampleOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null);
  const [confirmDeleteDay, setConfirmDeleteDay] = useState(false);
  const [confirmLeaveExample, setConfirmLeaveExample] = useState(false);
  const [draftInfo, setDraftInfo] = useState<DraftInfo | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const [compactDate, setCompactDate] = useState(false);
  const plan = app.plan;
  const prefs = app.settings?.defaultPreferences;
  const calm = Boolean(prefs?.calmMode);
  const advanced = prefs?.experience === 'advanced';
  const progressVisible = Boolean(prefs?.progressVisible) && !calm;

  const conflicts = plan ? detectConflicts(plan) : [];
  const conflictIds = new Set(conflicts.flatMap((c) => c.activityIds));
  const next = plan ? nextActionFor(plan, now) : null;
  const progress = plan ? progressOf(plan) : { completed: 0, total: 0 };
  const today = localDateOf(realNow, app.settings?.timeZone ?? 'UTC');
  const undo = store.undoCheck();

  const current = plan ? activityAt(plan, now) : null;
  const primaryCheckin = plan && (prefs?.proactiveCheckins ?? true) ? primaryAttention(plan, now) : null;
  const journeyFollowUp = plan && (prefs?.proactiveCheckins ?? true) ? unansweredTransportAttention(plan, now) : null;
  // A passed departure is essential recovery, but never outranks a cancellation
  // or diversion. It does outrank a routine activity-start prompt.
  const checkin = journeyFollowUp && (!primaryCheckin || primaryCheckin.urgency <= 90) ? journeyFollowUp : primaryCheckin;
  const checkinActivity = checkin && plan ? plan.activities.find((a) => a.id === checkin.activityId) ?? null : null;
  const connectionImpacts =
    plan && (prefs?.connectionWarnings ?? true)
      ? plan.activities
          .filter((a) => a.transport)
          .flatMap((a) => downstreamImpacts(plan, a).map((impact) => ({ transport: a, impact })))
          .filter(({ impact }) => impact.state === 'late' || impact.state === 'protected')
      : [];
  const nextActivity = next?.activityId && plan ? plan.activities.find((a) => a.id === next.activityId) ?? null : null;
  const focusActivity = nextActivity ?? current;
  const missed =
    plan && next?.kind === 'unresolved'
      ? plan.activities
          .filter((a) => a.status === 'planned' && a.scheduled && a.scheduled.end < now)
          .sort((a, b) => (b.scheduled?.end ?? 0) - (a.scheduled?.end ?? 0))[0] ?? null
      : null;
  const upcoming = plan
    ? plan.activities
        .filter(
          (a) =>
            a.status !== 'completed' &&
            a.status !== 'cancelled' &&
            a.status !== 'skipped' &&
            a.status !== 'deferred' &&
            a.scheduled &&
            a.scheduled.start > now &&
            a.id !== focusActivity?.id,
        )
        .sort((a, b) => a.scheduled!.start - b.scheduled!.start)
        .slice(0, 3)
    : [];

  const changeDate = (date: string) => {
    void store.loadDate(date);
  };

  const openNewActivity = async () => {
    await store.ensurePlan();
    navigate('/activity/new');
  };

  const openJourney = async () => {
    await store.ensurePlan();
    navigate('/journey/new');
  };

  const startRecovery = async (context: Parameters<typeof store.beginRecovery>[0] = {}) => {
    const ok = await store.beginRecovery(context);
    if (ok) navigate('/recovery');
  };

  const handleDelete = async (resolution: 'none' | 'remove-links' | 'defer-dependents') => {
    if (!deleteTarget) return;
    const ok = await store.deleteActivity(deleteTarget.id, resolution);
    if (ok || resolution !== 'none') setDeleteTarget(null);
  };

  const dependents = deleteTarget && plan ? plan.activities.filter((a) => a.dependencyIds.includes(deleteTarget.id)) : [];

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 360px)');
    const apply = () => setCompactDate(media.matches);
    apply();
    media.addEventListener?.('change', apply);
    return () => media.removeEventListener?.('change', apply);
  }, []);

  useEffect(() => {
    if (!plan) {
      setDraftInfo(null);
      return;
    }
    let active = true;
    void store.getRecoveryDraft(plan.id).then((found) => {
      if (!active) return;
      const data = found?.data as { baseRevision?: number; savedAt?: number } | undefined;
      if (!data || typeof data.baseRevision !== 'number') {
        setDraftInfo(null);
        return;
      }
      setDraftInfo({ savedAt: data.savedAt ?? found!.updatedAt, stale: data.baseRevision !== plan.revision });
    });
    return () => {
      active = false;
    };
  }, [plan]);

  const resumeDraft = async () => {
    await startRecovery({});
  };

  const discardDraft = async () => {
    if (plan) await store.clearRecoveryDraft(plan.id);
    setDraftInfo(null);
  };

  const primaryAction = (() => {
    if (!plan) return null;
    if (focusActivity) {
      if (focusActivity.status === 'in-progress') {
        return { label: 'Mark as done', run: () => void store.setStatus(focusActivity.id, 'completed') };
      }
      if (next?.kind === 'wait') {
        return { label: 'Start early', run: () => void store.setStatus(focusActivity.id, 'in-progress') };
      }
      return { label: 'Start this', run: () => void store.setStatus(focusActivity.id, 'in-progress') };
    }
    if (missed) return { label: 'Mark as done', run: () => void store.setStatus(missed.id, 'completed') };
    if (next?.kind === 'free' || next?.kind === 'done') return { label: 'Add an activity', run: () => navigate('/activity/new') };
    return { label: 'View my day', run: () => setStatusOpen(true) };
  })();

  const completion =
    app.completion && plan && app.completion.planId === plan.id && app.completion.revision === plan.revision ? app.completion : null;

  return (
    <div className="screen today-screen">
      <div className="screen-header">
        <p className="eyebrow" data-time={formatTime(now, app.settings?.timeZone ?? 'UTC')}>
          Your day
        </p>
        <div className="date-strip">
          <button type="button" className="icon-btn" aria-label="Previous day" onClick={() => changeDate(addDaysLocal(app.planDate, -1))}>
            <Icon name="back" />
          </button>
          <label className="date-jump">
            <span className="visually-hidden">Choose a date</span>
            <h1>
              {app.planDate
                ? (compactDate ? formatCompactDate : formatLongDate)(app.planDate, plan?.timeZone ?? app.settings?.timeZone ?? 'UTC')
                : 'Today'}
            </h1>
            <Icon name="calendar" width={16} height={16} aria-hidden="true" />
            <input type="date" value={app.planDate} onChange={(e) => e.target.value && changeDate(e.target.value)} />
          </label>
          <button type="button" className="icon-btn" aria-label="Next day" onClick={() => changeDate(addDaysLocal(app.planDate, 1))}>
            <Icon name="forward" />
          </button>
        </div>
        <div className="today-toolbar">
          {app.planDate !== today ? (
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => changeDate(today)}>
              Back to today
            </button>
          ) : null}
          <span className="chip now-chip">
            <Icon name="clock" width={13} height={13} aria-hidden="true" /> {formatTime(now, app.settings?.timeZone ?? 'UTC')}
            {plan?.synthetic ? ' example time' : ' now'}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            aria-pressed={calm}
            onClick={() => void store.savePreferences({ calmMode: !calm }, { silent: true })}
          >
            Calm {calm ? 'on' : 'off'}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate('/focus')}>
            One step
          </button>
        </div>
      </div>

      {checkin && checkinActivity ? <CheckinCard plan={plan!} activity={checkinActivity} item={checkin} now={now} /> : null}

      {app.bootError ? (
        <div className="banner banner-danger" role="status">
          <div>
            <p className="banner-title">Storage problem</p>
            <p>{app.bootError}</p>
          </div>
        </div>
      ) : null}

      {app.storageMode === 'memory' ? (
        <div className="banner banner-warn" role="status">
          <div>
            <p className="banner-title">Changes may be lost</p>
            <p>Browser storage is unavailable, so this session is temporary. Export a backup before closing the tab.</p>
          </div>
        </div>
      ) : null}

      {app.settings && !app.settings.onboarded ? (
        <Onboarding
          onTryExample={() => setSampleOpen(true)}
          onOneStep={() => navigate('/focus')}
        />
      ) : null}

      {plan?.synthetic ? (
        <div className="banner banner-info" role="note">
          <div className="stack-sm">
            <p className="banner-title">Example day — not your real schedule</p>
            <p>
              This example runs on its own clock at {plan.demoNow ? formatTime(plan.demoNow, plan.timeZone) : 'a fixed time'} (your real time is{' '}
              {formatTime(realNow, plan.timeZone)}). It is isolated from your real days and can be restarted or removed at any time.
            </p>
            <div className="btn-row">
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setSampleOpen(true)}>
                Try another example
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmLeaveExample(true)}>
                Leave this example
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {completion ? (
        <section className="completion-card card" aria-labelledby="completion-heading">
          <p className="eyebrow">Plan updated</p>
          <h2 id="completion-heading">Your next step</h2>
          {completion.nextTitle ? (
            <p className="completion-step">
              {completion.nextTitle}
              {completion.nextAt ? <span className="muted"> · {formatTime(completion.nextAt, plan!.timeZone)}</span> : null}
            </p>
          ) : (
            <p className="completion-step">Nothing is scheduled next. Free time is allowed.</p>
          )}
          {completion.afterTitle ? (
            <p className="muted">
              After that: {completion.afterTitle}
              {completion.afterAt ? ` at ${formatTime(completion.afterAt, plan!.timeZone)}` : ''}.
            </p>
          ) : null}
          <div className="btn-row">
            {undo.allowed ? (
              <button type="button" className="btn btn-secondary" onClick={() => void store.undo()}>
                Undo
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary" onClick={() => store.dismissCompletion()}>
              View my updated day
            </button>
            <button type="button" className="btn btn-primary" onClick={() => navigate('/focus')}>
              Continue in One-Step
            </button>
          </div>
          {!undo.allowed && undo.reason ? <p className="faint">{undo.reason}</p> : null}
        </section>
      ) : null}

      {!completion && undo.allowed ? (
        <div className="undo-strip">
          <span className="undo-strip-label">Undo available</span>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => void store.undo()}>
            Undo
          </button>
          <details className="undo-help">
            <summary aria-label="What undo does">i</summary>
            <p>Your completed work is protected while you undo. The previous plan version is restored.</p>
          </details>
        </div>
      ) : null}

      {draftInfo ? (
        <div className={draftInfo.stale ? 'banner banner-warn' : 'banner banner-info'} role="status">
          <div className="stack-sm">
            <p className="banner-title">{draftInfo.stale ? 'An unfinished report is out of date' : 'You have an unfinished report'}</p>
            <p>
              {draftInfo.stale
                ? 'Your day changed since you started it. PlanShift will check it again before using anything.'
                : `Saved ${formatTime(draftInfo.savedAt, plan?.timeZone ?? 'UTC')}. Nothing has been changed yet.`}
            </p>
            <div className="btn-row">
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => void resumeDraft()}>
                Resume report
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => void discardDraft()}>
                Discard
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <div className="banner banner-danger" role="status">
          <div>
            <p className="banner-title">Some commitments overlap</p>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {conflicts.slice(0, 4).map((c, i) => (
                <li key={i}>{c.message}</li>
              ))}
            </ul>
            <p style={{ marginTop: 6 }}>PlanShift will not move a fixed commitment on its own. Change a time or report what happened.</p>
          </div>
        </div>
      ) : null}

      {connectionImpacts.length > 0 ? (
        <div className="banner banner-warn" role="status">
          <div>
            <p className="banner-title">A connection needs checking</p>
            {connectionImpacts.slice(0, 3).map(({ transport, impact }) => (
              <p key={`${transport.id}:${impact.activityId}`}>
                {transport.title}: {impact.message}
              </p>
            ))}
            <p className="faint">Times may be scheduled or expected, not live. Nothing downstream has been moved.</p>
          </div>
        </div>
      ) : null}

      {plan && plan.activities.length > 0 ? (
        <section className="today-create" aria-label="Create">
          <button type="button" className="btn btn-secondary" onClick={() => void openNewActivity()}>
            <Icon name="plus" width={18} height={18} aria-hidden="true" /> Add activity
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void openJourney()}>
            <Icon name="forward" width={18} height={18} aria-hidden="true" /> Plan a journey
          </button>
        </section>
      ) : null}

      {plan && plan.activities.length > 0 ? (
        <div className="today-layout">
          <div className="today-main stack">
            <section className="current-card" aria-labelledby="current-heading">
              <p className="eyebrow">
                {next?.kind === 'continue'
                  ? 'Now'
                  : next?.kind === 'start'
                    ? 'Ready now'
                    : missed
                      ? 'Not marked done'
                      : next?.kind === 'wait'
                        ? 'Next'
                        : next?.kind === 'free'
                          ? 'Free time'
                          : next?.kind === 'done'
                            ? 'Day complete'
                            : 'Needs a time'}
              </p>
              <h2 id="current-heading">
                {focusActivity?.title ??
                  missed?.title ??
                  (next?.kind === 'free'
                    ? 'You have some free time.'
                    : next?.kind === 'done'
                      ? 'Nothing left for today.'
                      : next?.kind === 'unresolved'
                        ? 'Some things still need a time.'
                        : next?.message ?? 'Nothing is planned yet.')}
              </h2>
              {focusActivity ? (
                <>
                  <p className="current-status">{currentStatus(plan, focusActivity, next?.kind ?? '', now)}</p>
                  {focusActivity.scheduled ? (
                    <p className="current-meta">
                      {formatRange(focusActivity.scheduled, plan.timeZone)} · {formatDuration(focusActivity.remainingMin)}
                      {focusActivity.priority === 'essential' ? ' · important' : ''}
                    </p>
                  ) : null}
                  {focusActivity.notes ? <p className="muted">{focusActivity.notes}</p> : null}
                  {focusActivity.status === 'in-progress' ? (
                    <p className="muted">Expected to finish around {focusActivity.scheduled ? formatTime(focusActivity.scheduled.end, plan.timeZone) : 'a later time'}.</p>
                  ) : null}
                  <p className="faint">
                    {focusActivity.dependencyIds.length > 0
                      ? `Only ready once ${focusActivity.dependencyIds.map((id) => plan.activities.find((a) => a.id === id)?.title ?? 'its prerequisite').join(', ')} ${focusActivity.dependencyIds.length === 1 ? 'is' : 'are'} done.`
                      : ''}
                  </p>
                </>
              ) : missed ? (
                <>
                  <p className="current-status">This activity hasn&apos;t been marked done. That is not a failure.</p>
                  <p className="current-meta">{missed.scheduled ? formatRange(missed.scheduled, plan.timeZone) : ''}</p>
                </>
              ) : (
                <>
                  <p className="current-status">{next?.message ?? 'Add something only if you want to.'}</p>
                  {next?.kind === 'wait' && next.at ? <p className="current-meta">Next commitment at {formatTime(next.at, plan.timeZone)}.</p> : null}
                  {next?.kind === 'unresolved' && plan ? (
                    <p className="current-meta">
                      {plan.activities
                        .filter((a) => a.status === 'deferred' || (a.status === 'planned' && !a.scheduled))
                        .slice(0, 3)
                        .map((a) => a.title)
                        .join(' · ') || 'Open the full day to see them.'}
                    </p>
                  ) : null}
                </>
              )}
              <div className="btn-row">
                {primaryAction ? (
                  <button type="button" className="btn btn-primary" onClick={primaryAction.run}>
                    {primaryAction.label}
                  </button>
                ) : null}
                {focusActivity ? (
                  <>
                    <button type="button" className="btn btn-secondary" onClick={() => void startRecovery({ activityId: focusActivity.id, kind: 'overrun' })}>
                      I need more time
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => void startRecovery({ activityId: focusActivity.id, kind: 'interrupted' })}>
                      I can&apos;t do this now
                    </button>
                  </>
                ) : null}
                {missed ? (
                  <>
                    <button type="button" className="btn btn-secondary" onClick={() => void startRecovery({ activityId: missed.id, kind: 'rescheduled' })}>
                      Reschedule
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => void store.setStatus(missed.id, 'skipped')}>
                      Leave it for now
                    </button>
                  </>
                ) : null}
                {next?.kind === 'unresolved' ? (
                  <button type="button" className="btn btn-secondary" onClick={() => setStatusOpen(true)}>
                    View the unresolved items
                  </button>
                ) : null}
              </div>
            </section>

            <button type="button" className="btn btn-secondary btn-block something-changed" onClick={() => void startRecovery()}>
              <Icon name="sparkle" width={20} height={20} aria-hidden="true" /> Something changed
            </button>
            <p className="faint center">Nothing moves until you approve it.</p>

            {upcoming.length > 0 ? (
              <section className="stack-sm" aria-labelledby="upcoming-heading">
                <h2 id="upcoming-heading">Coming up</h2>
                {upcoming.map((a) => (
                  <div key={a.id} className="upcoming-row">
                    <span className="upcoming-time">{a.scheduled ? formatTime(a.scheduled.start, plan.timeZone) : '—'}</span>
                    <span className="upcoming-title">{a.title}</span>
                    <span className="faint">{a.scheduled ? formatDuration(Math.round((a.scheduled.end - a.scheduled.start) / 60000)) : ''}</span>
                  </div>
                ))}
              </section>
            ) : null}

            <details className="card card-flat full-day" open={advanced} onToggle={() => undefined}>
              <summary>View full day ({plan.activities.length} activities)</summary>
              <div className="stack" style={{ marginTop: 12 }}>
                <Timeline
                  plan={plan}
                  now={now}
                  conflictIds={conflictIds}
                  onStatus={(id, status) => void store.setStatus(id, status)}
                  onEdit={(id) => navigate(`/activity/${id}`)}
                  onDelete={(id) => setDeleteTarget(plan.activities.find((a) => a.id === id) ?? null)}
                  onToggleLock={(id) => void store.toggleLock(id)}
                  hour12={app.settings?.hour12 ?? false}
                />
                <div className="btn-row">
                  <button type="button" className="btn btn-ghost" onClick={() => setConfirmDeleteDay(true)}>
                    Clear this day
                  </button>
                </div>
              </div>
            </details>

            {progressVisible ? (
              <div className="progress-block">
                <div className="row-between">
                  <span className="faint">
                    {progress.completed} of {progress.total} done
                  </span>
                  <span className="faint">Unfinished tasks are not failures.</span>
                </div>
                <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.completed} aria-label="Progress">
                  <span style={{ width: `${progress.total === 0 ? 0 : Math.round((progress.completed / progress.total) * 100)}%` }} />
                </div>
              </div>
            ) : null}
          </div>

          <aside className="today-rail">
            <section className="next-card" aria-labelledby="one-step-heading">
              <p className="eyebrow" id="one-step-heading">
                One step at a time
              </p>
              <h2 className="next-title">{focusActivity?.title ?? (next?.kind === 'done' ? 'Nothing left to do' : 'Take it one step at a time')}</h2>
              <p className="next-meta">{next?.kind === 'free' ? 'Free time is allowed. Nothing will be invented to fill it.' : next?.message}</p>
              <button type="button" className="btn btn-secondary btn-block" onClick={() => navigate('/focus')}>
                <Icon name="focus" width={18} height={18} aria-hidden="true" /> Open One-Step mode
              </button>
            </section>

            <details className="status-menu card card-flat" open={statusOpen} onToggle={(e) => setStatusOpen((e.target as HTMLDetailsElement).open)}>
              <summary>Status and offline info</summary>
              <dl className="stack-sm" style={{ marginTop: 10 }}>
                <div className="kv">
                  <dt>Connection</dt>
                  <dd>{app.online ? 'Online' : 'Offline — saved plans still work'}</dd>
                </div>
                <div className="kv">
                  <dt>Offline app</dt>
                  <dd>{offlineReady ? 'Ready' : 'Still preparing'}</dd>
                </div>
                <div className="kv">
                  <dt>Storage</dt>
                  <dd>{app.storageMode === 'indexeddb' ? 'Saved in this browser' : 'Temporary only'}</dd>
                </div>
                <div className="kv">
                  <dt>AI</dt>
                  <dd>
                    {!prefs?.aiEnabled
                      ? 'Off in Settings'
                      : app.capabilities?.aiEnabled
                        ? app.capabilities.aiAuthorized
                          ? 'Available'
                          : 'Needs a demo code'
                        : 'Not available here'}
                  </dd>
                </div>
              </dl>
            </details>
          </aside>
        </div>
      ) : (
        <EmptyState
          title="Nothing is planned yet."
          actions={
            <>
              <button type="button" className="btn btn-primary" onClick={() => void openNewActivity()}>
                Add an activity
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => void openJourney()}>
                Plan a journey
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => navigate('/routines')}>
                Use a routine
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setSampleOpen(true)}>
                Try an example day
              </button>
            </>
          }
        >
          <p>Add a commitment or a task. You do not need a detailed schedule to explore PlanShift.</p>
          <p className="faint">Examples are clearly labelled and never mixed into your real days.</p>
        </EmptyState>
      )}

      {sampleOpen ? (
        <Sheet
          title="Try an example day"
          description="Choose a travel, time, resource, or uncertainty scenario. Each example starts on a fixed example clock and opens at the moment something changes. Your real plans are never overwritten."
          onClose={() => setSampleOpen(false)}
        >
          <div className="stack">
            {[...SAMPLE_FIXTURES]
              .sort((a, b) => {
                const rank = (fixture: (typeof SAMPLE_FIXTURES)[number]) =>
                  fixture.featured ? (fixture.featuredRank ?? 99) : 1000;
                return rank(a) - rank(b);
              })
              .map((f) => (
              <div key={f.id} className="card card-flat stack-sm">
                {f.tag ? <span className="eyebrow">{f.tag}</span> : null}
                <strong>{f.name}</strong>
                <span className="muted">{f.description}</span>
                <span className="field-help">{f.outcomeHint}</span>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={async () => {
                      const ok = await store.startSample(f.id);
                      if (ok) {
                        setSampleOpen(false);
                        navigate('/recovery');
                      }
                    }}
                  >
                    Start this example
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={async () => {
                      const ok = await store.loadSample(f.id);
                      if (ok) setSampleOpen(false);
                    }}
                  >
                    Just load the day
                  </button>
                </div>
              </div>
              ))}
          </div>
        </Sheet>
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          title={`Delete “${deleteTarget.title}”?`}
          danger
          confirmLabel={dependents.length > 0 ? 'Delete and remove links' : 'Delete activity'}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleDelete(dependents.length > 0 ? 'remove-links' : 'none')}
          body={
            <div className="stack-sm">
              <p>This removes it from this day. Earlier versions stay in History.</p>
              {dependents.length > 0 ? (
                <>
                  <p>
                    These activities depend on it: {dependents.map((d) => `“${d.title}”`).join(', ')}.
                  </p>
                  <div className="btn-row">
                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => void handleDelete('defer-dependents')}>
                      Delete and leave dependents unscheduled
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          }
        />
      ) : null}

      {confirmDeleteDay && plan ? (
        <ConfirmDialog
          title="Clear this day?"
          danger
          confirmLabel="Clear activities"
          onCancel={() => setConfirmDeleteDay(false)}
          onConfirm={() => {
            setConfirmDeleteDay(false);
            void store.deleteDay();
          }}
          body={
            <div className="stack-sm">
              <p>All activities and resources for {formatLongDate(plan.localDate, plan.timeZone)} will be removed from the current version.</p>
              <p>Previous versions stay in History, so this can be restored.</p>
            </div>
          }
        />
      ) : null}

      {confirmLeaveExample && plan ? (
        <ConfirmDialog
          title="Leave this example?"
          confirmLabel="Remove the example"
          onCancel={() => setConfirmLeaveExample(false)}
          onConfirm={() => {
            setConfirmLeaveExample(false);
            void store.deleteDay();
          }}
          body={
            <div className="stack-sm">
              <p>This removes the example activities from this day. Your real plans on other days are not touched.</p>
              <p>You can start any example again from Today.</p>
            </div>
          }
        />
      ) : null}

      <p className="visually-hidden">Day ends at {plan ? formatDuration(Math.round((plan.horizon.end - plan.horizon.start) / 60000)) : ''}.</p>
    </div>
  );
}
