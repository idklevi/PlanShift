import { navigate } from '../app/router';
import { useApp } from '../app/store';

export function PrivacyScreen() {
  const app = useApp();
  const aiConfigured = Boolean(app.capabilities?.aiEnabled);
  return (
    <div className="screen screen--narrow">
      <div className="screen-header">
        <p className="eyebrow">Privacy</p>
        <h1>Where your plans live</h1>
      </div>

      <section className="card stack-sm">
        <h2>On this device</h2>
        <p>
          Plans, routines, history and settings are stored in this browser&apos;s IndexedDB for this site. There is no account and no server
          database. Clearing site data, using private browsing, or browser storage cleanup can remove them.
        </p>
        <p>Backups are plain JSON files. They are not encrypted. Anyone with the file can read your schedules.</p>
      </section>

      <section className="card stack-sm">
        <h2>Optional AI</h2>
        <p>
          AI is {aiConfigured ? 'configured on this deployment' : 'not configured on this deployment'} and off by default. When you use it, you are
          shown exactly what would be shared and asked to confirm. Only the disruption text, the time, and titles/times/priorities of up to 50
          relevant activities are sent through a server-side gateway to the configured OpenAI model.
        </p>
        <p>
          Requests are capped and never retried automatically. PlanShift does not log prompts or schedule text. Provider-side retention depends on
          the provider account configuration; this app cannot guarantee deletion and makes no claim of anonymity.
        </p>
        <p>Notes, contacts, health details, other days and your whole calendar are never sent.</p>
      </section>

      <section className="card stack-sm">
        <h2>What PlanShift does not do</h2>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li>No analytics, advertising, trackers or session recording.</li>
          <li>No third-party CDNs or remote fonts.</li>
          <li>No background location, microphone or camera use.</li>
          <li>No automatic messages, bookings, cancellations or payments.</li>
        </ul>
      </section>

      <section className="card stack-sm">
        <h2>Limits</h2>
        <p>
          PlanShift cannot guarantee absolute erasure from your device (for example, filesystem journaling or browser caches) or from external
          services you shared data with. Deleting local data removes what this app stored, not what other software stored.
        </p>
        <p className="faint">This page describes this build. If you deploy your own copy with a different gateway or provider, update it.</p>
      </section>

      <button type="button" className="btn btn-secondary" onClick={() => navigate('/settings')}>
        Back to Settings
      </button>
    </div>
  );
}
