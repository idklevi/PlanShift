import { useEffect } from 'react';
import { store, useApp } from './store';
import { navigate, usePath } from './router';
import { activateUpdate } from './pwa';
import { AccessibleToast } from '../components/AccessibleToast';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Icon, type IconName } from '../components/Icon';
import { TodayScreen } from '../screens/Today';
import { PlanEditor } from '../screens/PlanEditor';
import { RecoveryScreen } from '../screens/Recovery';
import { ReviewScreen } from '../screens/Review';
import { FocusScreen } from '../screens/Focus';
import { RoutinesScreen } from '../screens/Routines';
import { HistoryScreen } from '../screens/History';
import { SettingsScreen } from '../screens/Settings';
import { InstallHelpScreen } from '../screens/InstallHelp';
import { PrivacyScreen } from '../screens/Privacy';
import { HelpScreen } from '../screens/Help';
import { JourneyPlanner } from '../screens/JourneyPlanner';
import { useInstall } from '../hooks/useInstall';
import { useConnectivity } from '../hooks/useConnectivity';

const NAV: Array<{ href: string; label: string; icon: IconName; match: (p: string) => boolean }> = [
  { href: '/', label: 'Today', icon: 'today', match: (p) => p === '/' },
  { href: '/routines', label: 'Routines', icon: 'routines', match: (p) => p.startsWith('/routines') },
  { href: '/history', label: 'History', icon: 'history', match: (p) => p.startsWith('/history') },
  { href: '/settings', label: 'Settings', icon: 'settings', match: (p) => p.startsWith('/settings') || p.startsWith('/privacy') || p.startsWith('/install') || p.startsWith('/help') },
];

function useTheme() {
  const app = useApp();
  const theme = app.settings?.defaultPreferences.theme ?? 'system';
  const textScale = app.settings?.defaultPreferences.textScale ?? 'normal';
  const reduceMotion = app.settings?.defaultPreferences.reduceMotion ?? false;
  const calmMode = app.settings?.defaultPreferences.calmMode ?? false;
  const colorIntensity = app.settings?.defaultPreferences.colorIntensity ?? 'full';

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      root.dataset.theme = resolved;
    };
    apply();
    media.addEventListener?.('change', apply);
    return () => media.removeEventListener?.('change', apply);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.textScale = textScale;
    document.body.classList.toggle('reduce-motion', reduceMotion);
    document.documentElement.dataset.calm = calmMode ? 'true' : 'false';
    document.documentElement.dataset.color = colorIntensity;
  }, [textScale, reduceMotion, calmMode, colorIntensity]);
}

function Routes({ path }: { path: string }) {
  if (path === '/') return <TodayScreen />;
  if (path === '/focus') return <FocusScreen />;
  if (path === '/activity/new') return <PlanEditor />;
  if (path === '/journey/new') return <JourneyPlanner />;
  const editMatch = path.match(/^\/activity\/([A-Za-z0-9-]+)$/);
  if (editMatch) return <PlanEditor activityId={editMatch[1]} />;
  if (path === '/recovery') return <RecoveryScreen />;
  if (path === '/review') return <ReviewScreen />;
  if (path === '/routines') return <RoutinesScreen />;
  if (path === '/history') return <HistoryScreen />;
  if (path === '/settings') return <SettingsScreen />;
  if (path === '/install') return <InstallHelpScreen />;
  if (path === '/privacy') return <PrivacyScreen />;
  if (path === '/help') return <HelpScreen />;
  return (
    <div className="screen screen--narrow">
      <h1>That page does not exist</h1>
      <p className="muted">The link may be old or mistyped.</p>
      <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
        Go to Today
      </button>
    </div>
  );
}

function InstallBar() {
  const app = useApp();
  const { canInstall, promptInstall } = useInstall();
  const dismissed = Boolean(app.settings?.installPromptDismissedAt);
  if (!canInstall || dismissed) return null;
  return (
    <div className="install-bar">
      <div className="install-bar-inner">
        <Icon name="install" width={20} height={20} aria-hidden="true" />
        <span style={{ flex: 1 }}>Install PlanShift for full-screen, offline use.</span>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void promptInstall()}>
          Install
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => void store.saveSettings({ installPromptDismissedAt: Date.now() })}
        >
          Not now
        </button>
      </div>
    </div>
  );
}

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 36 36" aria-hidden="true" focusable="false">
      <rect x="1.5" y="1.5" width="33" height="33" rx="9" fill="var(--primary)" stroke="var(--ink)" strokeWidth="2.5" />
      <path d="M18 8v20M9.3 13l17.4 10M26.7 13 9.3 23" stroke="var(--ink)" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="18" cy="18" r="3.4" fill="var(--danger)" stroke="var(--ink)" strokeWidth="2" />
    </svg>
  );
}

export function App() {
  const app = useApp();
  const path = usePath();
  useTheme();
  useConnectivity();
  const hideNav = path === '/recovery' || path === '/review' || path === '/focus';

  useEffect(() => {
    void store.init();
  }, []);

  useEffect(() => {
    if (!app.ready) return;
    void import('./pwa').then((m) => m.registerServiceWorker());
  }, [app.ready]);

  useEffect(() => {
    if (!app.ready || !app.plan) return;
    void import('./background').then(async (m) => {
      if (await m.backgroundEnabled()) await m.saveBackgroundSnapshot(app.plan);
    });
  }, [app.ready, app.plan]);

  useEffect(() => {
    const main = document.getElementById('main');
    if (!main) return;
    main.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [path]);

  return (
    <div className="app-shell">
      <div className="bg-deco" aria-hidden="true">
        <span className="deco-circle" />
        <span className="deco-square" />
        <span className="deco-triangle" />
        <span className="deco-cross" />
        <span className="deco-dot" />
        <span className="deco-sun" />
      </div>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {app.updateReady ? (
        <div className="banner banner-info" role="status" style={{ borderRadius: 0, justifyContent: 'center' }}>
          <div className="row-between" style={{ maxWidth: 760, width: '100%' }}>
            <span>A new version is ready. Your saved plans are already stored.</span>
            <span className="btn-row">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void activateUpdate()}>
                Reload
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => store.setUpdateReady(false)}>
                Later
              </button>
            </span>
          </div>
        </div>
      ) : null}

      <header className="app-header">
        <div className="app-header-inner">
          <span className="brand">
            <BrandMark />
            PlanShift
          </span>
          <span className="header-spacer" />
          {!app.online ? (
            <span className="status-pill" data-state="warn" title="Saved plans still work">
              <span className="dot" aria-hidden="true" /> Offline
            </span>
          ) : null}
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <AccessibleToast />
        {!app.ready ? (
          <div className="screen screen--narrow" role="status">
            <p className="muted">Opening your local plans…</p>
          </div>
        ) : (
          <ErrorBoundary>
            <Routes path={path} />
          </ErrorBoundary>
        )}
      </main>

      <InstallBar />

      {!hideNav ? <nav className="bottom-nav" aria-label="Main">
        <div className="bottom-nav-inner">
          <span className="nav-brand">
            <BrandMark />
            PlanShift
          </span>
          {NAV.map((item) => (
            <button
              key={item.href}
              type="button"
              className="nav-item"
              aria-current={item.match(path) ? 'page' : undefined}
              onClick={() => navigate(item.href)}
            >
              <Icon name={item.icon} aria-hidden="true" />
              {item.label}
            </button>
          ))}
        </div>
      </nav> : null}
    </div>
  );
}
