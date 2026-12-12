import { useEffect, useMemo, useState } from 'react';
import { goBack, navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Icon } from '../components/Icon';
import type { Activity, Category, Priority } from '../domain/schemas';
import { LIMITS } from '../domain/schemas';
import { formatTime, wallToEpoch } from '../domain/time';
import { detectConflicts } from '../domain/validate';

interface FormState {
  title: string;
  notes: string;
  category: Category;
  priority: Priority;
  flexibility: Activity['flexibility'];
  startTime: string;
  durationMin: string;
  minDurationMin: string;
  canShorten: boolean;
  deadlineTime: string;
  locked: boolean;
  bufferBefore: string;
  bufferAfter: string;
  dependencyIds: string[];
  resourceIds: string[];
  location: string;
  windowFrom: string;
  windowTo: string;
  protectedBreak: boolean;
}

function hhmm(epoch: number, tz: string): string {
  return formatTime(epoch, tz, false);
}

function formFrom(a: Activity | null, tz: string): FormState {
  if (!a) {
    return {
      title: '',
      notes: '',
      category: 'personal',
      priority: 'important',
      flexibility: 'flexible',
      startTime: '',
      durationMin: '30',
      minDurationMin: '0',
      canShorten: false,
      deadlineTime: '',
      locked: false,
      bufferBefore: '0',
      bufferAfter: '0',
      dependencyIds: [],
      resourceIds: [],
      location: '',
      windowFrom: '',
      windowTo: '',
      protectedBreak: false,
    };
  }
  return {
    title: a.title,
    notes: a.notes,
    category: a.category,
    priority: a.priority,
    flexibility: a.flexibility,
    startTime: a.scheduled ? hhmm(a.scheduled.start, tz) : '',
    durationMin: String(a.remainingMin || a.durationMin),
    minDurationMin: String(a.minDurationMin),
    canShorten: a.canShorten,
    deadlineTime: a.deadline ? hhmm(a.deadline, tz) : '',
    locked: a.locked,
    bufferBefore: String(a.bufferBeforeMin),
    bufferAfter: String(a.bufferAfterMin),
    dependencyIds: [...a.dependencyIds],
    resourceIds: [...a.resourceIds],
    location: a.locationId ?? '',
    windowFrom: a.allowedWindows[0] ? hhmm(a.allowedWindows[0].start, tz) : '',
    windowTo: a.allowedWindows[0] ? hhmm(a.allowedWindows[0].end, tz) : '',
    protectedBreak: a.locked && a.category === 'rest',
  };
}

export function PlanEditor({ activityId }: { activityId?: string }) {
  const app = useApp();
  const plan = app.plan;
  const tz = plan?.timeZone ?? app.settings?.timeZone ?? 'UTC';
  const existing = useMemo(() => plan?.activities.find((a) => a.id === activityId) ?? null, [plan, activityId]);
  const [form, setForm] = useState<FormState>(() => formFrom(existing, tz));
  const [advanced, setAdvanced] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [ambiguousChoice, setAmbiguousChoice] = useState<'earlier' | 'later' | null>(null);
  const [ambiguous, setAmbiguous] = useState<{ earlier: number; later: number } | null>(null);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [newResource, setNewResource] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedDraft, setSavedDraft] = useState<{ form: FormState; advanced: boolean; savedAt: number } | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);
  const draftKey = plan ? `planshift:editor:${plan.id}:${activityId ?? 'new'}` : '';
  const initialJson = useMemo(() => JSON.stringify(formFrom(existing, tz)), [existing, tz]);

  useEffect(() => {
    if (!draftKey) return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { form?: FormState; advanced?: boolean; savedAt?: number };
        if (parsed.form && JSON.stringify(parsed.form) !== initialJson) {
          setSavedDraft({ form: parsed.form, advanced: Boolean(parsed.advanced), savedAt: parsed.savedAt ?? Date.now() });
        }
      }
    } catch {
      // Unsaved-work recovery is optional; ignore unreadable drafts.
    }
    setDraftChecked(true);
  }, [draftKey, initialJson]);

  useEffect(() => {
    if (!draftKey || !draftChecked || JSON.stringify(form) === initialJson) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify({ form, advanced, savedAt: Date.now() }));
      } catch {
        // Storage can be full or blocked; saving the activity still works.
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [form, advanced, draftKey, draftChecked, initialJson]);

  if (!plan) {
    return (
      <div className="screen screen--narrow">
        <h1>No day is open</h1>
        <p className="muted">Open Today and add an activity first.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
          Go to Today
        </button>
      </div>
    );
  }

  if (existing?.status === 'completed') {
    return (
      <div className="screen screen--narrow">
        <h1>{existing.title}</h1>
        <div className="banner banner-info">
          <p>Completed work is kept as it is. PlanShift does not edit or move it after it is done.</p>
        </div>
        <p className="muted">
          Recorded {existing.actualStart ? formatTime(existing.actualStart, tz) : ''}–{existing.actualEnd ? formatTime(existing.actualEnd, tz) : ''}.
        </p>
        <button type="button" className="btn btn-secondary" onClick={() => goBack('/')}>
          Back to the day
        </button>
      </div>
    );
  }

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setAmbiguous(null);
    setAmbiguousChoice(null);
  };

  const parseTime = (value: string, label: string, allowAmbiguous: boolean): { epoch: number | null; error: string | null } => {
    if (!value) return { epoch: null, error: null };
    const result = wallToEpoch(plan.localDate, value, tz);
    if (result.problem === 'nonexistent') {
      return { epoch: null, error: `${label}: ${value} does not exist on this day because the clocks change. Choose another time.` };
    }
    if (result.problem === 'invalid') return { epoch: null, error: `${label}: use a valid time.` };
    if (result.problem === 'ambiguous' && result.alternativeEpoch !== undefined) {
      if (!allowAmbiguous) {
        return { epoch: result.epoch, error: null };
      }
      if (!ambiguousChoice) {
        setAmbiguous({ earlier: result.epoch!, later: result.alternativeEpoch });
        return { epoch: null, error: `${label}: ${value} happens twice on this day (clocks change). Choose which one you mean.` };
      }
      return { epoch: ambiguousChoice === 'earlier' ? result.epoch : result.alternativeEpoch, error: null };
    }
    return { epoch: result.epoch, error: null };
  };

  const buildActivity = (): { activity: Activity | null; errors: string[] } => {
    const errs: string[] = [];
    const title = form.title.trim();
    if (!title) errs.push('Give the activity a title.');
    if (title.length > LIMITS.title) errs.push(`Titles can be up to ${LIMITS.title} characters.`);
    const duration = Number(form.durationMin);
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isInteger(duration)) errs.push('Duration must be a whole number of minutes above zero.');
    if (duration > 1440) errs.push('A single activity can last at most 24 hours.');
    const minDuration = Number(form.minDurationMin || 0);
    if (!Number.isFinite(minDuration) || minDuration < 0) errs.push('Minimum duration must be zero or more minutes.');
    if (minDuration > duration) errs.push('Minimum duration cannot be longer than the duration.');
    if (form.canShorten && minDuration <= 0) errs.push('If an activity can be shortened, set a minimum duration above zero.');

    const start = parseTime(form.startTime, 'Start', true);
    if (start.error) errs.push(start.error);
    const deadline = parseTime(form.deadlineTime, 'Finish by', false);
    if (deadline.error) errs.push(deadline.error);
    const windowFrom = parseTime(form.windowFrom, 'Window start', false);
    const windowTo = parseTime(form.windowTo, 'Window end', false);
    if (windowFrom.error) errs.push(windowFrom.error);
    if (windowTo.error) errs.push(windowTo.error);
    if ((windowFrom.epoch && !windowTo.epoch) || (!windowFrom.epoch && windowTo.epoch)) errs.push('Set both ends of the allowed window, or neither.');
    if (windowFrom.epoch && windowTo.epoch && windowTo.epoch <= windowFrom.epoch) errs.push('The allowed window must end after it starts.');

    if (errs.length > 0) return { activity: null, errors: errs };

    const durationMs = Math.round(duration) * 60000;
    let scheduled: Activity['scheduled'] = null;
    if (form.flexibility !== 'anytime' && start.epoch !== null) {
      scheduled = { start: start.epoch, end: start.epoch + durationMs };
    }
    if (scheduled && deadline.epoch !== null && scheduled.end > deadline.epoch) {
      errs.push('This finishes after its finish-by time. Shorten it, start earlier, or change the finish time.');
    }
    if (errs.length > 0) return { activity: null, errors: errs };

    const base: Activity = existing
      ? { ...existing }
      : {
          id: 'draft',
          planId: plan.id,
          title,
          notes: '',
          category: 'personal',
          status: 'planned',
          priority: 'important',
          flexibility: 'flexible',
          locked: false,
          preferredStart: null,
          scheduled: null,
          durationMin: 30,
          minDurationMin: 0,
          remainingMin: 30,
          earliestStart: null,
          deadline: null,
          allowedWindows: [],
          canShorten: false,
          canSplit: false,
          minChunkMin: 15,
          dependencyIds: [],
          resourceIds: [],
          alternatives: [],
          locationId: null,
          bufferBeforeMin: 0,
          bufferAfterMin: 0,
          actualStart: null,
          actualEnd: null,
          blocks: [],
          source: 'manual',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };

    const activity: Activity = {
      ...base,
      title,
      notes: form.notes.slice(0, LIMITS.notes),
      category: form.protectedBreak ? 'rest' : form.category,
      priority: form.protectedBreak ? 'essential' : form.priority,
      flexibility: form.protectedBreak ? 'fixed' : form.flexibility,
      locked: form.protectedBreak ? true : form.locked,
      scheduled,
      preferredStart: scheduled?.start ?? null,
      durationMin: Math.round(duration),
      remainingMin: existing ? Math.min(Math.round(duration), existing.remainingMin || Math.round(duration)) : Math.round(duration),
      minDurationMin: Math.round(minDuration),
      canShorten: form.canShorten,
      deadline: deadline.epoch,
      allowedWindows: windowFrom.epoch && windowTo.epoch ? [{ start: windowFrom.epoch, end: windowTo.epoch }] : [],
      bufferBeforeMin: Math.max(0, Math.min(240, Number(form.bufferBefore) || 0)),
      bufferAfterMin: Math.max(0, Math.min(240, Number(form.bufferAfter) || 0)),
      dependencyIds: form.dependencyIds.filter((id) => id !== base.id),
      resourceIds: form.resourceIds,
      locationId: form.location.trim() ? form.location.trim().slice(0, 60) : null,
      updatedAt: Date.now(),
    };
    return { activity, errors: [] };
  };

  const save = async (allowConflicts = false) => {
    setSaving(true);
    try {
      const built = buildActivity();
      setErrors(built.errors);
      if (!built.activity) return;
      const structural = store.validateDraft(built.activity);
      const cycle = structural.find((i) => i.code === 'dependency_cycle');
      if (cycle) {
        setErrors([cycle.message]);
        return;
      }
      if (existing) {
        const ok = await store.updateActivity(built.activity, { allowConflicts });
        if (ok) {
          localStorage.removeItem(draftKey);
          goBack('/');
        }
      } else {
        const created = await store.addActivity({
          title: built.activity.title,
          notes: built.activity.notes,
          category: built.activity.category,
          priority: built.activity.priority,
          flexibility: built.activity.flexibility,
          durationMin: built.activity.durationMin,
          minDurationMin: built.activity.minDurationMin,
          canShorten: built.activity.canShorten,
          scheduled: built.activity.scheduled,
          deadline: built.activity.deadline,
          allowedWindows: built.activity.allowedWindows,
          locked: built.activity.locked,
          bufferBeforeMin: built.activity.bufferBeforeMin,
          bufferAfterMin: built.activity.bufferAfterMin,
          dependencyIds: built.activity.dependencyIds,
          resourceIds: built.activity.resourceIds,
          locationId: built.activity.locationId,
        });
        if (created) {
          localStorage.removeItem(draftKey);
          goBack('/');
        }
      }
      if (!allowConflicts) {
        const probe = { ...plan, activities: existing ? plan.activities.map((a) => (a.id === existing.id ? built.activity! : a)) : [...plan.activities, built.activity] };
        const found = detectConflicts(probe);
        if (found.length > 0) setConflicts(found.map((c) => c.message));
      }
    } finally {
      setSaving(false);
    }
  };

  const addResource = async () => {
    const name = newResource.trim();
    if (!name) return;
    const r = await store.addResource(name);
    if (r) {
      update('resourceIds', [...form.resourceIds, r.id]);
      setNewResource('');
    }
  };

  const others = plan.activities.filter((a) => a.id !== existing?.id);

  return (
    <div className="screen screen--narrow">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Back" onClick={() => goBack('/')}>
          <Icon name="back" />
        </button>
        <h1>{existing ? 'Edit activity' : 'New activity'}</h1>
      </div>

      {savedDraft ? (
        <div className="banner banner-info" role="status">
          <div className="stack-sm">
            <p className="banner-title">You have unsaved changes from earlier</p>
            <p className="faint">Saved {formatTime(savedDraft.savedAt, tz)}. Restore them, or keep editing the saved activity.</p>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => {
                  setForm(savedDraft.form);
                  setAdvanced(savedDraft.advanced);
                  setSavedDraft(null);
                }}
              >
                Restore changes
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  localStorage.removeItem(draftKey);
                  setSavedDraft(null);
                }}
              >
                Discard them
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {errors.length > 0 ? (
        <div className="banner banner-danger" role="alert">
          <div>
            <p className="banner-title">Please check these</p>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {ambiguous ? (
        <fieldset>
          <legend>This time happens twice</legend>
          <p className="field-help">The clocks change on this day. Which {formatTime(ambiguous.earlier, tz)} do you mean?</p>
          <label className="checkbox">
            <input
              type="radio"
              name="ambiguous"
              checked={ambiguousChoice === 'earlier'}
              onChange={() => {
                setAmbiguousChoice('earlier');
                setErrors([]);
              }}
            />
            Earlier, before the clocks change
          </label>
          <label className="checkbox">
            <input
              type="radio"
              name="ambiguous"
              checked={ambiguousChoice === 'later'}
              onChange={() => {
                setAmbiguousChoice('later');
                setErrors([]);
              }}
            />
            Later, after the clocks change
          </label>
        </fieldset>
      ) : null}

      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
      >
        <div className="field">
          <label htmlFor="title">What do you need to do?</label>
          <input
            id="title"
            type="text"
            value={form.title}
            maxLength={LIMITS.title}
            onChange={(e) => update('title', e.target.value)}
            aria-required="true"
            aria-invalid={errors.some((x) => x.toLowerCase().includes('title'))}
            autoComplete="off"
            placeholder="e.g. Read one chapter"
            aria-describedby="title-help"
          />
          <span className="field-help" id="title-help">
            A short name you will recognise later. This is the only required text.
          </span>
          {errors.some((x) => x.toLowerCase().includes('title')) ? <span className="field-error">Enter a title above.</span> : null}
        </div>

        <fieldset>
          <legend>Can its time change?</legend>
          <div className="segmented" role="group" aria-label="Can its time change?">
            {(['fixed', 'flexible', 'anytime'] as const).map((f) => (
              <button key={f} type="button" aria-pressed={form.flexibility === f} onClick={() => update('flexibility', f)}>
                {f === 'fixed' ? 'No, fixed time' : f === 'flexible' ? 'Yes, it can move' : 'Anytime today'}
              </button>
            ))}
          </div>
          <p className="field-help">
            {form.flexibility === 'fixed'
              ? 'A fixed activity stays where it is. PlanShift will only move it if you report a change.'
              : form.flexibility === 'flexible'
                ? 'PlanShift may move it inside the limits you set below when something changes.'
                : 'It stays on your list without a time until you give it one.'}
          </p>
        </fieldset>

        {form.flexibility !== 'anytime' ? (
          <div className="field">
            <label htmlFor="start">When does it start?</label>
            <input id="start" type="time" value={form.startTime} onChange={(e) => update('startTime', e.target.value)} />
            <span className="field-help">Leave this empty if you do not know yet.</span>
          </div>
        ) : null}

        <fieldset>
          <legend>How long do you expect it to take?</legend>
          <div className="segmented segmented--wrap" role="group" aria-label="Common durations">
            {[15, 30, 45, 60, 90].map((min) => (
              <button key={min} type="button" aria-pressed={Number(form.durationMin) === min} onClick={() => update('durationMin', String(min))}>
                {min} min
              </button>
            ))}
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="duration">Or enter minutes</label>
            <input
              id="duration"
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              step={5}
              value={form.durationMin}
              onChange={(e) => update('durationMin', e.target.value)}
              aria-describedby="duration-help"
            />
            <span className="field-help" id="duration-help">
              This is an estimate. PlanShift can shorten it only if you allow that under More options.
            </span>
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor="notes">Notes (optional)</label>
          <textarea id="notes" value={form.notes} maxLength={LIMITS.notes} onChange={(e) => update('notes', e.target.value)} />
        </div>

          <label className="checkbox">
            <input type="checkbox" checked={form.protectedBreak} onChange={(e) => update('protectedBreak', e.target.checked)} />
            <span>
            Keep this time protected
            <span className="field-help" style={{ display: 'block' }}>
              Use this for meals, rest, or appointments. PlanShift will never move or shorten protected time on its own.
            </span>
          </span>
        </label>

        <details open={advanced} onToggle={(e) => setAdvanced((e.target as HTMLDetailsElement).open)}>
          <summary style={{ cursor: 'pointer', minHeight: 44, paddingTop: 10, fontWeight: 650 }}>More options</summary>
          <div className="stack" style={{ marginTop: 12 }}>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="category">What kind of activity is this?</label>
                <select id="category" value={form.category} onChange={(e) => update('category', e.target.value as Category)}>
                  {['personal', 'study', 'work', 'travel', 'health', 'social', 'rest', 'other'].map((c) => (
                    <option key={c} value={c}>
                      {c[0].toUpperCase() + c.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="priority">How much does it matter today?</label>
                <select id="priority" value={form.priority} onChange={(e) => update('priority', e.target.value as Priority)}>
                  <option value="essential">Must happen</option>
                  <option value="important">Should happen</option>
                  <option value="optional">Would be nice</option>
                </select>
              </div>
            </div>
            <label className="checkbox">
              <input type="checkbox" checked={form.canShorten} onChange={(e) => update('canShorten', e.target.checked)} />
              <span>It can be shorter if time is short</span>
            </label>
            {form.canShorten ? (
              <div className="field">
                <label htmlFor="minDuration">Shortest length that still counts (minutes)</label>
                <input
                  id="minDuration"
                  type="number"
                  min={1}
                  max={Number(form.durationMin) || 1440}
                  value={form.minDurationMin}
                  onChange={(e) => update('minDurationMin', e.target.value)}
                />
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="deadline">It must finish by (optional)</label>
              <input id="deadline" type="time" value={form.deadlineTime} onChange={(e) => update('deadlineTime', e.target.value)} />
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="windowFrom">Only do it after (optional)</label>
                <input id="windowFrom" type="time" value={form.windowFrom} onChange={(e) => update('windowFrom', e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="windowTo">…and before</label>
                <input id="windowTo" type="time" value={form.windowTo} onChange={(e) => update('windowTo', e.target.value)} />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="bufferBefore">Extra time before (minutes)</label>
                <input id="bufferBefore" type="number" min={0} max={240} value={form.bufferBefore} onChange={(e) => update('bufferBefore', e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="bufferAfter">Extra time after (minutes)</label>
                <input id="bufferAfter" type="number" min={0} max={240} value={form.bufferAfter} onChange={(e) => update('bufferAfter', e.target.value)} />
              </div>
            </div>

            <div className="field">
              <label htmlFor="location">Where? (optional)</label>
              <input id="location" type="text" maxLength={60} value={form.location} onChange={(e) => update('location', e.target.value)} placeholder="e.g. Home, Library" />
              <span className="field-help">Changing place needs travel time. PlanShift does not guess how long that takes.</span>
            </div>

            {others.length > 0 ? (
              <fieldset>
                <legend>What needs to happen first?</legend>
                <div className="stack-sm">
                  {others.map((o) => (
                    <label key={o.id} className="checkbox">
                      <input
                        type="checkbox"
                        checked={form.dependencyIds.includes(o.id)}
                        onChange={(e) =>
                          update(
                            'dependencyIds',
                            e.target.checked ? [...form.dependencyIds, o.id].slice(0, LIMITS.dependenciesPerActivity) : form.dependencyIds.filter((id) => id !== o.id),
                          )
                        }
                      />
                      <span>{o.title}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}

            <fieldset>
              <legend>What do you need for this?</legend>
              {plan.resources.length === 0 ? <p className="field-help">Nothing listed yet. Add something below if this activity needs it.</p> : null}
              <div className="stack-sm">
                {plan.resources.map((r) => (
                  <label key={r.id} className="checkbox">
                    <input
                      type="checkbox"
                      checked={form.resourceIds.includes(r.id)}
                      onChange={(e) => update('resourceIds', e.target.checked ? [...form.resourceIds, r.id] : form.resourceIds.filter((id) => id !== r.id))}
                    />
                    <span>
                      {r.name}
                      {!r.available ? <span className="chip chip-conflict" style={{ marginLeft: 8 }}>Unavailable</span> : null}
                    </span>
                  </label>
                ))}
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <input
                  type="text"
                  aria-label="New resource name"
                  placeholder="Add a resource, e.g. Laptop"
                  value={newResource}
                  maxLength={60}
                  onChange={(e) => setNewResource(e.target.value)}
                  style={{ flex: 1, minWidth: 160 }}
                />
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => void addResource()}>
                  Add
                </button>
              </div>
            </fieldset>
          </div>
        </details>

        <div className="sheet-actions">
          <button type="button" className="btn btn-secondary" onClick={() => goBack('/')}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || app.busy}>
            {existing ? 'Save changes' : 'Add activity'}
          </button>
        </div>
      </form>

      {conflicts.length > 0 ? (
        <ConfirmDialog
          title="This overlaps another activity"
          confirmLabel="Save anyway"
          onCancel={() => setConflicts([])}
          onConfirm={() => {
            setConflicts([]);
            void save(true);
          }}
          body={
            <div className="stack-sm">
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {conflicts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <p>You can save it like this, but the day will show the overlap until you change a time.</p>
            </div>
          }
        />
      ) : null}
    </div>
  );
}
