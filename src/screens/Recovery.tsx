import { useEffect, useMemo, useRef, useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { TransportRecoveryPanel } from '../components/TransportRecoveryPanel';
import { DISRUPTION_LABELS, validateDisruption } from '../domain/disruptions';
import { newActivity } from '../domain/factory';
import { unknownDurationGuidance, unknownResourceGuidance, type ConditionalGuidance } from '../domain/guidance';
import { interpretOffline, type OfflineInterpretation } from '../domain/interpret';
import { interpretRailQuery, searchServices } from '../domain/railSearch';
import { activityAt } from '../domain/planner';
import { formatDuration, formatRange, formatTime, wallToEpoch } from '../domain/time';
import type { Activity, Disruption, DisruptionKind, Flexibility } from '../domain/schemas';
import { AI_CONSENT_VERSION, LIMITS } from '../domain/schemas';
import { buildProjection, interpretDisruption, type InterpretResult } from '../integrations/ai';

interface FormState {
  kind: DisruptionKind | '';
  targetIds: string[];
  delayMin: string;
  durationUnknown: boolean;
  newStart: string;
  newEnd: string;
  resourceId: string;
  unavailableUntil: string;
  availabilityUnknown: boolean;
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
  delayMin: '',
  durationUnknown: false,
  newStart: '',
  newEnd: '',
  resourceId: '',
  unavailableUntil: '',
  availabilityUnknown: false,
  newTitle: '',
  newFlexibility: 'fixed',
  newStart2: '',
  newDuration: '30',
  capacityEnd: '',
  remainingMin: '30',
  newLocation: '',
  text: '',
};

type Step = 'kind' | 'details' | 'dont-know';

interface DraftData {
  form: FormState;
  step: Step;
  baseRevision: number;
  savedAt: number;
}

const COMMON: Array<{ kind: DisruptionKind; label: string; help: string }> = [
  { kind: 'overrun', label: 'This is taking longer', help: 'It is still going, past its planned end.' },
  { kind: 'delay', label: 'I am running late', help: 'Something starts later than planned.' },
  { kind: 'cancelled', label: 'Something was cancelled', help: 'It will not happen today.' },
  { kind: 'new-commitment', label: 'Something new came up', help: 'Something needs time today.' },
  { kind: 'reduced-capacity', label: 'I need to do less today', help: 'You want to stop earlier or take things off.' },
  { kind: 'resource-unavailable', label: "Something I need isn't available", help: 'Water, power, a room, a laptop, or a person.' },
];

const OTHER: DisruptionKind[] = ['missed', 'rescheduled', 'interrupted', 'location-change', 'other'];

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

function presetForm(app: ReturnType<typeof useApp>): FormState {
  const r = app.recovery;
  const f = { ...EMPTY_FORM };
  if (!r) return f;
  const tz = app.plan?.timeZone ?? app.settings?.timeZone ?? 'UTC';
  if (r.presetKind) f.kind = r.presetKind;
  if (r.contextActivityId) f.targetIds = [r.contextActivityId];
  if (r.presetDelayMin) f.delayMin = String(r.presetDelayMin);
  if (r.presetResourceId) f.resourceId = r.presetResourceId;
  if (r.presetAvailabilityUnknown) f.availabilityUnknown = true;
  if (r.disruption?.newInterval) {
    f.newStart = formatTime(r.disruption.newInterval.start, tz);
    f.newEnd = formatTime(r.disruption.newInterval.end, tz);
  }
  if (r.disruption?.newActivity) {
    const added = r.disruption.newActivity;
    f.newTitle = added.title;
    f.newFlexibility = added.flexibility;
    f.newDuration = String(added.durationMin);
    if (added.scheduled) f.newStart2 = formatTime(added.scheduled.start, tz);
  }
  if (r.disruption?.replacementDurationMin !== undefined) {
    f.remainingMin = String(r.disruption.replacementDurationMin);
  }
  if (r.contextActivityId) {
    const a = app.plan?.activities.find((x) => x.id === r.contextActivityId);
    if (a && r.presetKind === 'overrun' && !r.presetDelayMin) f.durationUnknown = false;
  }
  return f;
}

function relevantActivities(plan: NonNullable<ReturnType<typeof useApp>['plan']>, now: number): Activity[] {
  const current = activityAt(plan, now);
  return plan.activities
    .filter((a) => a.status !== 'completed' && a.status !== 'cancelled' && a.status !== 'skipped')
    .sort((a, b) => {
      if (a.id === current?.id) return -1;
      if (b.id === current?.id) return 1;
      const sa = a.scheduled?.start ?? Number.MAX_SAFE_INTEGER;
      const sb = b.scheduled?.start ?? Number.MAX_SAFE_INTEGER;
      const pastA = a.scheduled ? a.scheduled.end < now : false;
      const pastB = b.scheduled ? b.scheduled.end < now : false;
      return Number(pastA) - Number(pastB) || sa - sb || a.title.localeCompare(b.title);
    });
}

export function RecoveryScreen() {
  const app = useApp();
  const plan = app.plan;
  const tz = plan?.timeZone ?? app.settings?.timeZone ?? 'UTC';
  const now = store.nowForPlan(plan);
  const prefs = app.settings?.defaultPreferences;
  const [form, setForm] = useState<FormState>(() => presetForm(app));
  const [step, setStep] = useState<Step>(() => (app.recovery?.presetKind ? 'details' : 'kind'));
  const [errors, setErrors] = useState<string[]>([]);
  const [guidance, setGuidance] = useState<ConditionalGuidance | null>(null);
  const [guidanceKind, setGuidanceKind] = useState<'duration' | 'resource' | null>(null);
  const [draft, setDraft] = useState<DraftData | null>(null);
  const [draftChecked, setDraftChecked] = useState(false);
  const [draftStale, setDraftStale] = useState(false);
  const [showAllTargets, setShowAllTargets] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<InterpretResult | null>(null);
  const [parsed, setParsed] = useState<OfflineInterpretation | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [demoCode, setDemoCode] = useState('');
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const capabilities = app.capabilities;
  const aiAvailable = Boolean(prefs?.aiEnabled && capabilities?.aiEnabled && capabilities.aiAuthorized);
  const consentGiven = prefs?.aiShareConsentVersion === AI_CONSENT_VERSION;
  const canSpeakInput =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);

  useEffect(() => {
    if (!plan) return;
    let active = true;
    void store.getRecoveryDraft(plan.id).then((found) => {
      if (!active) return;
      const data = found?.data as DraftData | undefined;
      if (data && data.form && data.baseRevision !== undefined) {
        setDraft(data);
        setDraftStale(data.baseRevision !== plan.revision);
      }
      setDraftChecked(true);
    });
    return () => {
      active = false;
    };
  }, [plan]);

  // Keep a recoverable draft. It is tied to this plan and revision, never applied automatically.
  useEffect(() => {
    if (!plan || !draftChecked) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void store.saveRecoveryDraft(plan, {
        form,
        step,
        baseRevision: plan.revision,
        savedAt: Date.now(),
      } satisfies DraftData);
    }, 400);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [form, step, plan, draftChecked]);

  const selectable = useMemo(() => (plan ? relevantActivities(plan, now) : []), [plan, now]);
  const current = plan ? activityAt(plan, now) : null;
  const transportTarget =
    form.targetIds.length === 1 ? plan?.activities.find((a) => a.id === form.targetIds[0] && a.transport) ?? null : null;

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

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setGuidance(null);
    setGuidanceKind(null);
    setParsed(null);
  };

  const exit = async () => {
    await store.clearRecoveryDraft(plan.id);
    store.closeRecovery();
    navigate('/');
  };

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
      occurredAt: now,
      source: aiResult ? 'ai-confirmed' : 'manual',
      userText: form.text.trim() ? form.text.trim().slice(0, LIMITS.aiText) : undefined,
    };

    if (kind === 'delay' || kind === 'overrun') {
      if (form.durationUnknown) {
        base.durationUnknown = true;
      } else {
        const n = Number(form.delayMin);
        if (!Number.isInteger(n) || n <= 0 || n > 1440) errs.push('Choose a duration, or say that you do not know yet.');
        base.delayMin = Number.isInteger(n) && n > 0 ? n : undefined;
      }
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
      if (!form.resourceId) errs.push('Choose what is unavailable.');
      if (form.availabilityUnknown) {
        base.availabilityUnknown = true;
      } else if (form.unavailableUntil) {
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
        base.newActivity = newActivity(plan, {
          title: form.newTitle,
          flexibility: form.newFlexibility,
          durationMin: dur,
          scheduled: form.newFlexibility === 'anytime' ? null : { start: s.epoch, end: s.epoch + dur * 60000 },
        }, now, crypto.randomUUID());
      }
    }
    if (kind === 'reduced-capacity') {
      const c = parseTime(form.capacityEnd, 'Stop time');
      if (c.error) errs.push(c.error);
      if (!c.epoch) errs.push('Choose when you want to stop.');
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
    if (kind === 'other' && form.targetIds.length === 0 && !form.text.trim()) {
      errs.push('Choose the activity that changed, or describe it.');
    }
    if (errs.length > 0) return { disruption: null, errors: errs };
    const check = validateDisruption(plan, base);
    return { disruption: base, errors: check.errors };
  };

  const calculate = () => {
    const built = buildDisruption();
    setErrors(built.errors);
    if (!built.disruption) return;
    if (built.disruption.durationUnknown) {
      setGuidance(unknownDurationGuidance(plan, built.disruption, now));
      setGuidanceKind('duration');
      return;
    }
    if (built.disruption.availabilityUnknown) {
      setGuidance(unknownResourceGuidance(plan, built.disruption, now));
      setGuidanceKind('resource');
      return;
    }
    const result = store.computeProposals(built.disruption);
    if (result.ok) {
      navigate('/review');
    } else if (result.error) {
      setErrors([result.error]);
    }
  };

  const computeConservative = () => {
    const built = buildDisruption();
    setErrors(built.errors);
    if (!built.disruption) return;
    const result = store.computeProposals(built.disruption);
    if (result.ok) navigate('/review');
    else if (result.error) setErrors([result.error]);
  };

  const saveForLater = async () => {
    await store.saveRecoveryDraft(plan, {
      form,
      step: guidanceKind ? 'details' : step,
      baseRevision: plan.revision,
      savedAt: Date.now(),
    } satisfies DraftData);
    store.closeRecovery();
    navigate('/');
  };

  const resumeDraft = () => {
    if (!draft) return;
    setForm({ ...EMPTY_FORM, ...draft.form });
    setStep(draft.step);
    setDraftStale(false);
    setDraft(null);
  };

  const discardDraft = async () => {
    await store.clearRecoveryDraft(plan.id);
    setDraft(null);
    setDraftStale(false);
    setForm(presetForm(app));
    setStep('kind');
  };

  const applyInterpretation = (r: OfflineInterpretation) => {
    const rail = interpretRailQuery(form.text);
    const railNumber = searchServices(rail.trainQuery || form.text, { limit: 1 })[0]?.service.number;
    const railActivity = railNumber
      ? plan.activities.find((activity) => activity.transport?.serviceNumber === railNumber)
      : undefined;
    const railKind = rail.intent === 'missed' ? 'missed' : rail.intent === 'delayed' ? 'delay' : null;
    const targetIds = r.targetIds.length > 0 ? r.targetIds : railActivity ? [railActivity.id] : [];
    setParsed(r);
    if (railActivity) setNotice(`Matched ${railNumber} to “${railActivity.title}”. Review the change before calculating.`);
    setForm((f) => ({
      ...f,
      kind: railKind ?? r.kind,
      targetIds: targetIds.length > 0 ? targetIds : f.targetIds,
      delayMin: r.delayMin !== null ? String(r.delayMin) : f.delayMin,
      durationUnknown: r.durationUnknown,
      resourceId: r.resourceId ?? f.resourceId,
      availabilityUnknown: r.kind === 'resource-unavailable' && r.unavailableUntil === null,
    }));
    if (r.missing.length === 0) setStep('details');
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
    const projection = buildProjection(plan, form.targetIds, form.text, now, requestId);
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
    setStep('details');
  };

  const readWords = () => {
    const parsedResult = interpretOffline(form.text, plan);
    if (parsedResult) applyInterpretation(parsedResult);
    else {
      setParsed(null);
      setNotice("I couldn't match that to one clear change. Choose an option below, or use AI if it is available.");
    }
  };

  const startVoice = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        start: () => void;
        stop: () => void;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        start: () => void;
        stop: () => void;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const recognition = new Ctor();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const text = Array.from({ length: event.results.length }, (_, i) => event.results[i][0].transcript).join(' ');
      update('text', text);
    };
    recognition.onerror = () => {
      setListening(false);
      setNotice('Speech recognition did not work. You can type instead.');
    };
    recognition.onend = () => setListening(false);
    setListening(true);
    setNotice('Listening. Your browser may send audio to its speech provider. You can type instead.');
    recognition.start();
  };

  const kind = form.kind as DisruptionKind | '';
  const visibleTargets = showAllTargets ? selectable : selectable.slice(0, 6);
  const durationOptions = [15, 30, 45, 60];

  const targetField = (
    <fieldset>
      <legend>{kind === 'new-commitment' || kind === 'reduced-capacity' ? 'Related activity (optional)' : 'Which activity?'}</legend>
      {selectable.length === 0 ? (
        <p className="field-help">There are no open activities on this day.</p>
      ) : (
        <div className="stack-sm">
          {visibleTargets.map((a: Activity) => (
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
                {a.id === current?.id ? <span className="chip" style={{ marginLeft: 8 }}>Happening now</span> : null}
                <span className="field-help" style={{ display: 'block' }}>
                  {a.scheduled ? `${formatRange(a.scheduled, tz)} · ${formatDuration(a.remainingMin)}` : 'Not scheduled'} ·{' '}
                  {a.flexibility === 'fixed' ? 'fixed time' : a.flexibility === 'anytime' ? 'anytime today' : 'flexible'}
                  {a.locked ? ' · protected' : ''}
                </span>
              </span>
            </label>
          ))}
          {selectable.length > visibleTargets.length ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAllTargets(true)}>
              Show all {selectable.length} open activities
            </button>
          ) : null}
        </div>
      )}
    </fieldset>
  );

  const guidanceView = guidance ? (
    <section className="card stack" aria-labelledby="guidance-heading">
      <h2 id="guidance-heading">{guidance.title}</h2>
      <p>{guidance.explanation}</p>
      {guidance.affected.length > 0 ? (
        <div className="stack-sm">
          <h3>Could be affected</h3>
          {guidance.affected.map(({ activity, why }) => (
            <div key={activity.id} className="card card-flat stack-sm">
              <strong>{activity.title}</strong>
              <span className="muted">
                {activity.scheduled ? formatRange(activity.scheduled, tz) : 'No time'} · {why}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">No later commitment is currently at risk.</p>
      )}
      {guidance.canStay.length > 0 ? (
        <div>
          <h3>Already settled</h3>
          <p className="muted">{guidance.canStay.map((a) => a.title).join(' · ')}</p>
        </div>
      ) : null}
      <p className="muted">{guidance.resumeHint}</p>
      <div className="stack-sm">
        {guidanceKind === 'resource' ? (
          <button type="button" className="btn btn-primary btn-block" onClick={computeConservative}>
            See what can stay
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-block" onClick={() => { setGuidance(null); setGuidanceKind(null); }}>
            I know the time now
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-block" onClick={() => void saveForLater()}>
          Save and check later
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => void exit()}>
          Leave the plan unchanged
        </button>
      </div>
    </section>
  ) : null;

  return (
    <div className="screen screen--narrow focus-flow">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Exit without changing the plan" onClick={() => void exit()}>
          <Icon name="back" />
        </button>
        <div className="stack-sm">
          <p className="eyebrow">Something changed</p>
          <h1>{guidance ? 'What we know' : step === 'dont-know' ? 'What would help?' : 'What happened?'}</h1>
        </div>
      </div>

      <p className="muted">Tell PlanShift what changed. Nothing changes until you approve a new plan.</p>

      {draft && !draftStale ? (
        <div className="banner banner-info" role="status">
          <div className="stack-sm">
            <p className="banner-title">You started this report earlier</p>
            <p>Saved {formatTime(draft.savedAt, tz)}. Your answers are still here.</p>
            <div className="btn-row">
              <button type="button" className="btn btn-sm btn-primary" onClick={resumeDraft}>
                Resume
              </button>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => void discardDraft()}>
                Start over
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {draftStale ? (
        <div className="banner banner-warn" role="status">
          <div className="stack-sm">
            <p className="banner-title">Your day changed since this draft</p>
            <p>PlanShift will not apply old answers to a newer plan. Start again so the result is checked against the current day.</p>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => void discardDraft()}>
              Start a new report
            </button>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div className="banner banner-info" role="status">
          {notice}
        </div>
      ) : null}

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

      {transportTarget && (form.kind === 'missed' || form.kind === 'cancelled' || form.kind === 'delay') ? (
        <TransportRecoveryPanel
          plan={plan}
          activity={transportTarget}
          kind={form.kind === 'delay' ? 'delay' : form.kind === 'cancelled' ? 'cancelled' : 'missed'}
        />
      ) : null}

      {guidanceView}

      {!guidance && step === 'kind' ? (
        <div className="stack">
          {current ? (
            <p className="muted">
              You are in the middle of <strong>{current.title}</strong>. We will start there.
            </p>
          ) : null}
          <fieldset>
            <legend>Choose the closest one</legend>
            <div className="kind-grid">
              {COMMON.map((c) => (
                <button
                  key={c.kind}
                  type="button"
                  aria-pressed={form.kind === c.kind}
                  onClick={() => {
                    setForm((f) => ({
                      ...f,
                      kind: c.kind,
                      targetIds: f.targetIds.length > 0 ? f.targetIds : current ? [current.id] : [],
                    }));
                    setStep('details');
                  }}
                >
                  {c.label}
                  <span className="kind-help">{c.help}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <details className="card card-flat">
            <summary>Other situations</summary>
            <div className="kind-grid" style={{ marginTop: 12 }}>
              {OTHER.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={form.kind === k}
                  onClick={() => {
                    setForm((f) => ({ ...f, kind: k, targetIds: f.targetIds.length > 0 ? f.targetIds : current ? [current.id] : [] }));
                    setStep('details');
                  }}
                >
                  {DISRUPTION_LABELS[k]}
                  <span className="kind-help">{KIND_HELP[k]}</span>
                </button>
              ))}
            </div>
          </details>

          <button type="button" className="btn btn-secondary btn-block" onClick={() => setStep('dont-know')}>
            I don&apos;t know what to do
          </button>

          <NaturalLanguageCard
            form={form}
            update={update}
            onRead={readWords}
            aiAvailable={aiAvailable}
            aiEnabled={Boolean(prefs?.aiEnabled)}
            aiBusy={aiBusy}
            onAi={() => void runAi()}
            aiError={aiError}
            canSpeak={canSpeakInput}
            listening={listening}
            onVoice={startVoice}
            parsed={parsed}
          />
        </div>
      ) : null}

      {!guidance && step === 'dont-know' ? (
        <section className="card stack" aria-labelledby="help-heading">
          <h2 id="help-heading">What would help you right now?</h2>
          <p className="muted">Pick one. You can stop at any point.</p>
          <div className="stack-sm">
            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={() => {
                setForm((f) => ({
                  ...f,
                  kind: 'overrun',
                  targetIds: current ? [current.id] : f.targetIds,
                  durationUnknown: true,
                }));
                setStep('details');
              }}
            >
              I can&apos;t continue what I&apos;m doing
            </button>
            <button type="button" className="btn btn-secondary btn-block" onClick={() => setStep('kind')}>
              My day has changed
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={() => {
                setForm((f) => ({ ...f, kind: 'reduced-capacity' }));
                setStep('details');
              }}
            >
              I need fewer things to do
            </button>
            <button type="button" className="btn btn-secondary btn-block" onClick={() => navigate('/focus')}>
              Show me my next step
            </button>
          </div>
          <p className="field-help">
            PlanShift will not guess why you feel this way, and it will not decide which commitments matter. It only helps with the plan.
          </p>
          <button type="button" className="btn btn-ghost" onClick={() => setStep('kind')}>
            Back
          </button>
        </section>
      ) : null}

      {!guidance && step === 'details' ? (
        <div className="card stack">
          {form.kind ? <p className="eyebrow">{DISRUPTION_LABELS[form.kind]}</p> : null}

          {parsed || aiResult ? (
            <div className="banner banner-info" role="status">
              <div className="stack-sm">
                <p className="banner-title">I understood this as…</p>
                <p>{aiResult?.summary ?? parsed?.summary}</p>
                {aiResult?.missingFields.length ? <p>Still needed: {aiResult.missingFields.join(', ')}.</p> : null}
                {parsed?.missing.length ? <p>Still needed: {parsed.missing.join(' ')}</p> : null}
                <p className="faint">Correct anything that is wrong before continuing.</p>
              </div>
            </div>
          ) : null}

          {targetField}

          {(kind === 'delay' || kind === 'overrun') && (
            <fieldset>
              <legend>{kind === 'delay' ? 'How much later does it start?' : 'How much longer is it taking?'}</legend>
              <div className="btn-row">
                {durationOptions.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="btn btn-sm btn-secondary"
                    aria-pressed={!form.durationUnknown && form.delayMin === String(m)}
                    onClick={() => setForm((f) => ({ ...f, delayMin: String(m), durationUnknown: false }))}
                  >
                    {m} min
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  aria-pressed={form.durationUnknown}
                  onClick={() => setForm((f) => ({ ...f, durationUnknown: true }))}
                >
                  I don&apos;t know yet
                </button>
              </div>
              <div className="field" style={{ marginTop: 12 }}>
                <label htmlFor="delayMin">Another duration (minutes)</label>
                <input
                  id="delayMin"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1440}
                  value={form.delayMin}
                  onChange={(e) => setForm((f) => ({ ...f, delayMin: e.target.value, durationUnknown: false }))}
                  aria-invalid={Boolean(errors.length && !form.durationUnknown && !form.delayMin)}
                />
                <span className="field-help">
                  {kind === 'overrun'
                    ? 'This extends the end time. The planned work length stays the same; the extra time is the overrun.'
                    : 'This moves the start later and keeps the planned length.'}
                </span>
              </div>
            </fieldset>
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
                <label htmlFor="resource">What is unavailable?</label>
                <select id="resource" value={form.resourceId} onChange={(e) => update('resourceId', e.target.value)}>
                  <option value="">Choose…</option>
                  {plan.resources.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={form.availabilityUnknown}
                  onChange={(e) => update('availabilityUnknown', e.target.checked)}
                />
                <span>I don&apos;t know when it will be back</span>
              </label>
              {!form.availabilityUnknown ? (
                <div className="field">
                  <label htmlFor="unavailableUntil">Available again at (optional)</label>
                  <input id="unavailableUntil" type="time" value={form.unavailableUntil} onChange={(e) => update('unavailableUntil', e.target.value)} />
                  <span className="field-help">Leave empty if it is unavailable for the rest of the day.</span>
                </div>
              ) : (
                <p className="field-help">PlanShift will keep anything that needs it unresolved rather than making up a time.</p>
              )}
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

          <div className="sheet-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setStep('kind')}>
              Back
            </button>
            <button type="button" className="btn btn-primary" onClick={calculate} disabled={!form.kind || app.busy}>
              Find a way forward
            </button>
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => void exit()}>
            Keep the old plan
          </button>
        </div>
      ) : null}

      {consentOpen ? (
        <Sheet
          title="Share this with the AI service?"
          description="Only this small summary is sent to the configured OpenAI model, once. Nothing is sent automatically, and nothing is sent if you decline."
          onClose={() => setConsentOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setConsentOpen(false)}>
                Don&apos;t share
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
          {capabilities?.requiresDemoCode ? (
            <div className="field">
              <label htmlFor="demoCode">Demo access code (from the organiser)</label>
              <input id="demoCode" type="password" autoComplete="off" value={demoCode} onChange={(e) => setDemoCode(e.target.value)} />
            </div>
          ) : null}
        </Sheet>
      ) : null}
    </div>
  );
}

function NaturalLanguageCard({
  form,
  update,
  onRead,
  aiAvailable,
  aiEnabled,
  aiBusy,
  onAi,
  aiError,
  canSpeak,
  listening,
  onVoice,
  parsed,
}: {
  form: FormState;
  update: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  onRead: () => void;
  aiAvailable: boolean;
  aiEnabled: boolean;
  aiBusy: boolean;
  onAi: () => void;
  aiError: string | null;
  canSpeak: boolean;
  listening: boolean;
  onVoice: () => void;
  parsed: OfflineInterpretation | null;
}) {
  return (
    <div className="card card-flat stack-sm">
      <strong>Or describe it in your own words</strong>
      <p className="field-help">For example: “Lecture 30 minutes late”, “Meeting cancelled”, or “Water unavailable until 2 PM”.</p>
      <div className="field">
        <label htmlFor="note">What changed?</label>
        <textarea id="note" maxLength={LIMITS.aiText} value={form.text} onChange={(e) => update('text', e.target.value)} />
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-secondary" onClick={onRead} disabled={!form.text.trim()}>
          Read my words on this device
        </button>
        {aiAvailable ? (
          <button type="button" className="btn btn-secondary" onClick={onAi} disabled={aiBusy || !form.text.trim()}>
            {aiBusy ? 'Interpreting…' : 'Ask AI to read it'}
          </button>
        ) : null}
        {canSpeak ? (
          <button type="button" className="btn btn-ghost" onClick={onVoice} aria-pressed={listening}>
            {listening ? 'Listening…' : 'Speak instead'}
          </button>
        ) : null}
      </div>
      {!aiEnabled ? <p className="faint">AI is off in Settings. Reading on this device still works without AI.</p> : null}
      {aiAvailable ? <p className="faint">AI only suggests what you meant. You confirm every field, and it never changes your plan.</p> : null}
      {canSpeak ? <p className="faint">Speech recognition is provided by your browser and may use a network service. Typing always works.</p> : null}
      {aiError ? (
        <div className="banner banner-warn" role="status">
          {aiError}
        </div>
      ) : null}
      {parsed ? <p className="faint">Device reading: {parsed.summary}</p> : null}
    </div>
  );
}
