import { useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { Icon } from '../components/Icon';
import { nextActionFor, progressOf } from '../domain/planner';
import { detectConflicts } from '../domain/validate';
import { formatDuration, formatRange, formatTime } from '../domain/time';
import { usePlanNow } from '../hooks/usePlanNow';
import type { Activity } from '../domain/schemas';

function serviceIdentity(t: NonNullable<Activity['transport']>): string {
  const name = t.serviceName && t.serviceName !== t.serviceNumber ? t.serviceName : null;
  return [t.serviceNumber, name].filter(Boolean).join(' · ');
}

export function FocusScreen() {
  const app = useApp();
  const now = usePlanNow(10000);
  const [spoken, setSpoken] = useState<string | null>(null);
  const plan = app.plan;
  const prefs = app.settings?.defaultPreferences;
  const calm = Boolean(prefs?.calmMode);

  if (!plan) {
    return (
      <div className="screen screen--narrow">
        <h1>Nothing is planned yet.</h1>
        <p className="muted">Add an activity first, or go back to Today.</p>
        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={() => navigate('/activity/new')}>
            Add an activity
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/')}>
            Go to Today
          </button>
        </div>
      </div>
    );
  }

  const next = nextActionFor(plan, now);
  const activity = next.activityId ? plan.activities.find((a) => a.id === next.activityId) ?? null : null;
  const progress = progressOf(plan);
  const conflicts = detectConflicts(plan);
  const conflictForActivity = activity ? conflicts.find((c) => c.activityIds.includes(activity.id)) : undefined;
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const missed = plan.activities
    .filter((a) => a.status === 'planned' && a.scheduled && a.scheduled.end < now)
    .sort((a, b) => (b.scheduled?.end ?? 0) - (a.scheduled?.end ?? 0))[0] ?? null;

  const focus: Activity | null = activity ?? (next.kind === 'unresolved' ? missed : null);

  const later = plan.activities
    .filter(
      (a) =>
        a.id !== focus?.id &&
        a.status !== 'completed' &&
        a.status !== 'cancelled' &&
        a.status !== 'skipped' &&
        a.scheduled &&
        a.scheduled.start > now,
    )
    .sort((a, b) => a.scheduled!.start - b.scheduled!.start)[0] ?? null;

  const speak = () => {
    if (!focus || !canSpeak) return;
    const text = `${focus.title}. ${
      focus.scheduled ? `Expected to finish at ${formatTime(focus.scheduled.end, plan.timeZone)}.` : ''
    } ${later ? `After that, ${later.title} at ${formatTime(later.scheduled!.start, plan.timeZone)}.` : ''}`;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => setSpoken(null);
    setSpoken('Reading aloud…');
    window.speechSynthesis.speak(utterance);
  };

  const somethingChanged = async (context: Parameters<typeof store.beginRecovery>[0] = {}) => {
    const ok = await store.beginRecovery(context);
    if (ok) navigate('/recovery');
  };

  const primary = (() => {
    if (!focus) {
      if (next.kind === 'free') return { label: 'See my free time', run: () => navigate('/') };
      if (next.kind === 'done') return { label: 'View my day', run: () => navigate('/') };
      return { label: 'View my day', run: () => navigate('/') };
    }
    if (focus.status === 'in-progress') {
      return { label: 'Mark as done', run: () => void store.setStatus(focus.id, 'completed') };
    }
    if (focus.transport) {
      return { label: 'I’m on my way', run: () => void store.recordCheckin(focus.id, 'on-my-way') };
    }
    if (focus.status === 'planned' && focus.scheduled && now >= focus.scheduled.end) {
      return { label: 'Mark as done', run: () => void store.setStatus(focus.id, 'completed') };
    }
    return { label: 'Start this', run: () => void store.setStatus(focus.id, 'in-progress') };
  })();

  return (
    <div className="screen screen--narrow focus-flow one-step">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Back to the day" onClick={() => navigate('/')}>
          <Icon name="back" />
        </button>
        <p className="eyebrow">One step at a time</p>
      </div>

      {conflictForActivity ? (
        <div className="banner banner-danger" role="status">
          <div className="stack-sm">
            <p className="banner-title">This time overlaps another commitment</p>
            <p>{conflictForActivity.message} PlanShift will not choose which one to move for you.</p>
            <div className="btn-row">
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => void somethingChanged({ activityId: focus?.id, kind: 'rescheduled' })}>
                Check what changed
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate('/')}>
                View my day
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <section className="one-step-card" aria-labelledby="step-heading">
        <p className="eyebrow">
          {next.kind === 'continue'
            ? 'Your next step'
            : next.kind === 'start'
              ? 'Ready now'
              : focus && focus.status === 'planned' && focus.scheduled && now >= focus.scheduled.end
                ? 'Not marked done'
                : next.kind === 'wait'
                  ? 'Coming up'
                  : next.kind === 'free'
                    ? 'Free time'
                    : next.kind === 'done'
                      ? 'Day complete'
                      : 'Needs a time'}
        </p>
        <h1 id="step-heading">
          {focus?.title ??
            (next.kind === 'free'
              ? 'You have some free time.'
              : next.kind === 'done'
                ? 'Nothing left for today.'
                : next.kind === 'unresolved'
                  ? 'Some things still need a time.'
                  : next.message)}
        </h1>
        {focus ? (
          <>
            <p className="one-step-status">
              {focus.status === 'in-progress'
                ? focus.scheduled
                  ? `Expected to finish at ${formatTime(focus.scheduled.end, plan.timeZone)}.`
                  : 'In progress.'
                : focus.scheduled
                  ? focus.scheduled.end < now
                    ? "This activity hasn't been marked done. That is not a failure."
                    : `${formatRange(focus.scheduled, plan.timeZone)} · ${formatDuration(focus.remainingMin)}`
                  : 'No time set.'}
            </p>
            {focus.notes ? <p className="muted">{focus.notes}</p> : null}
            {focus.transport ? (
              <p className="transport-freshness">
                {serviceIdentity(focus.transport) ? `${serviceIdentity(focus.transport)} · ` : ''}
                {focus.transport.from.name} → {focus.transport.to.name} · {focus.transport.status.replaceAll('-', ' ')}
                {focus.transport.delayMin ? ` · ${focus.transport.delayMin} min late` : ''}
              </p>
            ) : null}
            {focus.dependencyIds.length > 0 ? (
              <p className="faint">
                Only ready once {focus.dependencyIds.map((id) => plan.activities.find((a) => a.id === id)?.title ?? 'its prerequisite').join(', ')}{' '}
                {focus.dependencyIds.length === 1 ? 'is' : 'are'} done.
              </p>
            ) : null}
          </>
        ) : (
          <p className="one-step-status">{next.message}</p>
        )}
        {later ? (
          <p className="one-step-after">
            After that: <strong>{later.title}</strong>
            {later.scheduled ? ` at ${formatTime(later.scheduled.start, plan.timeZone)}` : ''}.
          </p>
        ) : null}
      </section>

      <div className="stack">
        <button type="button" className="btn btn-primary btn-block one-step-primary" onClick={primary.run}>
          <Icon name={focus?.status === 'in-progress' ? 'check' : 'play'} width={20} height={20} aria-hidden="true" />
          {primary.label}
        </button>

        {focus?.transport ? (
          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={() => void somethingChanged({ activityId: focus.id, kind: 'missed' })}>
              I missed it
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => void somethingChanged({ activityId: focus.id, kind: 'delay' })}>
              It&apos;s delayed
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void somethingChanged()}>
              Something changed
            </button>
          </div>
        ) : focus ? (
          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={() => void somethingChanged({ activityId: focus.id, kind: 'overrun' })}>
              I need more time
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => void somethingChanged({ activityId: focus.id, kind: 'interrupted' })}>
              I can&apos;t do this now
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void somethingChanged()}>
              Something changed
            </button>
          </div>
        ) : (
          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={() => void somethingChanged()}>
              Something changed
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/')}>
              View my day
            </button>
          </div>
        )}

        {focus && canSpeak ? (
          <button type="button" className="btn btn-ghost" onClick={speak}>
            Read this aloud
          </button>
        ) : null}
        {spoken ? <p className="faint" role="status">{spoken}</p> : null}
        {!canSpeak ? <p className="faint">Read-aloud is not available in this browser. Everything else works.</p> : null}
      </div>

      {!calm && prefs?.progressVisible ? (
        <p className="faint">
          {progress.completed} of {progress.total} done. PlanShift never marks things complete for you.
        </p>
      ) : null}
      <p className="faint">
        There is no countdown here. If something takes longer than planned, use “I need more time” and PlanShift will check the rest of the day.
      </p>
    </div>
  );
}
