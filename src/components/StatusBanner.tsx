import { useConnectivity } from '../hooks/useConnectivity';
import { useOfflineReady } from '../hooks/useOfflineReady';
import { useApp } from '../app/store';

export function StatusPill({ label, state, title }: { label: string; state: 'ok' | 'off' | 'warn' | 'error'; title?: string }) {
  return (
    <span className="status-pill" data-state={state} title={title}>
      <span className="dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function StatusBanner() {
  const online = useConnectivity();
  const offlineReady = useOfflineReady();
  const { capabilities, storageMode } = useApp();

  return (
    <div className="row" aria-label="App status">
      {online ? (
        <StatusPill label="Online" state="ok" />
      ) : (
        <StatusPill label={offlineReady ? 'Offline — saved plans still work' : 'Offline'} state={offlineReady ? 'warn' : 'off'} />
      )}
      <StatusPill
        label={offlineReady ? 'Ready offline' : 'Offline setup pending'}
        state={offlineReady ? 'ok' : 'warn'}
        title={offlineReady ? 'The app shell is cached and the local database is open.' : 'Open the app once online and keep this tab open briefly to finish caching.'}
      />
      <StatusPill
        label={capabilities?.aiEnabled && capabilities.aiAuthorized ? 'AI available' : 'AI off'}
        state={capabilities?.aiEnabled && capabilities.aiAuthorized ? 'ok' : 'off'}
        title="AI is optional. Recovery works without it."
      />
      {storageMode === 'memory' ? <StatusPill label="Temporary storage" state="error" title="Changes will not survive a reload." /> : null}
    </div>
  );
}
