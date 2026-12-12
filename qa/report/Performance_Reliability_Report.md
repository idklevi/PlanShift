# Performance and Reliability Report

**Environment:** headless Chromium, live HTTPS deployment, no network throttling, single cold context. These are indicative numbers, not a field-performance benchmark.

## 1. Measured first load

| Metric | Value |
|---|---:|
| DOMContentLoaded | 831 ms |
| Load event | 833 ms |
| Document transfer | 1,740 bytes |
| JS requests | 5 |
| JS transfer | 253,670 bytes |
| Resources | 10 |

The app ships one large application chunk (about 851 KB raw / 253 KB gzip) plus Workbox. There is no route-level code splitting. On a slow mobile connection the first load will be noticeably slower than this sandbox measurement. The service worker precaches about 20 entries (~1,051 KiB), so repeat/offline loads are faster after installation.

No Lighthouse score, TTFB breakdown, CPU throttling, memory profile, long-task trace or slow-3G test was captured. The numbers above should not be presented as a performance guarantee.

## 2. Offline and PWA

QA-014 passed: `/manifest.webmanifest` and `/sw.js` are reachable, and the service worker contains a precache manifest. The existing E2E suite verifies offline reload after the first visit and manual journey entry offline. The app labels cached transport results and refuses to serve cached HTML as an API result.

Limits: no background sync, no push, no silent update, no storage persistence request, and no two-tab live synchronization. A new version waits for the user to tap Reload.

## 3. Recovery reliability

The deterministic planner is the strongest reliability component. It uses bounded candidate search (1,000 checks, 1.5 s per proposal), rejects invalid schedules, preserves protected downstream commitments and exposes conflicts rather than silently moving fixed events. QA-005 confirms that a delay warning does not move dinner.

The mocked alternative path is not reliable in the approval sense. It writes the replacement and marks the original skipped before the user approves. A failed/abandoned review leaves a mutated plan. This is a correctness defect, not a performance issue, and it blocks recovery release.

No live provider outage, rate-limit, timeout, retry or stale-cache behavior was tested against a real service. The gateway’s fixture tests cover these paths deterministically, but that is not live evidence.

## 4. Background behavior

Check-ins are evaluated while the app is open or resumed. There is no service-worker push handler, no server-side monitor and no fleet-wide event ingestion. A user who closes the app will not receive a delay, cancellation or platform-change alert. The app documents this, but it is a major reliability gap for a travel assistant.

## 5. Stress and concurrency

Not tested: long soak, thousands of activities, 50-revision history pruning under load, rapid repeated saves, multi-tab concurrent edits, IndexedDB quota exhaustion, storage eviction and backup import of a 5 MB boundary file. The repository has stale-commit rejection tests and a 50-revision cap test, but no live multi-tab stress.

## 6. Verdict

**CONDITIONAL GO for offline/manual demo; NO-GO for live travel reliability.** The app shell, deterministic scheduler and manual offline path are credible. Live provider performance, background tracking, load behavior and recovery atomicity are not.
