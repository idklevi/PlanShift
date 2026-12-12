# PlanShift 2.3 — Implementation and Release Evidence

Date: 12 December 2026  
Source checkpoint: `d3f6a47fc68039a96c6af01607a18dea5bb94ee9`  
Previous verified checkpoint: `6667ea6608ad5d6662ed243b9f2649f8be675bae`  
Application: <https://planshift-aswqea7c.manus.space>  
Local production bundle: `assets/index-DtTnQ8Mg.js`

## 1. Summary

PlanShift 2.3 continues the local-first recovery planner. It adds provider-backed train identity discovery at the gateway, official Kochi Metro and Water Metro timetable data, multimodal buffer assessment, consented best-effort background check-ins, a full 237-query search benchmark, a re-executed 474-case register and a new railway probe run. It does not claim live railway data: no railway provider credential exists in this environment.

The most important correction in this revision is negative evidence handling. Four Southern Railway probes exposed silent fuzzy substitution: a request for an absent train number could resolve to a similar train. Service search now requires the exact five-digit number when one is supplied, so an unknown service returns an empty result instead of a plausible but wrong train.

## 2. Provider-backed railway work

`worker/providers/railradar.mjs` now normalizes the documented RailRadar train lookup response into a typed identity record. `worker/transport-gateway.mjs` exposes `/api/transport/trains/search` with validation, caching, rate limits and JSON errors. The journey planner performs a debounced, race-guarded identity lookup when a provider is configured, hydrates a dated schedule after selection, and labels the source. Selecting an identity never commits a plan; the user still reviews and adds the journey explicitly.

Provider capabilities distinguish service availability from confirmed reservations. No seat, fare or PNR claim is made. Manual entry remains available without a key, offline, and on provider failure.

The endpoint is tested with fixtures, including normalization, caching and failure sanitization. It has **not** been exercised against an authenticated RailRadar account because `RAILRADAR_API_KEY` is absent. The owner must add it as a server-side secret and confirm provider terms and quota. No live provider call, live running status, live route result or live recovery alternative is claimed.

## 3. Official Kochi transit

Kochi Metro data uses the official KMRL open-data GTFS for the 25-station Aluva–Tripunithura order and run-time offsets, plus the official timetable effective 17 February 2026 for headways. The GTFS feed's service period ended on 31 December 2025 and is labelled stale. Because exact 2026 per-trip times are not published, metro results are explicitly “official-frequency-derived” and show a headway window rather than a guaranteed departure.

Kochi Water Metro data uses the official schedule endpoint: 24 directed routes and 334 published departures. Results are labelled as a static published timetable, not live boat tracking.

Attribution is shown as “Contains data provided by Kochi Metro Rail Limited.” No endorsement is implied. Source URLs, retrieval date, licence notes and staleness are recorded in `docs/transit-sources.md` and in the JSON snapshots.

KSRTC, private buses and feeder buses remain manual-only. No current, licensed feed was obtained. The 2022 ODbL Jungle Bus subset was reviewed and rejected as a current-service source.

## 4. Multimodal and recovery

`src/domain/transit.ts` assesses walking, access and boarding buffers. Known buffers produce feasible or tight results. Unknown transfer times remain unknown and are never presented as guaranteed feasible. The official metro and Water Metro searches are direction-aware and expose ticket/source/quality labels.

The verified 2.2 recovery path is preserved: a real alternative is staged as a candidate, the user sees the proposal, and one atomic approval commits it. Cancelling leaves the original plan unchanged. Undo, daily schedule, missed/delayed reports and boarding questions continue to use the existing deterministic planner.

## 5. Background check-ins

Settings now offers an optional “best-effort background check-ins” action. It requests notification permission, registers periodic background sync only when the browser supports it, and stores a bounded snapshot of at most eight upcoming activity titles and times. Notes, locations, bookings and passengers are excluded.

The service worker handles `periodicsync`, shows a notification only near a due activity, and avoids duplicates. If the browser lacks periodic sync, permission is denied, or registration fails, PlanShift says so and remains foreground-only. Browser-controlled periodic sync is **not** a guaranteed alarm when the app is closed. Calendar export remains the dependable path.

## 6. Search benchmark

All 237 original queries were re-executed locally against the real identity index. Every query passed its expected identity or station outcome, with zero wrong silent selections.

| Query class | Total | Pass | Top-1 | Top-3 |
| --- | ---: | ---: | ---: | ---: |
| Train name or number | 121 | 121 | 121 | 121 |
| Normalization | 12 | 12 | 9 | 12 |
| Malayalam train names | 10 | 10 | 10 | 10 |
| Manglish natural language | 12 | 12 | 5 | 12 |
| English natural language | 13 | 13 | 7 | 13 |
| Station alias | 59 | 59 | 59 | 59 |
| Station multilingual | 10 | 10 | 10 | 10 |
| **Total** | **237** | **237** | **221 (93.25%)** | **237 (100%)** |

Average local search latency was about 20 ms. These are identity-index metrics, not national railway coverage. The index contains 36 mandatory services and 154 route-stop identities, plus the canonical stations added for the probe set.

The exact-number guard adds a regression test: `12695 Chennai Superfast` and `99999` return no match instead of a similar train.

## 7. Preserved 474-case register

The original 474 rows are preserved in order in `qa/artifacts/planshift-2.3/test-case-register-2.3.csv`. Fresh evidence updates each row; 31 new cases are appended.

| Layer | Cases | Pass | Blocked |
| --- | ---: | ---: | ---: |
| Unit, integration and gateway | 168 | 168 | 0 |
| End-to-end implementation | 20 | 20 | 0 |
| Independent QA audit | 23 | 23 | 0 |
| Search benchmark | 237 | 237 | 0 |
| Southern Railway probes | 57 | 42 | 15 |
| **Total** | **505** | **490** | **15** |

Execution counts were 168 Vitest tests, 20 Playwright E2E tests, 23 QA audit tests, 237 search queries and 57 railway probes. The 15 blocked probes require an authenticated provider or a service identity absent from the local snapshot; they are not counted as passes.

The 23-case QA audit was run twice: once against the production-shaped local server and once against the live deployment. Both runs passed 23/23. The live run is recorded in `qa/artifacts/planshift-2.3/live-qa-run-2.3.txt`.

## 8. Railway probes

The 55 preserved probes were re-executed. Forty-two resolved correctly or had valid local station coverage. Fifteen are blocked: thirteen preserved probes lack a local identity or direct service and need a live provider, and two independent holdouts outside the 36-service corpus are correctly absent.

No probe failed after the exact-number fix. The two holdouts are deliberate coverage checks, not fabricated timetable rows.

## 9. Defect closure

| Defect | 2.3 status | Evidence |
| --- | --- | --- |
| D-001 Search absent | Fixed locally | 237/237 benchmark; 42/57 probes; exact-number regression |
| D-002 Pre-approval mutation | Fixed | QA-009 and QA-022 |
| D-003 Missing live gateway | Partial | Gateway and provider discovery implemented; key absent; live verification pending |
| D-004 Generic horizon error | Fixed | QA-004 |
| D-005 Route manifest gaps | Fixed | QA-002 and QA-020 |
| D-006 Missing security headers | Fixed locally | QA-011; live check required |
| D-007 No station canonicalization | Fixed | QA-015 and search unit tests |
| D-008 No Kochi/bus feeds | Partial | Official metro and Water Metro integrated; bus feeds blocked |
| D-009 No background alerts | Partial | Consented periodic sync; best-effort only |
| D-010 No search empty state | Fixed | Provider/no-key/no-result E2E states |
| D-011 200% overflow | Fixed | QA-018 and QA-023 |

The machine-readable register is `qa/artifacts/planshift-2.3/defect-register-2.3.csv`.

## 10. Deployment

The Webdev project remains a container deployment with server routes before the SPA fallback. `/health` is the readiness path. The production image copies `server/` and `worker/`, so the JSON gateway is part of the deployed revision.

Without a provider key, `/api/transport/capabilities` returns 200 JSON with `transportEnabled: false`; journey search returns 503 JSON; unknown API paths return 404 JSON. These are intended unconfigured states, not a claim of live data.

Live verification is recorded in `qa/artifacts/planshift-2.3/deployment-2.3.json`. The published revision `d3f6a47` serves `assets/index-DtTnQ8Mg.js`, the expected bundle. `/health` returns 200 JSON, `/api/transport/capabilities` returns 200 JSON with `transportEnabled: false`, an unknown API path returns 404 JSON, and an unconfigured journey search returns 503 JSON. CSP, nosniff, frame denial, referrer policy, permissions policy, HSTS and `x-manus-proxy-mode: routed-server/1` were all observed.

## 11. External blockers

| Blocker | Owner action | Effect |
| --- | --- | --- |
| No `RAILRADAR_API_KEY` | Add as a server-side secret; confirm plan, quota and terms | Live train discovery, routes and running status remain blocked |
| No licensed national identity index | Obtain a redistribution-compatible train/station dataset | Local search remains a 36-service development snapshot |
| No current KSRTC/private/feeder bus feed | Obtain a licensed current feed | Bus journeys remain manual-only |
| No guaranteed background alarm service | Configure a push scheduler and credentials if guaranteed alerts are required | Periodic sync remains browser-controlled and best-effort |
| No physical devices, screen readers or participants | Run the supplied accessibility and usability protocol | Screen-reader, Android, iOS and human comprehension remain unverified |
| No Firefox/WebKit device run | Run cross-browser testing | Chromium is the only browser with executed evidence |

## 12. Release verdict

**Conditional private demo. Not an unconditional public release.**

The implementation materially improves local search, official Kochi transit, multimodal honesty, background consent and regression evidence. All locally executable suites pass. The release still cannot claim live railway integration, current bus coverage, guaranteed background alarms or human accessibility validation.

Indicative original-rubric score: **76/100**, up from the 2.2 estimate of 66/100 and the 2.1 baseline of 52/100. This is an engineering estimate, not an independently verified score. The gain comes from the 237/237 benchmark, 505-case register, official transit data and background capability. The cap comes from the missing provider key, absent current bus feed and lack of device/screen-reader evidence.

## 13. Reproduction

```bash
cd /home/ubuntu/planshift
npm ci --legacy-peer-deps
npm run typecheck
npm test
npm run build
npm run test:e2e
PORT=4176 npm run demo:serve
QA_BASE_URL=http://127.0.0.1:4176 npx playwright test -c playwright.qa.config.ts
python3 qa/build_register_2_3.py
```

Key artifacts:

- `qa/artifacts/planshift-2.3/test-case-register-2.3.csv`
- `qa/artifacts/planshift-2.3/test-register-summary-2.3.json`
- `qa/artifacts/planshift-2.3/search-benchmark-2.3.csv`
- `qa/artifacts/planshift-2.3/search-benchmark-2.3-summary.json`
- `qa/artifacts/planshift-2.3/southern-railway-probes-2.3.csv`
- `qa/artifacts/planshift-2.3/provider-capability-matrix-2.3.csv`
- `qa/artifacts/planshift-2.3/defect-register-2.3.csv`
- `qa/artifacts/planshift-2.3/deployment-2.3.json`
