import { useState } from 'react';
import { store } from '../app/store';

type Choice = 'simple' | 'calm' | 'one-step' | 'detailed';

const CHOICES: Array<{ id: Choice; label: string; help: string }> = [
  { id: 'simple', label: 'Simple everyday view', help: 'One next step and only the details you need.' },
  { id: 'calm', label: 'Reduced visual stimulation', help: 'Softer colours, fewer decorations and no progress counters.' },
  { id: 'one-step', label: 'One action at a time', help: 'Start with the focused next-step screen.' },
  { id: 'detailed', label: 'More detailed control', help: 'Show the full timeline and technical options up front.' },
];

export function Onboarding({ onTryExample, onOneStep }: { onTryExample: () => void; onOneStep: () => void }) {
  const [choice, setChoice] = useState<Choice>('simple');
  const [saving, setSaving] = useState(false);

  const finish = async (mode: 'start' | 'example' | 'skip' | 'one-step') => {
    setSaving(true);
    const selected = mode === 'skip' ? 'simple' : choice;
    await store.savePreferences({
      experience: selected === 'detailed' ? 'advanced' : 'standard',
      calmMode: selected === 'calm',
      progressVisible: selected !== 'calm',
    }, { silent: true });
    await store.saveSettings({ onboarded: true }, { silent: true });
    setSaving(false);
    if (mode === 'example') onTryExample();
    if (mode === 'one-step') onOneStep();
  };

  return (
    <section className="onboarding card" aria-labelledby="welcome-heading">
      <p className="eyebrow">Welcome to PlanShift</p>
      <h1 id="welcome-heading">When plans change, find your next step.</h1>
      <p className="muted">
        PlanShift helps you adjust your day when something unexpected happens. It protects important commitments, reduces unnecessary decisions
        and shows you a manageable way forward.
      </p>

      <ol className="onboarding-points">
        <li>
          <strong>PlanShift helps when a day changes.</strong>
          <span>You do not need a perfect schedule to start.</span>
        </li>
        <li>
          <strong>You can tell it what happened.</strong>
          <span>Choose a common situation or describe it in your own words.</span>
        </li>
        <li>
          <strong>Nothing changes until you approve it.</strong>
          <span>You can keep your old plan, or undo a change afterwards.</span>
        </li>
      </ol>

      <fieldset>
        <legend>How would you like to start?</legend>
        <div className="stack-sm">
          {CHOICES.map((c) => (
            <label key={c.id} className="option-row">
              <input type="radio" name="onboarding-choice" checked={choice === c.id} onChange={() => setChoice(c.id)} />
              <span>
                {c.label}
                <span className="field-help" style={{ display: 'block' }}>
                  {c.help}
                </span>
              </span>
            </label>
          ))}
        </div>
        <p className="field-help">You can change this at any time in Settings, or from the Help page.</p>
      </fieldset>

      <div className="stack-sm">
        <button type="button" className="btn btn-primary btn-block" onClick={() => void finish(choice === 'one-step' ? 'one-step' : 'start')} disabled={saving}>
          Start planning
        </button>
        <div className="btn-row">
          <button type="button" className="btn btn-secondary" onClick={() => void finish('example')} disabled={saving}>
            Try an example
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void finish('skip')} disabled={saving}>
            Skip introduction
          </button>
        </div>
      </div>
      <p className="faint">PlanShift is a practical planning tool, not a medical device or a substitute for professional care.</p>
    </section>
  );
}
