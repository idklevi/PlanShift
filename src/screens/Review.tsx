import { useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { Icon } from '../components/Icon';
import { explainProposal } from '../domain/explain';
import { optionsFor } from '../domain/planner';
import { formatRange, formatTime } from '../domain/time';
import type { Change } from '../domain/schemas';

function changeTitle(c: Change): string {
  return c.after?.title ?? c.before?.title ?? 'Activity';
}

function changeTimes(c: Change, tz: string): string {
  const before = c.before?.scheduled ? formatRange(c.before.scheduled, tz) : 'not scheduled';
  const after = c.after?.scheduled ? formatRange(c.after.scheduled, tz) : 'not scheduled';
  if (c.kind === 'add') return `Added at ${after}`;
  if (c.kind === 'cancel') return `${before} → ${c.after?.status === 'skipped' ? 'missed' : 'cancelled'}`;
  if (c.kind === 'defer') return `${before} → left off`;
  return `${before} → ${after}`;
}

export function ReviewScreen() {
  const app = useApp();
  const [showAll, setShowAll] = useState(false);
  const [working, setWorking] = useState(false);
  const recovery = app.recovery;
  const plan = app.plan;

  if (!recovery || !plan) {
    return (
      <div className="screen screen--narrow">
        <h1>No options to review</h1>
        <p className="muted">Report a change first, then review the calculated options.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/recovery')}>
          Report a change
        </button>
      </div>
    );
  }

  const visible = recovery.proposals.slice(0, showAll ? recovery.proposals.length : plan.preferences.maxChoices);
  const selected = recovery.proposals.find((p) => p.id === recovery.selectedId) ?? recovery.proposals[0] ?? null;
  const stale = selected ? plan.revision !== selected.baseRevision : false;
  const explanation = selected ? explainProposal(selected, plan.timeZone) : null;
  const changed = selected ? selected.changes.filter((c) => c.kind !== 'unchanged') : [];
  const noChanges = changed.length === 0 && (selected?.unresolved.length ?? 0) === 0;
  const conflictRows = selected ? selected.changes.filter((c) => c.kind === 'conflict') : [];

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

  return (
    <div className="screen screen--narrow">
      <div className="row">
        <button
          type="button"
          className="icon-btn"
          aria-label="Back to the change form"
          onClick={() => navigate('/recovery')}
        >
          <Icon name="back" />
        </button>
        <div className="stack-sm">
          <p className="eyebrow">Review</p>
          <h1>What still works today</h1>
        </div>
      </div>

      {recovery.baseConflicts.length > 0 ? (
        <div className="banner banner-warn" role="status">
          <div>
            <p className="banner-title">The plan already had overlaps before this change</p>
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
          <div>
            <p className="banner-title">This suggestion is out of date</p>
            <p>The plan changed after these options were calculated. Recalculate so nothing is applied to the wrong version.</p>
          </div>
        </div>
      ) : null}

      {selected && explanation ? (
        <>
          <section className="card stack" aria-labelledby="summary-heading">
            <h2 id="summary-heading">{explanation.headline}</h2>
            <p className="muted">{explanation.facts.join(' · ')}.</p>
            <div className="row">
              {selected.status === 'partial' ? <span className="chip chip-essential">Some items still need a decision</span> : null}
              {selected.status === 'valid' ? <span className="chip chip-completed">No hard conflicts</span> : null}
              {selected.status === 'infeasible' ? <span className="chip chip-conflict">Cannot be saved as it is</span> : null}
              {selected.truncated ? <span className="chip">Search was bounded; results may be limited</span> : null}
            </div>
          </section>

          <section className="stack-sm" aria-labelledby="options-heading">
            <h2 id="options-heading">Options</h2>
            <p className="faint">These are calculated locally from your constraints. Each keeps fixed and completed work intact.</p>
            {visible.map((p) => {
              const facts = explainProposal(p, plan.timeZone);
              const active = p.id === selected.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="option-card"
                  aria-pressed={active}
                  onClick={() => store.selectProposal(p.id)}
                >
                  <div className="row-between">
                    <h3>{p.strategyLabel}</h3>
                    {p.status === 'partial' ? <span className="chip chip-essential">Partial</span> : null}
                    {p.status === 'infeasible' ? <span className="chip chip-conflict">Conflict</span> : null}
                  </div>
                  <p className="option-facts">{facts.facts.join(' · ')}.</p>
                  {p.unresolved.length > 0 ? <p className="option-facts">{p.unresolved.length} item(s) still need a decision.</p> : null}
                </button>
              );
            })}
            {recovery.proposals.length > visible.length ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAll(true)}>
                Show {recovery.proposals.length - visible.length} more option(s)
              </button>
            ) : null}
          </section>

          {selected.status === 'infeasible' ? (
            <div className="banner banner-danger" role="status">
              <div>
                <p className="banner-title">This cannot be made valid automatically</p>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {selected.hardViolations.slice(0, 6).map((v) => (
                    <li key={v}>{v}</li>
                  ))}
                </ul>
                <p>You can record the change and keep deciding, or go back and adjust the times. PlanShift will not pretend a broken schedule is valid.</p>
              </div>
            </div>
          ) : null}

          <section className="stack-sm" aria-labelledby="changes-heading">
            <h2 id="changes-heading">What changes</h2>
            {changed.length === 0 ? <p className="muted">Nothing needs to move. The current plan still fits.</p> : null}
            {changed.map((c) => {
              const text = explanation.perChange.find((x) => x.activityId === c.activityId)?.text;
              return (
                <div key={c.activityId} className="diff-row" data-kind={c.kind}>
                  <span className="diff-title">
                    {changeTitle(c)}{' '}
                    <span className="chip">
                      {c.kind === 'move'
                        ? 'Moved'
                        : c.kind === 'shorten'
                          ? 'Shorter'
                          : c.kind === 'defer'
                            ? 'Left off'
                            : c.kind === 'cancel'
                              ? 'Cancelled/missed'
                              : c.kind === 'add'
                                ? 'New'
                                : c.kind === 'replace'
                                  ? 'Alternative'
                                  : c.kind === 'conflict'
                                    ? 'Overlap'
                                    : c.kind}
                    </span>
                  </span>
                  <span className="diff-text">{changeTimes(c, plan.timeZone)}</span>
                  {text ? <span className="diff-text">{text}</span> : null}
                </div>
              );
            })}
            {conflictRows.length > 0 ? (
              <p className="faint">Rows marked “Overlap” still collide. Choose another option or edit the times before accepting.</p>
            ) : null}
          </section>

          {selected.unresolved.length > 0 ? (
            <section className="stack-sm" aria-labelledby="unresolved-heading">
              <h2 id="unresolved-heading">Still needs a decision</h2>
              {selected.unresolved.map((u) => {
                const a = selected.candidate.activities.find((x) => x.id === u.activityId);
                return (
                  <div key={u.activityId} className="card card-flat stack-sm">
                    <strong>{a?.title ?? 'Activity'}</strong>
                    <p className="muted">
                      {u.reason === 'deadline_impossible'
                        ? 'It cannot finish before its finish-by time.'
                        : u.reason === 'dependency_blocked'
                          ? 'Something it depends on is not done.'
                          : u.reason === 'resource_unavailable'
                            ? 'Something it needs is not available.'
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
              <p className="faint">You can accept a partial plan: those items stay off the schedule, and nothing is silently deleted.</p>
            </section>
          ) : null}

          {explanation.preserved.length > 0 ? (
            <section className="stack-sm" aria-labelledby="kept-heading">
              <h2 id="kept-heading">Kept as it is</h2>
              <p className="muted">{explanation.preserved.join(' · ')}{explanation.preserved.length >= 12 ? ' …' : ''}</p>
            </section>
          ) : null}

          {explanation.nextAction ? (
            <div className="banner banner-info" role="status">
              <div>
                <p className="banner-title">Next action after approval</p>
                <p>{explanation.nextAction}</p>
              </div>
            </div>
          ) : null}

          <div className="stack-sm">
            {noChanges ? (
              <button type="button" className="btn btn-primary btn-block" onClick={() => { store.closeRecovery(); navigate('/'); }}>
                Keep the current plan
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-block"
                style={{ minHeight: 52 }}
                onClick={() => void accept()}
                disabled={working || stale || selected.status === 'infeasible' || app.busy}
              >
                {working ? 'Saving…' : selected.status === 'partial' ? 'Accept this partial plan' : 'Accept this plan'}
              </button>
            )}
            {selected.status === 'infeasible' ? (
              <button type="button" className="btn btn-secondary btn-block" onClick={() => void recordOnly()} disabled={working}>
                Record the change only (keep the current plan)
              </button>
            ) : null}
            <div className="btn-row" style={{ justifyContent: 'space-between' }}>
              <button type="button" className="btn btn-ghost" onClick={() => navigate('/recovery')}>
                Change the report
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => { store.closeRecovery(); navigate('/'); }}>
                Keep the old plan
              </button>
            </div>
            <p className="faint">
              Nothing is saved until you press accept. After accepting you can undo from the banner on Today or from History.
            </p>
            <p className="faint">
              Times are shown in {plan.timeZone}. Current time {formatTime(Date.now(), plan.timeZone)}.
            </p>
          </div>
        </>
      ) : (
        <div className="banner banner-warn" role="status">
          <div>
            <p className="banner-title">No options were produced</p>
            <p>{recovery.error ?? 'Try a different report, or edit the affected activities.'}</p>
          </div>
        </div>
      )}
    </div>
  );
}
