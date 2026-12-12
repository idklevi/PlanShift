import { useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { StatusBanner } from '../components/StatusBanner';
import { Timeline } from '../components/Timeline';
import { SAMPLE_FIXTURES } from '../data/seed';
import { nextActionFor, progressOf } from '../domain/planner';
import { detectConflicts } from '../domain/validate';
import { addDaysLocal, formatDuration, formatLongDate, formatTime, localDateOf } from '../domain/time';
import type { Activity } from '../domain/schemas';
import { useClock } from '../hooks/useClock';
import { useOfflineReady } from '../hooks/useOfflineReady';

export function TodayScreen() {
  const app = useApp();
  const now = useClock(20000);
  const offlineReady = useOfflineReady();
  const [sampleOpen, setSampleOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null);
  const [confirmDeleteDay, setConfirmDeleteDay] = useState(false);
  const plan = app.plan;

  const conflicts = plan ? detectConflicts(plan) : [];
  const conflictIds = new Set(conflicts.flatMap((c) => c.activityIds));
  const next = plan ? nextActionFor(plan, now) : null;
  const progress = plan ? progressOf(plan) : { completed: 0, total: 0 };
  const today = localDateOf(now, app.settings?.timeZone ?? 'UTC');

  const changeDate = (date: string) => {
    void store.loadDate(date);
  };

  const startRecovery = async () => {
    const ok = await store.beginRecovery();
    if (ok) navigate('/recovery');
  };

  const handleDelete = async (resolution: 'none' | 'remove-links' | 'defer-dependents') => {
    if (!deleteTarget) return;
    const ok = await store.deleteActivity(deleteTarget.id, resolution);
    if (ok || resolution !== 'none') setDeleteTarget(null);
  };

  const dependents = deleteTarget && plan ? plan.activities.filter((a) => a.dependencyIds.includes(deleteTarget.id)) : [];

  return (
    <div className="screen">
      <div className="screen-header">
        <p className="eyebrow">Your day</p>
        <div className="date-strip">
          <button type="button" className="icon-btn" aria-label="Previous day" onClick={() => changeDate(addDaysLocal(app.planDate, -1))}>
            <Icon name="back" />
          </button>
          <h1>{app.planDate ? formatLongDate(app.planDate, plan?.timeZone ?? app.settings?.timeZone ?? 'UTC') : 'Today'}</h1>
          <button type="button" className="icon-btn" aria-label="Next day" onClick={() => changeDate(addDaysLocal(app.planDate, 1))}>
            <Icon name="forward" />
          </button>
        </div>
        <div className="row">
          {app.planDate !== today ? (
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => changeDate(today)}>
              Back to today
            </button>
          ) : null}
          <label className="field" style={{ flex: '0 0 auto' }}>
            <span className="visually-hidden">Choose a date</span>
            <input
              type="date"
              value={app.planDate}
              onChange={(e) => e.target.value && changeDate(e.target.value)}
              style={{ minHeight: 40, padding: '6px 10px', width: 'auto' }}
            />
          </label>
          <span className="chip">
            <Icon name="clock" width={13} height={13} aria-hidden="true" /> {formatTime(now, app.settings?.timeZone ?? 'UTC')} now
          </span>
        </div>
        <StatusBanner />
      </div>

      {app.bootError ? (
        <div className="banner banner-danger" role="status">
          <div>
            <p className="banner-title">Storage problem</p>
            <p>{app.bootError}</p>
          </div>
        </div>
      ) : null}

      {!app.online && !offlineReady ? (
        <div className="banner banner-warn" role="status">
          <div>
            <p className="banner-title">Offline</p>
            <p>You can keep editing this saved day. If this is the first time you opened PlanShift, some parts may not load until you reconnect once.</p>
          </div>
        </div>
      ) : null}

      {app.lastUndo && app.lastUndo.planId === plan?.id ? (
        <div className="banner banner-info" role="status">
          <div className="row-between" style={{ width: '100%' }}>
            <div>
              <p className="banner-title">Plan updated</p>
              <p>Your completed work and protected commitments were kept.</p>
            </div>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => void store.undo()}>
              Undo
            </button>
          </div>
        </div>
      ) : null}

      {plan?.synthetic ? (
        <div className="banner" role="note">
          <div>
            <p className="banner-title">Synthetic sample day</p>
            <p>This is example data for demonstration, not a real schedule. Edit, replace or delete it freely.</p>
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
            <p style={{ marginTop: 6 }}>PlanShift will not move a fixed commitment on its own. Report a change or edit the times.</p>
          </div>
        </div>
      ) : null}

      {plan && plan.activities.length > 0 ? (
        <div className="today-layout">
          <div className="today-main stack">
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

            <div className="row">
              <button type="button" className="btn btn-secondary" onClick={() => navigate('/activity/new')}>
                <Icon name="plus" width={18} height={18} aria-hidden="true" /> Add activity
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDeleteDay(true)}>
                Clear this day
              </button>
            </div>
          </div>

          <aside className="today-rail">
            <section className="next-card" aria-labelledby="next-heading">
              <p className="eyebrow" id="next-heading">
                {next?.kind === 'done' ? 'Day complete' : 'Next action'}
              </p>
              {next && next.activityId ? (
                <>
                  <h2 className="next-title">{plan.activities.find((a) => a.id === next.activityId)?.title ?? next.message}</h2>
                  <p className="next-meta">
                    {next.kind === 'continue' ? 'In progress' : next.kind === 'start' ? 'Ready to start' : 'Coming up'}
                    {next.at ? ` · ${formatTime(next.at, plan.timeZone)}` : ''}
                  </p>
                </>
              ) : (
                <>
                  <h2 className="next-title">{next?.kind === 'done' ? 'Nothing left to do' : next?.kind === 'unresolved' ? 'Some items need a decision' : 'Free time'}</h2>
                  <p className="next-meta">{next?.message}</p>
                </>
              )}
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={() => navigate('/focus')}>
                  <Icon name="focus" width={18} height={18} aria-hidden="true" /> One step at a time
                </button>
              </div>
              <div className="stack-sm" style={{ marginTop: 4 }}>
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
            </section>

            <button type="button" className="btn btn-block btn-primary" onClick={() => void startRecovery()} style={{ minHeight: 54 }}>
              <Icon name="sparkle" width={20} height={20} aria-hidden="true" /> Something changed
            </button>
            <p className="faint" style={{ textAlign: 'center' }}>
              Nothing moves until you approve it.
            </p>
          </aside>
        </div>
      ) : (
        <EmptyState
          title={plan ? 'Nothing planned for this day yet' : 'Start with your own day'}
          actions={
            <>
              <button type="button" className="btn btn-primary" onClick={() => navigate('/activity/new')}>
                Add activity
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setSampleOpen(true)}>
                Use a sample day
              </button>
            </>
          }
        >
          <p>Add a commitment or a task. You can add fixed appointments, flexible work, or anything that only needs doing sometime today.</p>
          <p className="faint">Sample days are clearly marked as synthetic and can be deleted at any time.</p>
        </EmptyState>
      )}

      {sampleOpen ? (
        <Sheet title="Use a sample day" description="These are synthetic examples. They are labelled in the app and can be deleted." onClose={() => setSampleOpen(false)}>
          <div className="stack">
            {SAMPLE_FIXTURES.map((f) => (
              <div key={f.id} className="card card-flat">
                <div className="row-between">
                  <div className="stack-sm" style={{ flex: 1 }}>
                    <strong>{f.name}</strong>
                    <span className="muted">{f.description}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={async () => {
                      const ok = await store.loadSample(f.id);
                      if (ok) setSampleOpen(false);
                    }}
                  >
                    Add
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
              <p>Previous versions stay in History, so this can be restored. Completed records are removed from the current plan only.</p>
            </div>
          }
        />
      ) : null}

      <p className="visually-hidden">Day ends at {plan ? formatDuration(Math.round((plan.horizon.end - plan.horizon.start) / 60000)) : ''}.</p>
    </div>
  );
}
