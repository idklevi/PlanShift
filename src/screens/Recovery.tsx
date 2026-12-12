import { useEffect, useMemo, useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { DISRUPTION_LABELS, validateDisruption } from '../domain/disruptions';
import { newActivity } from '../domain/factory';
import { formatTime, wallToEpoch } from '../domain/time';
import type { Activity, Disruption, DisruptionKind, Flexibility } from '../domain/schemas';
import { AI_CONSENT_VERSION, LIMITS } from '../domain/schemas';
import { buildProjection, interpretDisruption, type InterpretResult } from '../integrations/ai';

interface FormState {
  kind: DisruptionKind | '';
  targetIds: string[];
  delayMin: string;
  newStart: string;
  newEnd: string;
  resourceId: string;
  unavailableUntil: string;
  newTitle: string;
  newFlexibility: Flexibility;
  newStart2: string;
  newDuration: string;
  capacityEnd: string;
  remainingMin: string;
  newLocation: string;
  text: string;
}

const EMPTY_FORM: FormState = {
  kind: '',
  targetIds: [],
  delayMin: '15',
  newStart: '',
  newEnd: '',
  resourceId: '',
  unavailableUntil: '',
  newTitle: '',
  newFlexibility: 'fixed',
  newStart2: '',
  newDuration: '30',
  capacityEnd: '',
  remainingMin: '30',
  newLocation: '',
  text: '',
};

const DRAFT_KEY = 'planshift:recovery-draft';

const KIND_HELP: Record<DisruptionKind, string> = {
  missed: 'Something did not happen, like a train or a slot.',
  delay: 'Something starts later than planned.',
  cancelled: 'Someone or something cancelled.',
  rescheduled: 'It has a new, known time.',
  overrun: 'It is taking longer than expected.',
  'resource-unavailable': 'Something you need is not available.',
  'new-commitment': 'Something new needs time today.',
  'reduced-capacity': 'You want to stop earlier or do less.',
  'location-change': 'It is happening somewhere else.',
  interrupted: 'You stopped part-way through.',
  other: 'Describe it in your own words.',
};

const KIND_ORDER: DisruptionKind[] = [
  'delay',
  'overrun',
  'cancelled',
  'missed',
  'rescheduled',
  'resource-unavailable',
  'new-commitment',
  'reduced-capacity',
  'interrupted',
  'location-change',
  'other',
];

function loadDraft(): FormState {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY_FORM;
    const parsed = JSON.parse(raw) as Partial<FormState>;
    return { ...EMPTY_FORM, ...parsed };
  } catch {
    return EMPTY_FORM;
  }
}

export function RecoveryScreen() {
  const app = useApp();
  const plan = app.plan;
  const [form, setForm] = useState<FormState>(loadDraft);
  const [errors, setErrors] = useState<string[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<InterpretResult | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [demoCode, setDemoCode] = useState('');

  const tz = plan?.timeZone ?? app.settings?.timeZone ?? 'UTC';
  const capabilities = app.capabilities;
  const aiAvailable = Boolean(capabilities?.aiEnabled && capabilities.aiAuthorized);
  const consentGiven = app.settings?.defaultPreferences.aiShareConsentVersion === AI_CONSENT_VERSION;

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(form));
  }, [form]);

  const selectable = useMemo(
    () =>
      (plan?.activities ?? []).filter(
        (a) => a.status !== 'completed' && a.status !== 'cancelled' && a.status !== 'skipped',
      ),
    [plan],
  );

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

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const parseTime = (value: string, label: string): { epoch: number | null; error: string | null } => {
    if (!value) return { epoch: null, error: null };
    const r = wallToEpoch(plan.localDate, value, tz);
    if (r.problem === 'nonexistent') return { epoch: null, error: `${label} does not exist on this day because the clocks change.` };
    if (r.problem === 'invalid') return { epoch: null, error: `${label} is not a valid time.` };
    if (r.problem === 'ambiguous') return { epoch: r.epoch, error: `${label} happens twice on this day; the earlier time is used. Check it before continuing.` };
    return { epoch: r.epoch, error: null };
  };

  const buildDisruption = (): { disruption: Disruption | null; errors: string[] } => {
    const errs: string[] = [];
    if (!form.kind) errs.push('Choose what changed.');
    const kind = form.kind as DisruptionKind;
    const base: Disruption = {
      id: crypto.randomUUID(),
      planId: plan.id,
      baseRevision: plan.revision,
      kind: kind || 'other',
      affectedIds: form.targetIds.slice(0, 20),
      occurredAt: Date.now(),
      source: aiResult ? 'ai-confirmed' : 'manual',
      userText: form.text.trim() ? form.text.trim().slice(0, LIMITS.aiText) : undefined,
    };

    if (kind === 'delay' || kind === 'overrun') {
      const n = Number(form.delayMin);
      if (!Number.isInteger(n) || n <= 0 || n > 1440) errs.push('Enter how many minutes (1 to 1440).');
      base.delayMin = Number.isInteger(n) && n > 0 ? n : undefined;
    }
    if (kind === 'rescheduled') {
      const s = parseTime(form.newStart, 'New start');
      const e = parseTime(form.newEnd, 'New end');
      if (s.error) errs.push(s.error);
      if (e.error) errs.push(e.error);
      if (s.epoch && e.epoch && e.epoch <= s.epoch) errs.push('The new end time must be after the new start time.');
      if (s.epoch && e.epoch && e.epoch > s.epoch) base.newInterval = { start: s.epoch, end: e.epoch };
    }
    if (kind === 'resource-unavailable') {
      base.resourceId = form.resourceId || undefined;
      if (form.unavailableUntil) {
        const u = parseTime(form.unavailableUntil, 'Available again');
        if (u.error) errs.push(u.error);
        if (u.epoch) base.unavailableUntil = u.epoch;
      }
    }
    if (kind === 'new-commitment') {
      if (!form.newTitle.trim()) errs.push('Give the new commitment a title.');
      const s = parseTime(form.newStart2, 'Start');
      const dur = Number(form.newDuration);
      if (!Number.isInteger(dur) || dur <= 0 || dur > 1440) errs.push('Enter a duration between 1 and 1440 minutes.');
      if (s.error) errs.push(s.error);
      if (s.epoch && Number.isInteger(dur) && dur > 0) {
        const candidate = newActivity(plan, {
          title: form.newTitle,
          flexibility: form.newFlexibility,
          durationMin: dur,
          scheduled: form.newFlexibility === 'anytime' ? null : { start: s.epoch, end: s.epoch + dur * 60000 },
        }, Date.now(), crypto.randomUUID());
        base.newActivity = candidate;
      }
    }
    if (kind === 'reduced-capacity') {
      const c = parseTime(form.capacityEnd, 'Stop time');
      if (c.error) errs.push(c.error);
      if (c.epoch) base.capacityEnd = c.epoch;
    }
    if (kind === 'interrupted') {
      const n = Number(form.remainingMin);
      if (!Number.isInteger(n) || n < 0 || n > 1440) errs.push('Enter the time still needed (0 to 1440 minutes).');
      base.replacementDurationMin = n;
    }
    if (kind === 'location-change') {
      if (!form.newLocation.trim()) errs.push('Enter the new place.');
      base.newLocationId = form.newLocation.trim().slice(0, 60) || undefined;
    }
    if (errs.length > 0) return { disruption: null, errors: errs };
    const check = validateDisruption(plan, base);
    return { disruption: base, errors: check.errors };
  };

  const calculate = () => {
    const built = buildDisruption();
    setErrors(built.errors);
    if (!built.disruption) return;
    const result = store.computeProposals(built.disruption);
    if (result.ok) {
      sessionStorage.removeItem(DRAFT_KEY);
      navigate('/review');
    } else if (result.error) {
      setErrors([result.error]);
    }
  };

  const runAi = async () => {
    if (!consentGiven) {
      setConsentOpen(true);
      return;
    }
    if (!form.text.trim()) {
      setAiError('Write what changed first.');
      return;
    }
    setAiBusy(true);
    setAiError(null);
    const requestId = crypto.randomUUID();
    const projection = buildProjection(plan, form.targetIds, form.text, Date.now(), requestId);
    const outcome = await interpretDisruption(projection, { demoCode: demoCode || undefined });
    setAiBusy(false);
    if (!outcome.ok) {
      setAiError(outcome.message);
      return;
    }
    const result = outcome.result;
    if (result.baseRevision !== plan.revision) {
      setAiError('The plan changed while this was interpreted. Please try again.');
      return;
    }
    const validTargets = result.targetIds.filter((id) => plan.activities.some((a) => a.id === id));
    if (validTargets.length !== result.targetIds.length) {
      setAiError('The interpretation mentioned activities that are not in this day, so it was not applied.');
      return;
    }
    setAiResult(result);
    setForm((f) => ({
      ...f,
      kind: result.intent === 'unknown' ? f.kind : result.intent,
      targetIds: validTargets.length > 0 ? validTargets : f.targetIds,
      delayMin: result.delayMin !== null ? String(result.delayMin) : f.delayMin,
      newStart: result.proposedStartIso ? formatTime(Date.parse(result.proposedStartIso), tz) : f.newStart,
      newEnd: result.proposedEndIso ? formatTime(Date.parse(result.proposedEndIso), tz) : f.newEnd,
      resourceId: result.resourceId ?? f.resourceId,
      newTitle: result.newActivityTitle ?? f.newTitle,
      newDuration: result.newActivityDurationMin !== null ? String(result.newActivityDurationMin) : f.newDuration,
      capacityEnd: result.capacityEndIso ? formatTime(Date.parse(result.capacityEndIso), tz) : f.capacityEnd,
    }));
  };

  const kind = form.kind as DisruptionKind | '';

  const targetList = (
    <fieldset>
      <legend>{kind === 'new-commitment' || kind === 'reduced-capacity' ? 'Related activity (optional)' : 'Which activity?'}</legend>
      {selectable.length === 0 ? (
        <p className="field-help">There are no open activities on this day.</p>
      ) : (
        <div className="stack-sm">
          {selectable.map((a: Activity) => (
            <label key={a.id} className="checkbox">
              <input
                type={kind === 'new-commitment' || kind === 'reduced-capacity' ? 'checkbox' : 'radio'}
                name="target"
                checked={form.targetIds.includes(a.id)}
                onChange={(e) =>
                  update(
                    'targetIds',
                    kind === 'new-commitment' || kind === 'reduced-capacity'
                      ? e.target.checked
                        ? [...form.targetIds, a.id]
                        : form.targetIds.filter((id) => id !== a.id)
                      : e.target.checked
                        ? [a.id]
                        : [],
                  )
                }
              />
              <span>
                {a.title}
                <span className="field-help" style={{ display: 'block' }}>
                  {a.scheduled ? `${formatTime(a.scheduled.start, tz)}–${formatTime(a.scheduled.end, tz)}` : 'Not scheduled'} · {a.flexibility}
                  {a.locked ? ' · protected' : ''}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );

  return (
    <div className="screen screen--narrow">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Back without reporting" onClick={() => { store.closeRecovery(); navigate('/'); }}>
          <Icon name="back" />
        </button>
        <div className="stack-sm">
          <p className="eyebrow">Something changed</p>
          <h1>What happened?</h1>
        </div>
      </div>

      <p className="muted">
        Tell PlanShift only what changed. It will keep what is done and protected, then show you what is still possible. Nothing changes until
        you approve it.
      </p>

      <fieldset>
        <legend>Choose one</legend>
        <div className="kind-grid">
          {KIND_ORDER.map((k) => (
            <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => update('kind', k)}>
              {DISRUPTION_LABELS[k]}
              <span className="kind-help">{KIND_HELP[k]}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {errors.length > 0 ? (
        <div className="banner banner-danger" role="alert">
          <div>
            <p className="banner-title">Check this</p>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {kind ? (
        <div className="card stack">
          {targetList}

          {(kind === 'delay' || kind === 'overrun') && (
            <div className="field">
              <label htmlFor="delayMin">{kind === 'delay' ? 'How many minutes late does it start?' : 'How many minutes over is it running?'}</label>
              <input id="delayMin" type="number" inputMode="numeric" min={1} max={1440} value={form.delayMin} onChange={(e) => update('delayMin', e.target.value)} />
              <span className="field-help">
                {kind === 'delay' ? 'This moves the start time and keeps the length the same.' : 'This extends the end time. The length of the work does not change.'}
              </span>
            </div>
          )}

          {kind === 'rescheduled' && (
            <div className="grid-2">
              <div className="field">
                <label htmlFor="newStart">New start</label>
                <input id="newStart" type="time" value={form.newStart} onChange={(e) => update('newStart', e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="newEnd">New end</label>
                <input id="newEnd" type="time" value={form.newEnd} onChange={(e) => update('newEnd', e.target.value)} />
              </div>
            </div>
          )}

          {kind === 'resource-unavailable' && (
            <>
              <div className="field">
                <label htmlFor="resource">Which thing?</label>
                <select id="resource" value={form.resourceId} onChange={(e) => update('resourceId', e.target.value)}>
                  <option value="">Choose…</option>
                  {plan.resources.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="unavailableUntil">Available again at (optional)</label>
                <input id="unavailableUntil" type="time" value={form.unavailableUntil} onChange={(e) => update('unavailableUntil', e.target.value)} />
                <span className="field-help">Leave empty if it is unavailable for the rest of the day.</span>
              </div>
            </>
          )}

          {kind === 'new-commitment' && (
            <>
              <div className="field">
                <label htmlFor="newTitle">What is it?</label>
                <input id="newTitle" type="text" maxLength={LIMITS.title} value={form.newTitle} onChange={(e) => update('newTitle', e.target.value)} />
              </div>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="newStart2">Starts at</label>
                  <input id="newStart2" type="time" value={form.newStart2} onChange={(e) => update('newStart2', e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="newDuration">Minutes</label>
                  <input id="newDuration" type="number" min={1} max={1440} value={form.newDuration} onChange={(e) => update('newDuration', e.target.value)} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="newFlex">Is the time firm?</label>
                <select id="newFlex" value={form.newFlexibility} onChange={(e) => update('newFlexibility', e.target.value as Flexibility)}>
                  <option value="fixed">Fixed time</option>
                  <option value="flexible">Flexible</option>
                </select>
              </div>
            </>
          )}

          {kind === 'reduced-capacity' && (
            <div className="field">
              <label htmlFor="capacityEnd">I want to stop by</label>
              <input id="capacityEnd" type="time" value={form.capacityEnd} onChange={(e) => update('capacityEnd', e.target.value)} />
              <span className="field-help">Essential commitments stay. Optional activities may be left off. Empty time is allowed.</span>
            </div>
          )}

          {kind === 'interrupted' && (
            <div className="field">
              <label htmlFor="remaining">How much time is still needed?</label>
              <input id="remaining" type="number" min={0} max={1440} value={form.remainingMin} onChange={(e) => update('remainingMin', e.target.value)} />
            </div>
          )}

          {kind === 'location-change' && (
            <div className="field">
              <label htmlFor="newLocation">New place</label>
              <input id="newLocation" type="text" maxLength={60} value={form.newLocation} onChange={(e) => update('newLocation', e.target.value)} />
              <span className="field-help">PlanShift does not invent travel time. Add a buffer in Edit if you need one.</span>
            </div>
          )}

          <div className="field">
            <label htmlFor="note">Your words (optional)</label>
            <textarea id="note" maxLength={LIMITS.aiText} value={form.text} onChange={(e) => update('text', e.target.value)} placeholder="e.g. The lecture is running 45 minutes late" />
          </div>
        </div>
      ) : null}

      {aiAvailable ? (
        <div className="card card-flat stack-sm">
          <div className="row">
            <Icon name="sparkle" width={18} height={18} aria-hidden="true" />
            <strong>Optional: let AI fill in the form</strong>
          </div>
          <p className="field-help">
            It only suggests what you meant; you confirm everything. It never changes your plan. The manual options work without it.
          </p>
          {capabilities?.requiresDemoCode ? (
            <div className="field">
              <label htmlFor="demoCode">Demo access code (from the organiser)</label>
              <input id="demoCode" type="password" autoComplete="off" value={demoCode} onChange={(e) => setDemoCode(e.target.value)} />
            </div>
          ) : null}
          <div className="row">
            <button type="button" className="btn btn-secondary" onClick={() => void runAi()} disabled={aiBusy || !form.text.trim()}>
              {aiBusy ? 'Interpreting…' : 'Interpret my words'}
            </button>
          </div>
          {aiError ? (
            <div className="banner banner-warn" role="status">
              {aiError}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="faint">AI interpretation is not available in this deployment. Everything works without it.</p>
      )}

      {aiResult ? (
        <div className="banner banner-info" role="status">
          <div className="stack-sm">
            <p className="banner-title">I understood this as…</p>
            <p>{aiResult.summary}</p>
            <p className="faint">
              {DISRUPTION_LABELS[aiResult.intent === 'unknown' ? 'other' : aiResult.intent]} ·{' '}
              {aiResult.targetIds.length > 0 ? 'activity chosen' : 'no activity chosen'}
              {aiResult.delayMin !== null ? ` · ${aiResult.delayMin} minutes` : ''}
            </p>
            {aiResult.missingFields.length > 0 ? <p>Still needed: {aiResult.missingFields.join(', ')}.</p> : null}
            <p className="faint">Check the form above. Correct anything that is wrong, then calculate.</p>
          </div>
        </div>
      ) : null}

      <div className="sheet-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            store.closeRecovery();
            navigate('/');
          }}
        >
          Keep the old plan
        </button>
        <button type="button" className="btn btn-primary" onClick={calculate} disabled={!form.kind || app.busy}>
          Calculate options
        </button>
      </div>

      {consentOpen ? (
        <Sheet
          title="Share this with the AI service?"
          description="Only this small summary is sent to the configured OpenAI model, once. Nothing is sent automatically, and nothing is sent if you decline."
          onClose={() => setConsentOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setConsentOpen(false)}>
                Don't share
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  await store.savePreferences({ aiShareConsentVersion: AI_CONSENT_VERSION });
                  setConsentOpen(false);
                  void runAi();
                }}
              >
                I understand, share this once
              </button>
            </>
          }
        >
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>What you wrote about the change (up to {LIMITS.aiText} characters).</li>
            <li>Today&apos;s date, time and time zone.</li>
            <li>Titles, times, priority and fixed/flexible status of up to 50 relevant activities.</li>
            <li>Names of resources you use (for example “Laptop”).</li>
          </ul>
          <p className="muted">Not sent: notes, history, your name, contacts, or other days.</p>
          <p className="faint">
            The request is made by a server-side gateway, so your browser never holds the provider key. Provider data retention depends on the
            deployment&apos;s OpenAI account settings; this app sends <code>store: false</code> where supported but cannot guarantee deletion.
          </p>
        </Sheet>
      ) : null}
    </div>
  );
}
