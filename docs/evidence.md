# Evidence

All results below were produced in this task's sandbox on 2026-12-12. Nothing here is projected or estimated unless marked as such. Where a result is missing, it is listed as not run rather than claimed.

Environment: Ubuntu sandbox, Node 22.23.4, npm 10.9.9, Chromium Headless Shell 160 (Playwright 1.66.0), network available. Time zone used in tests: `Asia/Kolkata`, fixed clock `2026-12-12T10:30:00+05:30`.

## Type check

```
$ npm run typecheck
> tsc -b --pretty false
(no output; exit code 0)
```

Strict TypeScript, `noUncheckedSideEffectImports`, `verbatimModuleSyntax`, tests included.

## Unit, integration and gateway tests

```
$ npm test
 Test Files  8 passed (8)
      Tests  143 passed (143)
```

Breakdown:

| File | Tests | Focus |
| --- | --- | --- |
| `tests/unit/time.test.ts` | 11 | wall clock, DST gap/overlap, day bounds, gaps/merges, formatting |
| `tests/unit/planner.test.ts` | 39 | D01–D17, D19–D22, D24–D36, D41–D45 |
| `tests/unit/calendar.test.ts` | 12 | ICS export/folding/escaping/UID/SEQUENCE, import, recurrence bounds, TZID |
| `tests/unit/features.test.ts` | 13 | 2.0 guided recovery, phrase checker, sample clocks |
| `tests/unit/transport.test.ts` | 19 | attention, service dates, segments, catchability, downstream impact, ranking |
| `tests/integration/repository.test.ts` | 21 | persistence, CAS, undo, corrupt record, rollback, backup/import, routines, memory fallback |
| `tests/gateway/gateway.test.mjs` | 11 | AI off/key missing/demo code/429/timeout/invalid output/limits/secret leakage |
| `tests/gateway/transport-gateway.test.mjs` | 17 | methods, validation, origins, rate limits, cache/dedup, provider normalization, safe errors |

The 100-activity scenario (D35) is asserted to complete in under 1,500 ms and did pass; the planner also enforces a 1,000-check and 1.5 s budget per proposal. Individual timings are not printed, so no exact millisecond figure is claimed here.

## End-to-end tests

```
$ npx playwright install chromium   # downloaded Chromium Headless Shell 160
$ E2E_BASE_URL=http://127.0.0.1:4176 npx playwright test
  ✓  18 tests passed (29.4s)
```

The suite runs against the **production build** served by `vite preview` on port 4176, with the service worker active. It covers onboarding, guided recovery, unknown duration, One-Step, Calm, persistence, offline reload, history, five viewport widths, axe scans of Today/Recovery/Review/Settings and the manual Journey Planner, manual metro creation, offline manual entry, one proactive check-in, and the train-delay demo. Offline is simulated with `context.setOffline(true)` after `navigator.serviceWorker.ready`; the app shell and saved day render offline.

Known harmless noise: the preview's Vite proxy logs `ECONNREFUSED 127.0.0.1:8787` for `/api/capabilities` because no Worker is running in the E2E environment. The app treats this as "AI unavailable" and continues.

## Production build

```
$ npm run build
dist/assets/index-DPMqeU4T.js   850,850 bytes
dist/assets/index-nJyhNfrV.css   41,390 bytes
dist/assets/virtual_pwa-register-Czh9gmuK.js       920 bytes
dist/assets/workbox-window.prod.es5-BBnX5xw4.js  5,750 bytes
dist/sw.js, dist/workbox-*.js, dist/manifest.webmanifest
PWA: precache 20 entries (1,050.83 KiB)
```

Gzip size of the main bundle: 253.18 KB. No route-level code splitting; the chunk-size warning is expected and documented.

## Worker bundle check

```
$ npx esbuild worker/index.ts --bundle --format=esm --platform=neutral --outfile=/tmp/worker-bundle.mjs
  /tmp/worker-bundle.mjs  749.9kb
Done in 27ms
```

This proves the Worker and the shared gateway compile and bundle (including Zod). It does **not** prove a Cloudflare deployment; `wrangler dev` and `wrangler deploy` were not run because no Cloudflare credentials exist in this environment.

## Real AI call (recorded)

The Node demo server was run with `AI_ENABLED=true`, a private `AI_DEMO_CODE`, and `AI_MODEL=gemini-3.8-flash`. A realistic request (lecture overrun, assignment deadline, fixed meeting, laptop resource) was sent with curl:

```
$ time curl -s -X POST http://127.0.0.1:4173/api/interpret \
    -H 'content-type: application/json' -H "x-demo-code: <private>" --data-binary @/tmp/req.json
overrun 25 ['act-lecture'] The lecture ran 25 minutes over, causing a delay.
real 0m6.937s
```

Sanitized response fields: `intent=overrun`, `delayMin=25`, `targetIds=["act-lecture"]`, `requiresConfirmation=true`, `usage.model=gemini-3.8-flash`, `usage.latencyMs≈6900`. The API key was never printed and is not in any file or response.

An earlier attempt with `gpt-5-mini` and `max_tokens=800` returned no content because the reasoning model consumed the whole budget (`finish_reason: length`); the gateway now uses `max_completion_tokens` (4,000 default). This is recorded because it explains the default model choice and the timeout.

## Gateway and server behaviour

| Check | Result |
| --- | --- |
| `GET /api/capabilities` | 200, `aiEnabled=true`, `requiresDemoCode=true` |
| `POST /api/interpret` without code | 401 |
| `POST /api/interpret` with invalid JSON | 400 |
| `POST /api/interpret` with 40 KB body | 413 |
| `POST /api/interpret` with valid code | 200, validated result |
| `GET /api/nope` | 404 JSON |
| SPA route `/history` | 200 `index.html` |
| Path traversal `..%2f..%2fetc/passwd` | 404 |
| Static responses | CSP, nosniff, no-referrer, DENY framing, permissions policy |
| Cache headers | hashed assets immutable; HTML, manifest, `sw.js` no-cache |

## Public HTTPS preview

URL: <https://4173-iz2ouisjifv4nxnl1uren-57f66c5c.sg1.manus.computer>

| Resource | Status | Content type |
| --- | --- | --- |
| `/` | 200 | text/html |
| `/manifest.webmanifest` | 200 | application/manifest+json |
| `/sw.js` | 200 | text/javascript |
| `/icons/192.png` | 200 | image/png |
| `/icons/512.png` | 200 | image/png |
| `/icons/maskable-512.png` | 200 | image/png |
| `/icons/apple-touch-icon.png` | 200 | image/png |
| `/api/capabilities` | 200 | application/json |

The preview is served by `server/demo-server.mjs` through the platform's HTTPS forwarding URL. AI is enabled with a **private demo code** (not stored in this repository) and a 50/day cap. The server is a long-running process in this sandbox; if the sandbox is reset, the URL stops working and can be restarted with `npm run demo:serve`.

## Not measured or not run

Physical-device installation (Android/iOS), Safari/Firefox, a formal manual accessibility audit, Cloudflare deployment, a live RailRadar call, multi-tab browser conflict, offline editing after reload (only offline reload and offline manual journey entry were tested), and oversized-backup rejection were not run. Automated axe scans did run and found zero serious/critical violations on the five screens listed above. See `docs/validation.md` for the full matrix.
