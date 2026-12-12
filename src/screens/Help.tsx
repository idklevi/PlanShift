import { useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { SAMPLE_FIXTURES } from '../data/seed';

export function HelpScreen() {
  const app = useApp();
  const [busyId, setBusyId] = useState<string | null>(null);
  const prefs = app.settings?.defaultPreferences;

  const tryExample = async (id: string) => {
    setBusyId(id);
    try {
      const opened = await store.startSample(id);
      if (opened) navigate('/recovery');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="screen screen--narrow help-screen">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Back" onClick={() => navigate('/')}>
          ←
        </button>
        <p className="eyebrow">Help</p>
      </div>
      <h1>How PlanShift works</h1>
      <p className="lead">
        PlanShift keeps one day in front of you and helps you recover when something changes. It does not add more to your day, and it never
        moves protected time without you.
      </p>

      <section className="card stack" aria-labelledby="basics-heading">
        <h2 id="basics-heading">The basics</h2>
        <ol className="help-steps">
          <li>
            <strong>Add what you know.</strong> A title and an estimate are enough. Everything else is optional.
          </li>
          <li>
            <strong>Use the day.</strong> Today shows the current step, what comes next, and anything that needs a decision.
          </li>
          <li>
            <strong>When something changes, say what happened.</strong> PlanShift shows one recommended way to recover. Other options stay under
            “Show other options”.
          </li>
          <li>
            <strong>You decide.</strong> Nothing is saved until you accept a plan. You can also keep the day unchanged.
          </li>
        </ol>
        <p className="faint">
          One-Step shows a single activity and a single main button. Calm mode hides counts and decoration. Advanced mode shows scores and full
          search details. All four use the same plans and the same engine.
        </p>
      </section>

      <section className="card stack" aria-labelledby="examples-heading">
        <h2 id="examples-heading">Try an example</h2>
        <p className="muted">
          Examples are isolated practice days with their own simulated clock. They never mix with your real plans. Each one opens at the moment
          something changes, so you can try recovery straight away.
        </p>
        <div className="stack-sm">
          {SAMPLE_FIXTURES.map((f) => (
            <div key={f.id} className="example-row">
              <div>
                <strong>{f.name}</strong>
                <p className="field-help">{f.description}</p>
              </div>
              <button type="button" className="btn btn-sm btn-secondary" disabled={busyId !== null} onClick={() => void tryExample(f.id)}>
                {busyId === f.id ? 'Starting…' : 'Try it'}
              </button>
            </div>
          ))}
        </div>
        <p className="faint">
          An example cannot replace a day that has your real plan. If you already have one open, finish or leave it first, or open a day with no
          plans.
        </p>
      </section>

      <section className="card stack" aria-labelledby="access-heading">
        <h2 id="access-heading">Accessibility</h2>
        <ul className="plain-list">
          <li>Every control can be reached with a keyboard, and the main content has a skip link.</li>
          <li>Buttons and fields are at least 44 by 44 pixels on touch screens.</li>
          <li>Text can be enlarged in Settings or with browser zoom. Layouts reflow at 320 pixels wide.</li>
          <li>Reduce motion is respected from your system and can also be turned on in Settings.</li>
          <li>Calm mode removes progress counts, decorative dots and animation.</li>
          <li>Status changes are announced politely. Time values always come with a text label.</li>
          <li>Read-aloud uses your browser&apos;s voice when one is available; the app says so when it is not.</li>
        </ul>
        <p className="faint">Automated checks cannot catch every problem. If something is hard to use, the limitation is in the app, not in you.</p>
      </section>

      <section className="card stack" aria-labelledby="privacy-heading">
        <h2 id="privacy-heading">Privacy and AI</h2>
        <p className="muted">
          Plans, routines and history stay in this browser. AI help is off by default. When it is on and you consent, one short summary of the
          change is sent to fill in a form; you still check every field. AI never schedules, saves or books anything.
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/privacy')}>
            Read the privacy page
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/install')}>
            Install and offline help
          </button>
        </div>
      </section>

      <section className="card stack" aria-labelledby="limits-heading">
        <h2 id="limits-heading">Known limits</h2>
        <ul className="plain-list">
          <li>PlanShift is not a medical device and does not diagnose or treat anything.</li>
          <li>It cannot guarantee reminders when the app is closed. Export the day to a calendar if you need alarms.</li>
          <li>It does not know traffic, weather, travel time or how long a real task will take.</li>
          <li>When a duration or resource availability is unknown, it leaves that value unknown instead of inventing one.</li>
          <li>Examples are simulated. They are for practice, not evidence of how the app performs in real life.</li>
          <li>If a change leaves no workable plan, PlanShift records the conflict and shows what still overlaps.</li>
        </ul>
      </section>

      <section className="card stack" aria-labelledby="onboard-heading">
        <h2 id="onboard-heading">Show the welcome screen again</h2>
        <p className="muted">This replays the short introduction and lets you choose a starting view again.</p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={async () => {
            await store.saveSettings({ onboarded: false });
            navigate('/');
          }}
        >
          Replay welcome
        </button>
        {prefs ? <p className="faint">Current view: {prefs.calmMode ? 'Calm' : prefs.experience === 'advanced' ? 'Advanced' : 'Standard'}.</p> : null}
      </section>

      <p className="faint">PlanShift 2.0. Made for one day at a time.</p>
    </div>
  );
}
