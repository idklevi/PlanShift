import { store } from './store';

type UpdateFn = (reload?: boolean) => Promise<void>;

let updateServiceWorker: UpdateFn | null = null;
export let offlineAssetsReady = false;

/** Register the generated service worker in production builds only. */
export function registerServiceWorker(): void {
  if (import.meta.env.DEV || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  void import('virtual:pwa-register').then(({ registerSW }) => {
    updateServiceWorker = registerSW({
      immediate: true,
      onNeedRefresh() {
        store.setUpdateReady(true);
      },
      onOfflineReady() {
        offlineAssetsReady = true;
        window.dispatchEvent(new CustomEvent('planshift:offline-ready'));
      },
      onRegisteredSW(_url, registration) {
        if (!registration) return;
        // Periodic check is bounded and only while the app is open.
        setInterval(() => {
          if (document.visibilityState === 'visible' && navigator.onLine) {
            void registration.update().catch(() => undefined);
          }
        }, 60 * 60 * 1000);
      },
      onRegisterError() {
        // Registration failure is not fatal; the app still works online.
      },
    });
  });
}

export async function activateUpdate(): Promise<void> {
  if (!updateServiceWorker) {
    window.location.reload();
    return;
  }
  try {
    await updateServiceWorker(true);
  } catch {
    window.location.reload();
  }
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const ios = (window.navigator as { standalone?: boolean }).standalone === true;
  return window.matchMedia?.('(display-mode: standalone)').matches || ios;
}
