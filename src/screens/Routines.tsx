import { useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { formatDuration, formatTime } from '../domain/time';
import type { Routine } from '../domain/schemas';

export function RoutinesScreen() {
  const app = useApp();
  const plan = app.plan;
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<Routine | null>(null);

  const previewResult = preview ? store.previewRoutine(preview) : null;

  return (
    <div className="screen">
      <div className="screen-header">
        <p className="eyebrow">Reusable</p>
        <h1>Routines</h1>
        <p className="muted">Save a group of activities once, then add it to any day. You always see a preview first.</p>
      </div>

      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
          <Icon name="plus" width={18} height={18} aria-hidden="true" /> Create from this day
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/')}>
          Back to Today
        </button>
      </div>

      {app.routines.length === 0 ? (
        <EmptyState icon="routines" title="No routines yet">
          <p>Open a day with a few activities, then create a routine from them. Templates are copies: changing one never changes earlier days.</p>
        </EmptyState>
      ) : (
        <ul className="list-plain">
          {app.routines.map((r) => (
            <li key={r.id} className="card stack-sm">
              <div className="row-between">
                <div className="stack-sm">
                  <strong>{r.name}</strong>
                  <span className="muted">
                    {r.activities.length} activities
                    {r.description ? ` · ${r.description}` : ''}
                  </span>
                </div>
                <div className="btn-row">
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => setPreview(r)}>
                    Preview
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete routine ${r.name}`}
                    onClick={() => void store.deleteRoutine(r.id)}
                  >
                    <Icon name="trash" />
                  </button>
                </div>
              </div>
              <ul className="field-help" style={{ margin: 0, paddingLeft: 18 }}>
                {r.activities.slice(0, 6).map((a) => (
                  <li key={a.id}>
                    {a.title} · {a.durationMin} min{a.startOffsetMin !== null ? ` · from day start +${a.startOffsetMin} min` : ''}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {createOpen && plan ? (
        <Sheet
          title="Create a routine"
          description={`Choose activities from ${plan.localDate}. They are copied as a template; this day stays unchanged.`}
          onClose={() => setCreateOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!name.trim() || selected.length === 0}
                onClick={async () => {
                  await store.createRoutineFromPlan(name.trim(), selected);
                  setName('');
                  setSelected([]);
                  setCreateOpen(false);
                }}
              >
                Save routine
              </button>
            </>
          }
        >
          <div className="field">
            <label htmlFor="routineName">Routine name</label>
            <input id="routineName" type="text" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Morning routine" />
          </div>
          {plan.activities.length === 0 ? <p className="muted">This day has no activities yet.</p> : null}
          <div className="stack-sm">
            {plan.activities.map((a) => (
              <label key={a.id} className="checkbox">
                <input
                  type="checkbox"
                  checked={selected.includes(a.id)}
                  onChange={(e) => setSelected(e.target.checked ? [...selected, a.id] : selected.filter((id) => id !== a.id))}
                />
                <span>{a.title}</span>
              </label>
            ))}
          </div>
        </Sheet>
      ) : null}

      {preview && previewResult ? (
        <Sheet
          title={`Preview: ${preview.name}`}
          description="Nothing is added until you confirm. Times are relative to the day you apply it to."
          onClose={() => setPreview(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setPreview(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  const ok = await store.applyRoutine(preview);
                  if (ok) {
                    setPreview(null);
                    navigate('/');
                  }
                }}
              >
                Add to this day
              </button>
            </>
          }
        >
          {previewResult.issues.length > 0 ? (
            <div className="banner banner-warn" role="status">
              <div>
                <p className="banner-title">Possible conflicts</p>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {previewResult.issues.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
          <ul className="list-plain">
            {previewResult.activities.map((a) => (
              <li key={a.id} className="card card-flat">
                <div className="row-between">
                  <strong>{a.title}</strong>
                  <span className="muted">
                    {a.scheduled ? `${formatTime(a.scheduled.start, plan?.timeZone ?? 'UTC')}–${formatTime(a.scheduled.end, plan?.timeZone ?? 'UTC')}` : 'Not scheduled'} · {formatDuration(a.durationMin)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Sheet>
      ) : null}
    </div>
  );
}
