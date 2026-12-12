import { navigate } from '../app/router';
import { useApp } from '../app/store';
import { useInstall } from '../hooks/useInstall';
import { useOfflineReady } from '../hooks/useOfflineReady';

export function InstallHelpScreen() {
  const { canInstall, standalone, outcome, promptInstall } = useInstall();
  const offlineReady = useOfflineReady();
  const app = useApp();

  return (
    <div className="screen screen--narrow">
      <div className="screen-header">
        <p className="eyebrow">Install</p>
        <h1>Keep PlanShift on your phone</h1>
      </div>

      <div className="banner banner-info">
        <div>
          <p className="banner-title">{standalone ? 'You are using the installed app' : 'You are using PlanShift in a browser'}</p>
          <p>
            {offlineReady
              ? 'The app is cached and ready offline. Open it once more after installing to confirm.'
              : 'Keep this tab open for a moment while online so the app can finish caching for offline use.'}
          </p>
        </div>
      </div>

      {canInstall ? (
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={async () => {
            await promptInstall();
          }}
        >
          Install PlanShift
        </button>
      ) : (
        <p className="muted">
          {standalone
            ? 'No install needed. Updates arrive automatically when you next open the app online.'
            : outcome === 'dismissed'
              ? 'Installation was dismissed. You can try again from the browser menu whenever you like.'
              : 'This browser has not offered an automatic install prompt. Follow the steps for your browser below.'}
        </p>
      )}

      <section className="card stack-sm">
        <h2>Android (Chrome, Edge, Samsung Internet)</h2>
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          <li>Open the browser menu (three dots).</li>
          <li>Choose “Install app” or “Add to Home screen”.</li>
          <li>Confirm. PlanShift opens in its own window.</li>
        </ol>
      </section>

      <section className="card stack-sm">
        <h2>iPhone and iPad (Safari)</h2>
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          <li>Tap the Share button.</li>
          <li>Choose “Add to Home Screen”.</li>
          <li>Confirm with “Add”.</li>
        </ol>
        <p className="faint">A home-screen shortcut may open in Safari rather than a standalone window, depending on iOS version. The app still works the same.</p>
      </section>

      <section className="card stack-sm">
        <h2>Desktop</h2>
        <p>Look for the install icon in the address bar, or use the browser menu → “Install PlanShift”.</p>
      </section>

      <section className="card stack-sm">
        <h2>Using it offline</h2>
        <p>
          Open PlanShift once while online and keep it open briefly. After that, saved days, editing and recovery work without a connection. The
          first-ever visit needs a connection.
        </p>
        <p className="faint">
          Your browser can clear or evict local data, especially when storage is low or you clear site data. Export a backup from Settings
          regularly. PlanShift cannot promise permanent storage, background reminders or guaranteed alarms.
        </p>
      </section>

      <button type="button" className="btn btn-secondary" onClick={() => navigate('/')}>
        Back to Today
      </button>
      <p className="faint">App version 1.0.0 · {app.storageMode === 'indexeddb' ? 'IndexedDB storage' : 'temporary memory storage'}</p>
    </div>
  );
}
