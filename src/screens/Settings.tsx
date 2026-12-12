import { useMemo, useRef, useState } from 'react';
import { navigate } from '../app/router';
import { store, useApp } from '../app/store';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Sheet } from '../components/Sheet';
import { downloadICS, exportPlanICS } from '../integrations/calendar';
import { backgroundCapability, enableBackgroundCheckins, saveBackgroundSnapshot } from '../app/background';
import type { Backup } from '../domain/schemas';
import { AI_CONSENT_VERSION } from '../domain/schemas';
import type { Capabilities } from '../integrations/ai';

const FALLBACK_ZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
  'UTC',
];

export function SettingsScreen() {
  const app = useApp();
  const settings = app.settings;
  const prefs = settings?.defaultPreferences;
  const [importPreview, setImportPreview] = useState<{ backup: Backup | null; planCount: number; routineCount: number; existing: number; error: string | null } | null>(null);
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('merge');
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [backgroundPending, setBackgroundPending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const zones = useMemo(() => {
    try {
      const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone');
      return supported && supported.length > 0 ? supported : FALLBACK_ZONES;
    } catch {
      return FALLBACK_ZONES;
    }
  }, []);

  if (!settings || !prefs) {
    return (
      <div className="screen">
        <h1>Settings</h1>
        <p className="muted">Settings are still loading.</p>
      </div>
    );
  }

  const requestPersist = async () => {
    try {
      if (!navigator.storage?.persist) {
        setNotice('This browser does not offer persistent storage. Export a backup instead.');
        return;
      }
      const granted = await navigator.storage.persisted?.();
      if (granted) {
        setNotice('This browser already treats the data as persistent.');
        return;
      }
      const ok = await navigator.storage.persist();
      setNotice(ok ? 'The browser agreed to keep storage. It can still be cleared by you or by the browser.' : 'The browser did not grant persistent storage. Export a backup instead.');
    } catch {
      setNotice('Persistent storage could not be requested.');
    }
  };

  const exportBackup = async () => {
    try {
      const backup = await store.getRepoPublic().exportBackup(true);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `planshift-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Backup downloaded. It contains your personal schedules; keep it private.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'The backup could not be created.');
    }
  };

  const onFile = async (file: File | null) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setImportPreview({ backup: null, planCount: 0, routineCount: 0, existing: 0, error: 'This file is larger than 5 MB.' });
      return;
    }
    const text = await file.text();
    const preview = await store.getRepoPublic().inspectImport(text);
    setImportPreview(preview);
  };

  const doImport = async () => {
    if (!importPreview?.backup) return;
    try {
      await store.getRepoPublic().importBackup(importPreview.backup, importMode);
      setImportPreview(null);
      await store.reloadAll();
      setNotice('Backup imported.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'The import failed; nothing was changed.');
    }
  };

  const requestNotifications = async () => {
    if (!('Notification' in window)) {
      setNotice('This browser does not support notifications.');
      return;
    }
    const result = await Notification.requestPermission();
    await store.saveSettings({ notificationsAsked: true });
    setNotice(
      result === 'granted'
        ? 'Notifications allowed. PlanShift can only show a reminder while it is open; it cannot guarantee alarms when closed.'
        : 'Notifications were not allowed. The in-app indicators still work.',
    );
  };

  const requestBackground = async () => {
    setBackgroundPending(true);
    try {
      const result = await enableBackgroundCheckins(app.plan);
      setNotice(result.message);
      if (result.enabled) await saveBackgroundSnapshot(app.plan);
    } catch {
      setNotice('Background check-ins could not be enabled. PlanShift will keep reminders foreground-only.');
    } finally {
      setBackgroundPending(false);
    }
  };

  return (
    <div className="screen">
      <div className="screen-header">
        <p className="eyebrow">PlanShift</p>
        <h1>Settings</h1>
        <p className="muted">Everything here is stored in this browser. There is no account, and nothing is sent anywhere unless you turn on AI help.</p>
      </div>

      {notice ? (
        <div className="banner banner-info" role="status">
          {notice}
        </div>
      ) : null}

      <div className="settings-grid">
        <section className="card stack" aria-labelledby="experience-heading">
          <h2 id="experience-heading">How PlanShift looks and works</h2>
          <fieldset className="experience-options">
            <legend className="field-help">Choose the amount of detail you want to see.</legend>
            <label className={`experience-option${prefs.experience === 'standard' ? ' is-selected' : ''}`}>
              <input
                type="radio"
                name="experience"
                checked={prefs.experience === 'standard'}
                onChange={() => void store.savePreferences({ experience: 'standard' })}
              />
              <span>
                <strong>Standard</strong>
                <span className="field-help" style={{ display: 'block' }}>
                  One recommended plan, the details you need, and extra options tucked away.
                </span>
              </span>
            </label>
            <label className={`experience-option${prefs.experience === 'advanced' ? ' is-selected' : ''}`}>
              <input
                type="radio"
                name="experience"
                checked={prefs.experience === 'advanced'}
                onChange={() => void store.savePreferences({ experience: 'advanced' })}
              />
              <span>
                <strong>Advanced</strong>
                <span className="field-help" style={{ display: 'block' }}>
                  Adds scores, search details and full lists for planning and debugging.
                </span>
              </span>
            </label>
            <label className={`experience-option${prefs.calmMode ? ' is-selected' : ''}`}>
              <input
                type="checkbox"
                checked={prefs.calmMode}
                onChange={(e) => void store.savePreferences({ calmMode: e.target.checked })}
              />
              <span>
                <strong>Calm</strong>
                <span className="field-help" style={{ display: 'block' }}>
                  Fewer counts, softer colours and no decoration. This can be combined with Standard or Advanced.
                </span>
              </span>
            </label>
          </fieldset>

          <div className="card-inset stack-sm">
            <strong>One-Step</strong>
            <p className="field-help">A screen with one thing at a time and one main button. It is always available; it is not a separate saved mode.</p>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/focus')}>
              Open One-Step now
            </button>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="theme">Theme</label>
              <select id="theme" value={prefs.theme} onChange={(e) => void store.savePreferences({ theme: e.target.value as 'system' | 'light' | 'dark' })}>
                <option value="system">Follow system</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="scale">Text size</label>
              <select
                id="scale"
                value={prefs.textScale}
                onChange={(e) => void store.savePreferences({ textScale: e.target.value as 'normal' | 'large' | 'extra-large' })}
              >
                <option value="normal">Normal</option>
                <option value="large">Large</option>
                <option value="extra-large">Extra large</option>
              </select>
            </div>
          </div>

          <label className="checkbox">
            <input type="checkbox" checked={prefs.reduceMotion} onChange={(e) => void store.savePreferences({ reduceMotion: e.target.checked })} />
            <span>Reduce motion</span>
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={prefs.progressVisible} onChange={(e) => void store.savePreferences({ progressVisible: e.target.checked })} />
            <span>
              Show “done” counts
              <span className="field-help" style={{ display: 'block' }}>
                When off, PlanShift never shows how many tasks are finished. Calm mode hides them too.
              </span>
            </span>
          </label>
          <div className="field">
            <label htmlFor="colour">Colour intensity</label>
            <select
              id="colour"
              value={prefs.colorIntensity}
              onChange={(e) => void store.savePreferences({ colorIntensity: e.target.value as 'full' | 'soft' })}
            >
              <option value="full">Full colour</option>
              <option value="soft">Softer colour</option>
            </select>
          </div>

          <h3>Check-ins and travel</h3>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={prefs.proactiveCheckins !== false}
              onChange={(e) => void store.savePreferences({ proactiveCheckins: e.target.checked })}
            />
            <span>
              Ask one relevant check-in at a time
              <span className="field-help" style={{ display: 'block' }}>
                Questions are based on your schedule and reports. Time alone never completes or misses an activity.
              </span>
            </span>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={prefs.reducedCheckins === true}
              onChange={(e) => void store.savePreferences({ reducedCheckins: e.target.checked })}
            />
            <span>Ask less often (closer to the actual time)</span>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={prefs.connectionWarnings !== false}
              onChange={(e) => void store.savePreferences({ connectionWarnings: e.target.checked })}
            />
            <span>Warn when a journey arrival leaves a tight connection</span>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={prefs.transportStatusRefresh !== false}
              onChange={(e) => void store.savePreferences({ transportStatusRefresh: e.target.checked })}
            />
            <span>Offer live train status checks</span>
          </label>
          <p className="field-help">
            Live train lookup is never automatic. Use “Check live status” on a journey, so provider quota is spent only when you ask. Location is not requested.
          </p>
        </section>

        <section className="card stack" aria-labelledby="planning-heading">
          <h2 id="planning-heading">Planning</h2>
          <div className="field">
            <label htmlFor="tz">Time zone</label>
            <select id="tz" value={settings.timeZone} onChange={(e) => void store.saveSettings({ timeZone: e.target.value })}>
              {[settings.timeZone, ...zones.filter((z) => z !== settings.timeZone)].map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
            <span className="field-help">Detected from this device. Times and daylight-saving changes use this zone.</span>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="dayStart">Day starts</label>
              <input id="dayStart" type="time" value={prefs.dayStartLocal} onChange={(e) => void store.savePreferences({ dayStartLocal: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="dayEnd">Day ends</label>
              <input id="dayEnd" type="time" value={prefs.dayEndLocal} onChange={(e) => void store.savePreferences({ dayEndLocal: e.target.value })} />
            </div>
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={settings.hour12} onChange={(e) => void store.saveSettings({ hour12: e.target.checked })} />
            <span>Use 12-hour clock labels</span>
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={prefs.preserveFamiliar} onChange={(e) => void store.savePreferences({ preserveFamiliar: e.target.checked })} />
            <span>
              Prefer keeping things where they are
              <span className="field-help" style={{ display: 'block' }}>
                The recommended plan will try to leave unchanged activities alone.
              </span>
            </span>
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={prefs.allowOptionalDeferral} onChange={(e) => void store.savePreferences({ allowOptionalDeferral: e.target.checked })} />
            <span>Allow optional activities to be left off a recovery</span>
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={prefs.preferRest} onChange={(e) => void store.savePreferences({ preferRest: e.target.checked })} />
            <span>Keep protected breaks and leave gaps unfilled</span>
          </label>
          <div className="field">
            <label htmlFor="choices">How many alternatives to show under “Show other options”</label>
            <select
              id="choices"
              value={prefs.maxChoices}
              onChange={(e) => void store.savePreferences({ maxChoices: Number(e.target.value) as 1 | 2 | 3 })}
            >
              <option value={1}>1 — recommended only</option>
              <option value={2}>2 — one alternative</option>
              <option value={3}>3 — show all</option>
            </select>
          </div>
        </section>

        <section className="card stack" aria-labelledby="ai-heading">
          <h2 id="ai-heading">Privacy and AI</h2>
          <AiStatus capabilities={app.capabilities} />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={prefs.aiEnabled}
              onChange={(e) => {
                if (!e.target.checked) {
                  void store.savePreferences({ aiEnabled: false, aiShareConsentVersion: null });
                } else {
                  void store.savePreferences({ aiEnabled: true });
                }
              }}
            />
            <span>
              Allow AI to help fill in the change form
              <span className="field-help" style={{ display: 'block' }}>
                Off by default. You still confirm every field. The offline form and phrase checker always work without AI. Consent to send one small summary is asked each time consent is not recorded.
              </span>
            </span>
          </label>
          <p className="faint">
            Consent version {prefs.aiShareConsentVersion ?? 'not given'}. Current policy version {AI_CONSENT_VERSION}.{' '}
            {prefs.aiShareConsentVersion ? (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => void store.savePreferences({ aiShareConsentVersion: null })}>
                Withdraw consent
              </button>
            ) : null}
          </p>
          <p className="faint">
            The AI never schedules, never saves and never books anything. Requests go through a server-side gateway, are capped, and are never retried automatically. Plans stay on this device.
          </p>
        </section>

        <section className="card stack" aria-labelledby="reminders-heading">
          <h2 id="reminders-heading">Reminders</h2>
          <p className="muted">
            PlanShift shows what is due while it is open. On browsers that support periodic background sync, you can optionally ask for a best-effort check-in; the browser controls the timing. Calendar export is the dependable option.
          </p>
          <p className="faint">
            {backgroundCapability().reason} Only upcoming activity titles and times are saved for this; notes, locations and bookings are not.
          </p>
          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={() => void requestNotifications()}>
              Allow notifications (while open)
            </button>
            <button type="button" className="btn btn-secondary" disabled={backgroundPending} onClick={() => void requestBackground()}>
              {backgroundPending ? 'Checking browser support…' : 'Enable best-effort background check-ins'}
            </button>
            {app.plan ? (
              <button type="button" className="btn btn-secondary" onClick={() => downloadICS(`planshift-${app.plan!.localDate}.ics`, exportPlanICS(app.plan!))}>
                Export day for calendar alerts
              </button>
            ) : null}
          </div>
        </section>

        <section className="card stack card-wide" aria-labelledby="data-heading">
          <h2 id="data-heading">Your data</h2>
          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={() => void exportBackup()}>
              Export backup (.json)
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}>
              Import backup
            </button>
            <input
            ref={fileRef}
            type="file"
            aria-label="Import backup file"
            accept="application/json,.json"
              className="visually-hidden"
              onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <p className="field-help">Backups contain your schedules and are not encrypted. Keep the file private. Import is validated before anything changes.</p>
          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={() => void requestPersist()}>
              Ask browser to keep storage
            </button>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmClear(true)}>
              Delete all local data
            </button>
          </div>
        </section>

        <section className="card stack" aria-labelledby="help-heading">
          <h2 id="help-heading">Help</h2>
          <p className="muted">A short guide, example days, accessibility notes and known limits.</p>
          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/help')}>
              Open Help
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/install')}>
              Install and offline help
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/privacy')}>
              Privacy
            </button>
          </div>
          <dl>
            <div className="kv">
              <dt>Version</dt>
              <dd>PlanShift 2.0</dd>
            </div>
            <div className="kv">
              <dt>Storage</dt>
              <dd>{app.storageMode === 'indexeddb' ? 'This browser (IndexedDB)' : 'Temporary memory only'}</dd>
            </div>
            <div className="kv">
              <dt>Offline</dt>
              <dd>{app.online ? 'Online now' : 'Offline — local plans still work'}</dd>
            </div>
            <div className="kv">
              <dt>AI</dt>
              <dd>{app.capabilities?.aiEnabled ? (app.capabilities.aiAuthorized ? 'Configured' : 'Needs demo access') : 'Disabled'}</dd>
            </div>
          </dl>
          <p className="faint">Not a medical device. No diagnosis, treatment or emergency service. Uses open-source components listed in THIRD_PARTY_NOTICES.md.</p>
        </section>
      </div>

      {importPreview ? (
        <Sheet
          title={importPreview.error ? 'This backup cannot be imported' : 'Import backup?'}
          description="Nothing is written until you confirm."
          onClose={() => setImportPreview(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setImportPreview(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" disabled={Boolean(importPreview.error) || !importPreview.backup} onClick={() => void doImport()}>
                Import
              </button>
            </>
          }
        >
          {importPreview.error ? (
            <div className="banner banner-danger">{importPreview.error}</div>
          ) : (
            <div className="stack-sm">
              <p>
                {importPreview.planCount} days and {importPreview.routineCount} routines. There {importPreview.existing === 1 ? 'is' : 'are'} {importPreview.existing} existing day(s) in this browser.
              </p>
              <fieldset>
                <legend>How should it be applied?</legend>
                <label className="checkbox">
                  <input type="radio" name="mode" checked={importMode === 'merge'} onChange={() => setImportMode('merge')} />
                  <span>Merge: keep existing days, add new ones, keep the newer version when both exist.</span>
                </label>
                <label className="checkbox">
                  <input type="radio" name="mode" checked={importMode === 'replace'} onChange={() => setImportMode('replace')} />
                  <span>Replace everything currently stored.</span>
                </label>
              </fieldset>
              <p className="faint">Export a backup of the current data first if you choose replace.</p>
            </div>
          )}
        </Sheet>
      ) : null}

      {confirmClear ? (
        <ConfirmDialog
          title="Delete all local data?"
          danger
          confirmLabel="Delete everything"
          onCancel={() => setConfirmClear(false)}
          onConfirm={async () => {
            setConfirmClear(false);
            try {
              await store.getRepoPublic().clearAll();
              await store.reloadAll();
              setNotice('Local plans, history and settings were deleted. The app itself remains installed.');
            } catch (err) {
              setNotice(err instanceof Error ? err.message : 'The data could not be deleted.');
            }
          }}
          body={
            <div className="stack-sm">
              <p>This removes every plan, routine, revision and setting from this browser. It cannot be undone unless you have a backup.</p>
              <p>It cannot erase anything a third-party AI provider may have retained from an earlier request.</p>
            </div>
          }
        />
      ) : null}
    </div>
  );
}

function AiStatus({ capabilities }: { capabilities: Capabilities | null }) {
  if (!capabilities) {
    return <p className="faint">The AI gateway could not be reached. Manual recovery works normally.</p>;
  }
  if (!capabilities.aiEnabled) return <p className="faint">AI is disabled on this deployment. Manual recovery works normally.</p>;
  if (!capabilities.aiAuthorized) return <p className="faint">AI is configured but needs a demo access code. You will be asked for it in the change form.</p>;
  return <p className="faint">AI interpretation is available. Web search is {capabilities.webSearchEnabled ? 'enabled' : 'disabled'}.</p>;
}
