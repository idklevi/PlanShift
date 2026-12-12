import { useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { Sheet } from '../components/Sheet';
import { downloadICS, exportPlanICS } from '../integrations/calendar';
import { formatRange, formatTime } from '../domain/time';
import type { Plan, Revision } from '../domain/schemas';

const KIND_LABEL: Record<Revision['kind'], string> = {
  create: 'Created',
  edit: 'Edited',
  recovery: 'Recovery',
  undo: 'Undo',
  restore: 'Restored',
};

function changedCount(r: Revision): number {
  if (!r.before) return r.after.activities.length;
  const before = new Map(r.before.activities.map((a) => [a.id, JSON.stringify(a)]));
  const after = new Map(r.after.activities.map((a) => [a.id, JSON.stringify(a)]));
  let n = 0;
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    if (before.get(id) !== after.get(id)) n++;
  }
  return n;
}

export function HistoryScreen() {
  const app = useApp();
  const plan = app.plan;
  const [viewing, setViewing] = useState<Plan | null>(null);
  const [restoring, setRestoring] = useState<Plan | null>(null);

  if (!plan) {
    return (
      <div className="screen">
        <h1>History</h1>
        <EmptyState title="No day is open">
          <p>Open a day from Today to see its earlier versions.</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
            Go to Today
          </button>
        </EmptyState>
      </div>
    );
  }

  const revisions = [...app.revisions].sort((a, b) => b.revision - a.revision);
  const latest = revisions[0];

  return (
    <div className="screen">
      <div className="screen-header">
        <p className="eyebrow">{plan.localDate}</p>
        <h1>History</h1>
        <p className="muted">Every accepted change is kept here. Undo adds a new version; it never deletes history.</p>
      </div>

      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={() => void store.undo()} disabled={!latest || latest.revision !== plan.revision}>
          Undo the last change
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => downloadICS(`planshift-${plan.localDate}.ics`, exportPlanICS(plan))}
        >
          Export day as .ics
        </button>
      </div>
      <p className="faint">
        The .ics file has stable event IDs and UTC times. Re-importing an updated file into another calendar may create duplicates; PlanShift
        cannot control how other apps handle updates.
      </p>

      {revisions.length === 0 ? (
        <EmptyState title="No versions yet">
          <p>Edits and accepted recoveries will appear here.</p>
        </EmptyState>
      ) : (
        <ol className="list-plain">
          {revisions.map((r) => (
            <li key={r.id} className="card stack-sm">
              <div className="row-between">
                <div className="stack-sm">
                  <strong>
                    v{r.revision} · {KIND_LABEL[r.kind]}
                    {r.revision === plan.revision ? ' · current' : ''}
                  </strong>
                  <span className="muted">
                    {formatTime(r.committedAt, plan.timeZone)} · {changedCount(r)} activities changed
                  </span>
                  {r.summary ? <span className="faint">{r.summary}</span> : null}
                </div>
                <div className="btn-row">
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => setViewing(r.after)}>
                    View
                  </button>
                  {r.revision !== plan.revision ? (
                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => setRestoring(r.after)}>
                      Restore
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {viewing ? (
        <Sheet title={`Version ${viewing.revision}`} description="This is a read-only snapshot." onClose={() => setViewing(null)}>
          {viewing.activities.length === 0 ? <p className="muted">No activities in this version.</p> : null}
          <ul className="list-plain">
            {[...viewing.activities]
              .sort((a, b) => (a.scheduled?.start ?? Number.MAX_SAFE_INTEGER) - (b.scheduled?.start ?? Number.MAX_SAFE_INTEGER))
              .map((a) => (
                <li key={a.id} className="kv">
                  <span>
                    {a.title} <span className="faint">({a.status})</span>
                  </span>
                  <span>{a.scheduled ? formatRange(a.scheduled, viewing.timeZone) : '—'}</span>
                </li>
              ))}
          </ul>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => downloadICS(`planshift-${viewing.localDate}-v${viewing.revision}.ics`, exportPlanICS(viewing))}
          >
            Export this version as .ics
          </button>
        </Sheet>
      ) : null}

      {restoring ? (
        <ConfirmDialog
          title={`Restore version ${restoring.revision}?`}
          confirmLabel="Restore as a new version"
          onCancel={() => setRestoring(null)}
          onConfirm={() => {
            void store.restoreRevision(restoring);
            setRestoring(null);
          }}
          body={
            <div className="stack-sm">
              <p>This replaces the current schedule with an earlier version and keeps everything in history.</p>
              <p>Work completed after that version will be marked as it was then. Check the day afterwards.</p>
            </div>
          }
        />
      ) : null}
    </div>
  );
}
