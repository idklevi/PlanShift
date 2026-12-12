# PlanShift 2.4 QA report

**Release:** PlanShift 2.4  
**Test date:** 12 December 2026  
**Repository:** `/home/ubuntu/planshift`  
**Public URL:** `https://planshift-aswqea7c.manus.space`  
**Production bundle:** `assets/index-DoEdELHM.js`  
**Verdict:** implementation ready; live transport, provider breadth and human accessibility conditional.

## Executive result

PlanShift 2.4 passes every locally executable automated suite. The build passes strict TypeScript checking and production bundling. The unit/integration suite passes 171 tests across 13 files. Chromium passes 20 end-to-end cases. Firefox 162 and WebKit 27.2 pass the same 20 cases, giving 40 cross-browser passes. The local QA configuration passes 27 cases. The frozen search benchmark passes 237 of 237 queries, and the independent holdout set passes 30 of 30.

The benchmark now measures what the UI actually does after natural-language interpretation. Six cases were driven through the production UI; none produced a silent service or station-pair selection.

The release still has three material limits. RailRadar has no server credential. KSRTC and private-bus data has no licensed current feed. Human screen-reader, participant and physical-device testing has not been performed. Loko live status is implemented in the adapter but not exposed as a production action.

## Scope and method

The QA pass covered:

- deterministic planning, validation, recovery approval, cancellation, Undo and revision history;
- local IndexedDB persistence and backup/restore;
- service-worker and offline behavior;
- rail identity search, intent parsing and ambiguity handling;
- direct browser Loko dated search and provider-policy compliance;
- national identity index generation, lazy loading and provenance checks;
- Kochi Metro reverse-direction calculations and multimodal buffers;
- transit provenance persistence;
- responsive layout, 200% text zoom and automated WCAG 2.2 A/AA checks;
- API routing, JSON error contracts and security headers.

The primary commands were:

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
CROSS_BROWSER=1 npm run test:e2e
PORT=4176 npm run demo:serve
QA_BASE_URL=http://127.0.0.1:4176 npx playwright test -c playwright.qa.config.ts
npx vitest run tests/qa/benchmark-2.4.test.ts
```

The QA suite ran twice: once on `http://127.0.0.1:4176` and once against `https://planshift-aswqea7c.manus.space`. Both runs passed 27/27. The production-shaped server mounts the transport gateway, serves the built SPA and applies the security header policy.

## Automated suite results

| Suite | Cases | Pass | Fail | Notes |
| --- | ---: | ---: | ---: | --- |
| TypeScript | Project | Pass | 0 | `tsc -b` |
| Vitest | 171 | 171 | 0 | 13 files |
| Chromium E2E | 20 | 20 | 0 | Production build |
| Firefox E2E | 20 | 20 | 0 | Firefox 162 headless |
| WebKit E2E | 20 | 20 | 0 | WebKit 27.2 headless |
| Local QA | 27 | 27 | 0 | 23 audit plus 4 new 2.4 cases |
| Live QA | 27 | 27 | 0 | Same suite against the public URL |
| Benchmark | 237 | 237 | 0 | Frozen labels |
| Holdouts | 30 | 30 | 0 | Hand-authored, outside original set |
| Silent selection | 6 | 6 | 0 | Actual production UI |

The suite counts are execution counts, not a deduplicated total. The benchmark is also invoked by Vitest; it is reported separately because it measures query-level outcomes rather than test functions.

## Search benchmark

The benchmark uses `qa/benchmark/expectations-2.4.json`. The original 237 queries preserve their category labels. The 30 holdouts were authored separately and are not used to tune the implementation.

| Query class | Total | Pass | Station top-1 | Service top-3 |
| --- | ---: | ---: | ---: | ---: |
| Train name or number | 121 | 121 | 0 applicable | 121/121 |
| Search normalization | 12 | 12 | 9/12 | 12/12 |
| Malayalam train names | 10 | 10 | 0 applicable | 10/10 |
| Manglish natural language | 12 | 12 | 5/12 | 12/12 |
| English natural language | 13 | 13 | 7/13 | 13/13 |
| Station alias | 59 | 59 | 59/59 | 0 applicable |
| Station multilingual | 10 | 10 | 10/10 | 0 applicable |
| **Original total** | **237** | **237** | **75/75** | **141/141** |

| Holdout class | Total | Pass |
| --- | ---: | ---: |
| Train name or number | 10 | 10 |
| Station alias | 6 | 6 |
| Station multilingual | 3 | 3 |
| English natural language | 7 | 7 |
| Search normalization | 2 | 2 |
| Malayalam train name | 1 | 1 |
| Manglish natural language | 1 | 1 |
| **Holdout total** | **30** | **30** |

Intent accuracy is 35/35 on the original set and 9/9 on holdouts. No-result integrity is 3/3 and 2/2. Category denominators are fixed, so a category cannot pass by having no applicable rows.

The benchmark is an identity and intent benchmark. It does not establish that every train runs on a particular date. Dated operation is tested separately through Loko and the provider gateway.

## Silent-selection measurement

`tests/qa/silent-selection-2.4.spec.ts` drives the production UI. For each query it records selected result rows, chosen-identity cards and the service-number field after pressing Interpret.

| Query | Route prefill expected | Selected rows | Chosen card | Service field | Wrong selection |
| --- | --- | ---: | ---: | --- | --- |
| I missed Chennai Mail. | No | 0 | 0 | Empty | No |
| Chennai | No | 0 | 0 | Empty | No |
| Kannur ninn Kozhikode | Yes | 0 | 0 | Empty | No |
| vande bharat | No | 0 | 0 | Empty | No |
| I don't remember the train name. | No | 0 | 0 | Empty | No |
| Malabar to Calicut | No | 0 | 0 | Empty | No |

The Kannur–Kozhikode case prefills the station pair, as intended, but does not select a service. The measurement is recorded with `measured: true`, six cases and zero wrong silent selections.

## Railway provider evidence

Loko was checked against its documented terms and base URL. The adapter uses `https://lokox.devh.in`, no credentials, CORS-enabled browser requests, a 300 ms client guard and bounded caches.

One live, user-initiated dated route search returned 22 services. The UI selected service 12618. Playwright recorded one direct browser request to `/api/v1/search/route` and zero server-proxy requests. No polling, scraping, mirroring or bulk live batch was performed.

RailRadar was not called live because no `RAILRADAR_API_KEY` exists. The server gateway's fixture tests cover schedule, status, segment, date, rate-limit and failure paths. These tests do not prove provider availability.

Loko's live-status function is implemented and normalized to the application's status schema. The 2.4 UI has no running-status action, so the release does not claim a user-facing live-status feature.

## National identity index

The national index was built from DataMeet commit `e0c538a1e41ae5eace454d2818902e1065608e16` under CC0 1.0. It contains 8,990 stations, 5,208 trains and 417,080 schedule rows. 8,697 stations have coordinates. The compressed artifact is 3,977,860 bytes with SHA-256 `a4ce6356d5e9ddfce08f726d06924874bc6f4e9da64dddd420079132064e1556`.

The quality report records zero duplicate station codes, zero duplicate train numbers and zero route endpoints missing from the station index. The dataset was gathered in 2016 and is not current operation.

The browser test records zero national-index requests before the user opens nationwide search. After opening it, station and train lookups pass. The index is absent from the main bundle and the Workbox precache.

## Transit calculations and provenance

The reverse Kochi Metro defect was fixed by using the absolute directional offset difference. An exhaustive 600-ordered-pair test passes. The reverse-direction provenance E2E stores operator, source, retrieval time, schedule version, service reference, exact-versus-frequency-derived status, expected window, uncertainty, staleness and user-modified state.

Multimodal assessment treats an omitted buffer as unknown, not zero. Feasible, tight, unknown and infeasible results remain distinct. Frequency windows are not rewritten as exact times.

## Accessibility

Playwright and axe scanned Today, Recovery, Review, Settings and the journey planner with WCAG 2.0, 2.1 and 2.2 A/AA tags. No serious or critical violations were reported. Keyboard focus, dialog trapping and Escape handling are covered by E2E tests.

The journey form was checked at 200% text zoom at 320, 390 and 768 px. The 2.4 regression reports no horizontal overflow. The prior 14 px overflow at 390 px and 76 px overflow at 320/768 px are fixed.

No human screen-reader session, disabled-user study or manual WCAG conformance audit was performed. The release must not claim certified accessibility.

## Cross-browser and devices

The 20-case E2E suite passes in Chromium, Firefox 162 and WebKit 27.2 in headless mode. This is 60 executions in total and 40 passes beyond Chromium.

No physical Android device, iPhone or branded Safari installation was tested. Install prompts, storage eviction behavior and periodic background sync remain device-dependent.

## Security and API contracts

The container applies HSTS, `X-Content-Type-Options: nosniff`, frame denial, a restrictive CSP, `Referrer-Policy` and a minimal `Permissions-Policy`. The application CSP adds only `https://lokox.devh.in`. Public hosting also injects `https://manus-analytics.com` for platform analytics; that origin is visible in the observed public header.

`/health` returns JSON 200. `/api/transport/capabilities` returns JSON with the Loko browser capability and the RailRadar server state. An unknown API path returns JSON 404. An unconfigured journey search returns JSON 503. The national index is served as `application/gzip` with `no-cache` and `nosniff`.

The post-publish checks are recorded in `PlanShift_2.4_Deployment_Receipt.json`.

## Defects and blockers

The 2.4 register contains 20 entries: 15 fixed, 3 partial, 1 open and 1 unverified.

Fixed defects include absent search, pre-approval mutation, generic horizon errors, route-manifest gaps, missing security headers, station aliases, search empty states, 200% overflow, reverse metro duration, omitted multimodal buffers, unconnected natural-language interpretation, incomplete provenance, permissive benchmark scoring, limited national identity and Chromium-only E2E.

Partial items are the missing RailRadar credential, absent current bus feed and best-effort-only background alerts. The open item is the unexposed Loko live-status action. The unverified item is human accessibility and physical-device testing.

## Unverified items

- RailRadar live availability, quota and response quality.
- Loko live running status in a production user action.
- Current KSRTC, private-bus and feeder-bus service.
- Human screen-reader behavior and participant comprehension.
- Physical Android and iPhone installation and background behavior.
- Guaranteed closed-app alarms.
- Branded Safari and non-headless browser differences.

## Release decision

The implementation is ready for a public demonstration of local recovery, manual and provider-backed journey entry, official Kochi static schedules, Loko dated search and historical national identity search.

Do not describe the release as guaranteed live railway monitoring, current nationwide timetable coverage, integrated bus planning or certified accessible software. Those claims require the external items above.
