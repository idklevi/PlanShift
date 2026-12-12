import type { Plan } from '../domain/schemas';

const CACHE = 'planshift-background-v1';
const KEY = '/__planshift/checkins.json';

export interface BackgroundCheckin {
  id: string;
  title: string;
  start: number;
  end: number;
  kind: string;
}

export interface BackgroundSnapshot {
  savedAt: number;
  checkins: BackgroundCheckin[];
  notified: string[];
}

type PeriodicRegistration = ServiceWorkerRegistration & {
  periodicSync?: {
    register: (tag: string, options?: { minInterval?: number }) => Promise<void>;
    unregister: (tag: string) => Promise<void>;
    getTags: () => Promise<string[]>;
  };
};

export function backgroundCapability(): { supported: boolean; reason: string } {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return { supported: false, reason: 'This browser has no service-worker support.' };
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { supported: false, reason: 'This browser has no notification support.' };
  }
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return { supported: false, reason: 'Background reminders need HTTPS.' };
  }
  return { supported: true, reason: 'Periodic background check-ins can be requested; the browser decides when they run.' };
}

/** Build a bounded snapshot; no notes, locations, passengers or booking data leave the page. */
export function snapshotForBackground(plan: Plan | null, now = Date.now()): BackgroundSnapshot {
  const checkins = (plan?.activities ?? [])
    .filter((a) => a.scheduled && a.status !== 'completed' && a.status !== 'skipped' && a.scheduled.end > now - 60_000)
    .sort((a, b) => (a.scheduled?.start ?? 0) - (b.scheduled?.start ?? 0))
    .slice(0, 8)
    .map((a) => ({
      id: a.id,
      title: a.title.slice(0, 90),
      start: a.scheduled!.start,
      end: a.scheduled!.end,
      kind: a.transport ? 'transport' : a.category,
    }));
  return { savedAt: now, checkins, notified: [] };
}

async function readSnapshot(): Promise<BackgroundSnapshot | null> {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(CACHE);
  const response = await cache.match(KEY);
  if (!response) return null;
  try {
    return (await response.json()) as BackgroundSnapshot;
  } catch {
    return null;
  }
}

/** Persist the current day for the service worker. Safe to call when unsupported. */
export async function saveBackgroundSnapshot(plan: Plan | null): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  const previous = await readSnapshot();
  const snapshot = snapshotForBackground(plan);
  snapshot.notified = previous?.notified ?? [];
  const cache = await caches.open(CACHE);
  await cache.put(KEY, new Response(JSON.stringify(snapshot), { headers: { 'Content-Type': 'application/json' } }));
  return true;
}

export async function clearBackgroundSnapshot(): Promise<void> {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(CACHE);
  await cache.delete(KEY);
}

export async function enableBackgroundCheckins(plan: Plan | null): Promise<{ enabled: boolean; message: string }> {
  const capability = backgroundCapability();
  if (!capability.supported) return { enabled: false, message: capability.reason };
  if (Notification.permission === 'denied') {
    return { enabled: false, message: 'Notifications are blocked for this site. Allow them in browser settings, or use calendar export.' };
  }
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') return { enabled: false, message: 'Notifications were not allowed. Nothing was enabled.' };

  const registration = (await navigator.serviceWorker.ready) as PeriodicRegistration;
  if (!registration.periodicSync) {
    return {
      enabled: false,
      message: 'Notifications are allowed, but this browser does not support periodic background sync. PlanShift will keep reminders foreground-only and honest.',
    };
  }
  try {
    await registration.periodicSync.register('planshift-checkins', { minInterval: 15 * 60 * 1000 });
    await saveBackgroundSnapshot(plan);
    return {
      enabled: true,
      message: 'Background check-ins requested. The browser controls their timing; they are best-effort, not guaranteed alarms. Calendar export remains the dependable option.',
    };
  } catch {
    return {
      enabled: false,
      message: 'The browser declined periodic background sync. PlanShift will not pretend to run alarms when closed; use calendar export instead.',
    };
  }
}

export async function disableBackgroundCheckins(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const registration = (await navigator.serviceWorker.ready) as PeriodicRegistration;
  try {
    await registration.periodicSync?.unregister('planshift-checkins');
  } catch {
    // The registration may already be gone; clearing the snapshot is still safe.
  }
  await clearBackgroundSnapshot();
}

export async function backgroundEnabled(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const registration = (await navigator.serviceWorker.ready) as PeriodicRegistration;
    const tags = (await registration.periodicSync?.getTags()) ?? [];
    return tags.includes('planshift-checkins');
  } catch {
    return false;
  }
}
