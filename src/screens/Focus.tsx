import { useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { Icon } from '../components/Icon';
import { nextActionFor, progressOf } from '../domain/planner';
import { formatDuration, formatRange, formatTime } from '../domain/time';
import { useClock } from '../hooks/useClock';

export function FocusScreen() {
  const app = useApp();
  const now = useClock(10000);
  const [spoken, setSpoken] = useState<string | null>(null);
  const plan = app.plan;

  if (!plan) {
    return (
      <div className="screen screen--narrow">
        <h1>No day is open</h1>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
          Go to Today
        </button>
      </div>
    );
  }

  const next = nextActionFor(plan, now);
  const activity = next.activityId ? plan.activities.find((a) => a.id === next.activityId) ?? null : null;
  const progress = progressOf(plan);
  const remaining =
    activity?.scheduled && now < activity.scheduled.end ? Math.round((activity.scheduled.end - now) / 60000) : null;
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const speak = () => {
    if (!activity || !canSpeak) return;
    const text = `${activity.title}. ${activity.scheduled ? `From ${formatTime(activity.scheduled.start, plan.timeZone)} to ${formatTime(activity.scheduled.end, plan.timeZone)}.` : ''}`;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => setSpoken(null);
    setSpoken('Reading aloud…');
    window.speechSynthesis.speak(utterance);
  };

  const somethingChanged = async () => {
    const ok = await store.beginRecovery();
    if (ok) navigate('/recovery');
  };

  return (
    <div className="screen screen--narrow">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Back to the day" onClick={() => navigate('/')}>
          <Icon name="back" />
        </button>
        <p className="eyebrow">One step at a time</p>
      </div>

      <div className="next-card">
        <p className="eyebrow">{next.kind === 'done' ? 'Day complete' : next.kind === 'unresolved' ? 'Needs a decision' : next.kind === 'wait' ? 'Next' : 'Now'}</p>
        <h1 className="next-title">{activity?.title ?? (next.kind === 'done' ? 'Nothing left for today' : next.kind === 'unresolved' ? 'Some items are waiting' : next.message)}</h1>
        {activity?.scheduled ? (
          <p className="next-meta">
            {formatRange(activity.scheduled, plan.timeZone)} · {formatDuration(Math.round((activity.scheduled.end - activity.scheduled.start) / 60000))}
          </p>
        ) : null}
        {remaining !== null ? (
          <p className="next-meta" aria-live="off">
            About {remaining} minute{remaining === 1 ? '' : 's'} left in this block. This is an estimate from the clock, not an alarm.
          </p>
        ) : null}
        {activity?.notes ? <p className="muted">{activity.notes}</p> : null}
        {activity?.dependencyIds.length ? (
          <p className="faint">
            Only ready once {activity.dependencyIds.map((id) => plan.activities.find((a) => a.id === id)?.title ?? 'its prerequisite').join(', ')} {activity.dependencyIds.length === 1 ? 'is' : 'are'} done.
          </p>
        ) : null}
        {next.kind === 'unresolved' ? <p className="muted">You can leave these for later. Nothing is overdue because of this screen.</p> : null}
      </div>

      {activity ? (
        <div className="stack">
          {activity.status === 'in-progress' ? (
            <button type="button" className="btn btn-primary btn-block" style={{ minHeight: 56 }} onClick={() => void store.setStatus(activity.id, 'planned')}>
              <Icon name="pause" width={18} height={18} aria-hidden="true" /> Pause and keep the remaining time
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-block" style={{ minHeight: 56 }} onClick={() => void store.setStatus(activity.id, 'in-progress')}>
              <Icon name="play" width={18} height={18} aria-hidden="true" /> Start this
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-block" onClick={() => void store.setStatus(activity.id, 'completed')}>
            <Icon name="check" width={18} height={18} aria-hidden="true" /> Done
          </button>
          <div className="btn-row">
            <button type="button" className="btn btn-ghost" onClick={() => void somethingChanged()}>
              Something changed
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void store.setStatus(activity.id, 'skipped')}>
              Skip for today
            </button>
            {canSpeak ? (
              <button type="button" className="btn btn-ghost" onClick={speak}>
                Read aloud
              </button>
            ) : null}
          </div>
          {spoken ? <p className="faint" role="status">{spoken}</p> : null}
        </div>
      ) : (
        <div className="stack">
          <button type="button" className="btn btn-primary btn-block" onClick={() => navigate('/')}>
            Back to the day
          </button>
          <button type="button" className="btn btn-secondary btn-block" onClick={() => void somethingChanged()}>
            Something changed
          </button>
        </div>
      )}

      <p className="faint">
        {progress.completed} of {progress.total} done. PlanShift never marks things complete for you, and it cannot guarantee notifications while
        the app is closed.
      </p>
    </div>
  );
}
