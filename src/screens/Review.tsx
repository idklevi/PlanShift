import { useRef, useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { Icon } from '../components/Icon';
import { explainProposal, recommendationReason } from '../domain/explain';
import { optionsFor } from '../domain/planner';
import { formatDuration, formatRange, formatTime } from '../domain/time';
import type { Change } from '../domain/schemas';

function changeTitle(c: Change): string {
  return c.after?.title ?? c.before?.title ?? 'Activity';
}

function minutesOf(interval: { start: number; end: number } | null): number {
  return interval ? Math.round((interval.end - interval.start) / 60000) : 0;
}

function changeTimes(c: Change, tz: string): string {
  const before = c.before?.scheduled ? formatRange(c.before.scheduled, tz) : 'not scheduled';
  const after = c.after?.scheduled ? formatRange(c.after.scheduled, tz) : 'not scheduled';
  if (c.kind === 'add') return `Added at ${after}`;
  if (c.kind === 'cancel') return `${before} → ${c.after?.status === 'skipped' ? 'not done' : 'cancelled'}`;
  if (c.kind === 'defer') return `${before} → left off for now`;
  if (c.kind === 'extend') {
    const extra = minutesOf(c.after?.scheduled ?? null) - minutesOf(c.before?.scheduled ?? null);
    return `Previously ended at ${formatTime(c.before?.scheduled?.end ?? 0, tz)}. Now ends at ${formatTime(c.after?.scheduled?.end ?? 0, tz)}. ${formatDuration(extra)} longer.`;
  }
  if (c.kind === 'shorten') {
    const removed = minutesOf(c.before?.scheduled ?? null) - minutesOf(c.after?.scheduled ?? null);
    return `${before} → ${after} · ${formatDuration(removed)} shorter`;
  }
  if (c.kind === 'move') {
    const beforeStart = c.before?.scheduled?.start ?? 0;
    const afterStart = c.after?.scheduled?.start ?? 0;
    const direction = afterStart < beforeStart ? 'Moved earlier' : 'Moved later';
    const delta = Math.abs(Math.round((afterStart - beforeStart) / 60000));
    return `${before} → ${after} · ${direction}${delta > 0 ? ` by ${formatDuration(delta)}` : ''}`;
  }
  return `${before} → ${after}`;
}

const KIND_LABEL: Record<string, string> = {
  move: 'Moved',
  extend: 'Extended',
  shorten: 'Shorter',
  defer: 'Left off',
  cancel: 'Cancelled',
  add: 'New',
  replace: 'Alternative',
  conflict: 'Overlap',
  unchanged: 'Unchanged',
};

export function ReviewScreen() {
  const app = useApp();
  const [working, setWorking] = useState(false);
  const [showOther, setShowOther] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const otherRef = useRef<HTMLDetailsElement>(null);
  const recovery = app.recovery;
  const plan = app.plan;
  const advanced = app.settings?.defaultPreferences.experience === 'advanced';

  if (!recovery || !plan) {
    return (
      <div className="screen screen--narrow">
        <h1>No plan to review</h1>
        <p className="muted">Report a change first, then review the suggested plan.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/recovery')}>
          Report a change
        </button>
      </div>
    );
  }

  const selected = recovery.proposals.find((p) => p.id === recovery.selectedId) ?? recovery.proposals[0] ?? null;
  const alternatives = recovery.proposals.filter((p) => p.id !== selected?.id);
  const stale = selected ? plan.revision !== selected.baseRevision : false;
  const explanation = selected ? explainProposal(selected, plan.timeZone) : null;
  const changed = selected ? selected.changes.filter((c) => c.kind !== 'unchanged' && c.kind !== 'conflict') : [];
  const conflicts = selected ? selected.changes.filter((c) => c.kind === 'conflict') : [];
  const conflictsMoved = conflicts.some(
    (c) =>
      c.before?.scheduled &&
      c.after?.scheduled &&
      (c.before.scheduled.start !== c.after.scheduled.start || c.before.scheduled.end !== c.after.scheduled.end),
  );
  const noChanges = changed.length === 0 && (selected?.unresolved.length ?? 0) === 0;
  const protectedKept = selected
    ? selected.changes.filter((c) => c.kind === 'unchanged' && (c.after?.flexibility === 'fixed' || c.after?.locked))
    : [];
  const now = store.nowForPlan(plan);

  const accept = async () => {
    if (!selected) return;
    setWorking(true);
    const ok = await store.acceptSelectedProposal();
    setWorking(false);
    if (ok) navigate('/');
  };

  const recordOnly = async () => {
    setWorking(true);
    const ok = await store.recordDisruptionOnly();
    setWorking(false);
    if (ok) navigate('/');
  };

  const checkAgain = () => {
    if (!recovery.disruption) return;
    const result = store.computeProposals(recovery.disruption);
    setNotice(result.ok ? 'Checked against the latest version of your day.' : result.error);
  };

  const keepPlan = async () => {
    if (plan) await store.clearRecoveryDraft(plan.id);
    store.closeRecovery();
    navigate('/');
  };

  return (
    <div className="screen screen--narrow focus-flow">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Back to the change form" onClick={() => navigate('/recovery')}>
          <Icon name="back" />
        </button>
        <div className="stack-sm">
          <p className="eyebrow">Review</p>
          <h1>Here is a way forward</h1>
        </div>
      </div>

      {recovery.baseConflicts.length > 0 ? (
        <div className="banner banner-warn" role="status">
          <div>
            <p className="banner-title">The day already had overlaps before this change</p>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {recovery.baseConflicts.slice(0, 4).map((c, i) => (
                <li key={i}>{c.message}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {stale ? (
        <div className="banner banner-danger" role="status">
          <div className="stack-sm">
            <p className="banner-title">Your schedule changed while you were reviewing</p>
            <p>PlanShift will not apply an old suggestion. Check it again against the current day.</p>
            <button type="button" className="btn btn-sm btn-secondary" onClick={checkAgain}>
              Check again
            </button>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div className="banner banner-info" role="status">
          {notice}
        </div>
      ) : null}

      {selected && explanation ? (
        <>
          <section className="card stack" aria-labelledby="summary-heading">
            <p className="eyebrow">Recommended plan</p>
            <h2 id="summary-heading">{explanation.headline}</h2>
            <p className="muted">{recommendationReason(selected)}</p>
            {selected.status === 'partial' ? (
              <p className="banner banner-warn" role="status">
                Some activities still need a time. You can use this partial plan, or go back and change the report.
              </p>
            ) : null}
            {selected.status === 'infeasible' ? (
              <div className="banner banner-danger" role="status">
                <div>
                  <p className="banner-title">This cannot be made valid automatically</p>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                    {selected.hardViolations.slice(0, 6).map((v) => (
                      <li key={v}>{v}</li>
                    ))}
                  </ul>
                  <p>PlanShift will not pretend a broken schedule is valid. Edit one of the conflicting activities, or record what happened.</p>
                </div>
              </div>
            ) : null}
            <p className="faint">Checked against your fixed commitments, completed work and time limits.</p>
          </section>

          {protectedKept.length > 0 ? (
            <section className="stack-sm" aria-labelledby="kept-heading">
              <h2 id="kept-heading">Stays unchanged</h2>
              <div className="stack-sm">
                {protectedKept.map((c) => (
                  <div key={c.activityId} className="kept-row">
                    <span>{changeTitle(c)}</span>
                    <span className="muted">{c.after?.scheduled ? formatRange(c.after.scheduled, plan.timeZone) : 'unchanged'}</span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className="stack-sm" aria-labelledby="changes-heading">
            <h2 id="changes-heading">{conflicts.length > 0 && changed.length === 0 ? 'What needs your decision' : 'What changes'}</h2>
            {changed.length === 0 && conflicts.length === 0 ? <p className="muted">Nothing needs to move. The current plan still fits.</p> : null}
            {changed.length === 0 && conflicts.length > 0 ? (
              <p className="muted">
                {conflictsMoved
                  ? 'The attempted change still leaves an overlap. Edit one of the commitments below.'
                  : 'No activity times change. The overlap below is why this plan needs your decision.'}
              </p>
            ) : null}
            {conflicts.map((c) => {
              const text = explanation.perChange.find((x) => x.activityId === c.activityId)?.text;
              const interval = c.after?.scheduled ?? c.before?.scheduled ?? null;
              const intervalText =
                c.before?.scheduled &&
                c.after?.scheduled &&
                (c.before.scheduled.start !== c.after.scheduled.start || c.before.scheduled.end !== c.after.scheduled.end)
                  ? `${formatRange(c.before.scheduled, plan.timeZone)} → ${formatRange(c.after.scheduled, plan.timeZone)}`
                  : interval
                    ? formatRange(interval, plan.timeZone)
                    : 'No time set';
              return (
                <div key={c.activityId} className="diff-row" data-kind="conflict">
                  <span className="diff-title">
                    {changeTitle(c)} <span className="chip">Overlap</span>
                  </span>
                  <span className="diff-text">{intervalText} · still overlaps another fixed commitment.</span>
                  {text ? <span className="diff-text faint">{text}</span> : null}
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    style={{ justifySelf: 'start', marginTop: 6 }}
                    onClick={() => navigate(`/activity/${c.activityId}`)}
                  >
                    Edit {changeTitle(c)}
                  </button>
                </div>
              );
            })}
            {changed.map((c) => {
              const text = explanation.perChange.find((x) => x.activityId === c.activityId)?.text;
              return (
                <div key={c.activityId} className="diff-row" data-kind={c.kind}>
                  <span className="diff-title">
                    {changeTitle(c)} <span className="chip">{KIND_LABEL[c.kind] ?? c.kind}</span>
                  </span>
                  <span className="diff-text">{changeTimes(c, plan.timeZone)}</span>
                  {text ? <span className="diff-text faint">{text}</span> : null}
                </div>
              );
            })}
            {conflicts.length > 0 ? (
              <p className="field-help">These rows are the reason this plan cannot be accepted automatically. Choose another option or edit the times before accepting.</p>
            ) : null}
          </section>

          {selected.unresolved.length > 0 ? (
            <section className="stack-sm" aria-labelledby="unresolved-heading">
              <h2 id="unresolved-heading">Still needs a time</h2>
              {selected.unresolved.map((u) => {
                const a = selected.candidate.activities.find((x) => x.id === u.activityId);
                return (
                  <div key={u.activityId} className="card card-flat stack-sm">
                    <strong>{a?.title ?? 'Activity'}</strong>
                    <p className="muted">
                      {u.reason === 'deadline_impossible'
                        ? 'It cannot finish before its finish-by time.'
                        : u.reason === 'dependency_blocked'
                          ? 'Something it depends on is not done or has no time.'
                          : u.reason === 'resource_unavailable'
                            ? 'Something it needs is not available.'
                            : u.reason === 'resource_unknown'
                              ? 'Something it needs is unavailable, and you do not know when it returns.'
                              : u.reason === 'capacity_exceeded'
                                ? 'It does not fit before the time you want to stop.'
                                : u.reason === 'duration_too_long'
                                  ? 'It is longer than the free gaps left.'
                                  : u.reason === 'user_deferred'
                                    ? 'It is left off for now.'
                                    : 'There is no workable time for it today.'}
                    </p>
                    <ul className="field-help" style={{ margin: 0, paddingLeft: 18 }}>
                      {(u.options.length > 0 ? u.options : optionsFor(u.reason)).map((o) => (
                        <li key={o}>{o}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              <p className="faint">Nothing is deleted. Activities that cannot be placed stay off the schedule until you decide.</p>
            </section>
          ) : null}

          <details className="card card-flat" ref={otherRef} open={showOther} onToggle={(e) => setShowOther((e.target as HTMLDetailsElement).open)}>
            <summary>Show other options ({alternatives.length})</summary>
            <div className="stack" style={{ marginTop: 12 }}>
              {alternatives.length === 0 ? <p className="muted">No other valid option was found.</p> : null}
              {alternatives.map((p) => {
                const facts = explainProposal(p, plan.timeZone);
                return (
                  <div key={p.id} className="card card-flat stack-sm">
                    <div className="row-between">
                      <strong>{p.strategyLabel}</strong>
                      {p.status === 'partial' ? <span className="chip chip-essential">Partial</span> : null}
                      {p.status === 'infeasible' ? <span className="chip chip-conflict">Conflict</span> : null}
                    </div>
                    <p className="option-facts">{facts.facts.join(' · ')}.</p>
                    <p className="field-help">{facts.headline}</p>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => {
                        store.selectProposal(p.id);
                        setShowOther(false);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      Use this option
                    </button>
                  </div>
                );
              })}
            </div>
          </details>

          {explanation.nextAction ? (
            <div className="banner banner-info" role="status">
              <div>
                <p className="banner-title">Your next step after this</p>
                <p>{explanation.nextAction}</p>
              </div>
            </div>
          ) : null}

          {advanced ? (
            <details className="card card-flat" open={advancedOpen} onToggle={(e) => setAdvancedOpen((e.target as HTMLDetailsElement).open)}>
              <summary>Advanced details</summary>
              <div className="stack-sm" style={{ marginTop: 10 }}>
                <p className="faint">Strategy: {selected.strategyLabel}. Status: {selected.status}. Base revision: {selected.baseRevision}.</p>
                <p className="faint">Score: {JSON.stringify(selected.scoreBreakdown)}</p>
                {selected.truncated ? <p className="faint">The search was bounded; a better plan may exist outside the search limit.</p> : null}
                <p className="faint">
                  A partial result means the planner could not place every activity within its limits. It does not prove the schedule is mathematically impossible.
                </p>
              </div>
            </details>
          ) : null}

          <div className="stack-sm">
            {selected.status === 'infeasible' ? (
              <button type="button" className="btn btn-primary btn-block" onClick={() => void recordOnly()} disabled={working}>
                Keep my plan and record what happened
              </button>
            ) : noChanges ? (
              <button type="button" className="btn btn-primary btn-block" onClick={() => void keepPlan()}>
                Keep the current plan
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-block"
                style={{ minHeight: 52 }}
                onClick={() => void accept()}
                disabled={working || stale || app.busy}
              >
                {working ? 'Saving…' : selected.status === 'partial' ? 'Use this partial plan' : 'Use this plan'}
              </button>
            )}
            <div className="btn-row" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="btn btn-ghost" onClick={() => navigate('/recovery')}>
                Change the report
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => void keepPlan()}>
                Keep my original plan
              </button>
            </div>
            <p className="faint">
              Nothing is saved until you choose. Times are shown in {plan.timeZone}; it is {formatTime(now, plan.timeZone)} on this plan&apos;s clock.
            </p>
          </div>
        </>
      ) : (
        <div className="banner banner-warn" role="status">
          <div className="stack-sm">
            <p className="banner-title">No options were produced</p>
            <p>{recovery.error ?? 'Try a different report, or edit the affected activities.'}</p>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => navigate('/recovery')}>
              Change the report
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
