/* PlanShift background check-ins: best-effort periodic sync only, never an alarm guarantee. */
const BG_CACHE = 'planshift-background-v1';
const BG_KEY = '/__planshift/checkins.json';

async function readCheckins() {
  try {
    const cache = await caches.open(BG_CACHE);
    const response = await cache.match(BG_KEY);
    if (!response) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function writeCheckins(snapshot) {
  try {
    const cache = await caches.open(BG_CACHE);
    await cache.put(BG_KEY, new Response(JSON.stringify(snapshot), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    // A failed write only risks a repeat notification; it must not break the worker.
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag !== 'planshift-checkins') return;
  event.waitUntil((async () => {
    const snapshot = await readCheckins();
    if (!snapshot || !Array.isArray(snapshot.checkins)) return;
    const now = Date.now();
    const notified = new Set(snapshot.notified || []);
    for (const item of snapshot.checkins.slice(0, 8)) {
      if (typeof item.start !== 'number' || typeof item.title !== 'string') continue;
      const key = item.id + ':' + item.start;
      if (notified.has(key)) continue;
      // Only remind near the start, never for stale or far-future activities.
      if (item.start < now - 5 * 60 * 1000 || item.start > now + 20 * 60 * 1000) continue;
      await self.registration.showNotification('PlanShift check-in', {
        body: item.title + (item.kind === 'transport' ? ' — your transport is due soon.' : ' starts soon.'),
        tag: 'planshift-' + key,
        icon: '/icons/192.png',
        badge: '/icons/192.png',
        data: { url: '/', activityId: item.id },
      });
      notified.add(key);
    }
    snapshot.notified = Array.from(notified).slice(-40);
    await writeCheckins(snapshot);
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = (event.notification.data && event.notification.data.url) || '/';
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if ('focus' in client) {
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
