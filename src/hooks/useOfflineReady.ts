import { useEffect, useState } from 'react';
import { useApp } from '../app/store';

/**
 * Offline readiness requires a controlling service worker, at least one
 * app-shell cache and an open database. It is never assumed.
 */
export function useOfflineReady(): boolean {
  const { ready } = useApp();
  const [controlled, setControlled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (!('serviceWorker' in navigator)) {
        if (!cancelled) setControlled(false);
        return;
      }
      const reg = await navigator.serviceWorker.getRegistration();
      const hasController = Boolean(navigator.serviceWorker.controller);
      let hasCache = false;
      try {
        hasCache = 'caches' in window && (await caches.keys()).some((k) => k.includes('workbox') || k.includes('planshift'));
      } catch {
        hasCache = false;
      }
      if (!cancelled) setControlled(Boolean(reg && hasController && hasCache));
    };
    void check();
    const onReady = () => void check();
    window.addEventListener('planshift:offline-ready', onReady);
    navigator.serviceWorker?.addEventListener?.('controllerchange', onReady);
    return () => {
      cancelled = true;
      window.removeEventListener('planshift:offline-ready', onReady);
      navigator.serviceWorker?.removeEventListener?.('controllerchange', onReady);
    };
  }, [ready]);

  return ready && controlled;
}
