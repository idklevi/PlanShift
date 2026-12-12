# PlanShift 2.4 release report

PlanShift 2.4 keeps the local-first recovery planner and extends it beyond the 36-service catalogue. It adds a keyless railway provider that is legitimate under its client-only terms, a provenance-backed national identity index, corrected transit calculations and a stricter benchmark. The 2.4 build passes all locally executable suites. Live provider breadth and human accessibility remain conditional.

## 1. What changed

### Railway discovery

`src/integrations/loko.ts` adds direct browser access to Loko for station search, train identity, dated routes, schedules and an explicit live-status adapter. The transport gateway marks Loko as `browser-direct`; it is never proxied. The client enforces a 300 ms minimum between calls and caches successful responses.

The journey planner can search Loko directly, preserve the selected service and show its provider/source provenance. RailRadar remains available as a server provider when `RAILRADAR_API_KEY` is configured. The unconfigured state remains an explicit JSON error, not an HTML fallback.

### National identity index

`scripts/build-railway-index.mjs` builds a pinned CC0 index from DataMeet commit `e0c538a1e41ae5eace454d2818902e1065608e16`. The index contains 8,990 stations, 5,208 trains and 417,080 schedule rows; 8,697 stations have coordinates.

`src/data/nationalIndex.ts` loads a 3.98 MB gzip artifact only after a person opens nationwide search. It verifies the version and `currentOperation: false`, decompresses with `DecompressionStream` and caches the parsed index in IndexedDB. The artifact is not in the main bundle or the Workbox precache.

The index is historical identity evidence. It is not a timetable, availability feed, platform feed or booking source.

### Natural language and multimodal workflows

`interpretRailQuery()` is connected to the journey planner and recovery screen. Explicit route descriptions prefill the station pair. Ambiguous city groups do not prefill two stations. Identity-only or unclear text never selects a service. Six UI cases measured zero wrong silent selections.

`assessMultimodal()` is connected to journey creation and review. Its result is persisted with the journey. Omitted buffers are treated as unknown rather than zero.

### Reverse metro and provenance

The reverse Kochi Metro calculation now uses the absolute difference between directional offsets. A 600-ordered-pair test covers every direction pair. It does not clamp a negative result.

Transit records now persist operator/provider, source, retrieval date, schedule version, exact-versus-frequency-derived status, expected windows, service reference, uncertainty, staleness and user-modified state. Frequency-derived metro windows remain windows. The reverse-direction persistence E2E passes.

### Benchmark

`qa/benchmark/expectations-2.4.json` freezes 237 original labels and 30 hand-authored holdouts. Scoring uses category-specific denominators. Silent selection is measured by driving the production UI, not by a constant.

| Suite | Result |
| --- | ---: |
| Original benchmark | 237/237 |
| Holdouts | 30/30 |
| Intent | 35/35 |
| Station top-1 | 75/75 |
| Service top-3 | 141/141 |
| No-result integrity | 3/3 |
| Holdout intent | 9/9 |
| Holdout station top-1 | 15/15 |
| Holdout service top-3 | 14/14 |
| Holdout no-result | 2/2 |
| Silent-selection cases | 6 |
| Wrong silent selections | 0 |

## 2. Verification

| Layer | Result | Evidence |
| --- | --- | --- |
| TypeScript | PASS | `npm run typecheck` |
| Vitest | 171 tests, 13 files, PASS | `qa/artifacts/planshift-2.4/test-register-summary-2.4.json` |
| Chromium E2E | 20/20 PASS | Playwright output |
| Firefox + WebKit | 40/40 PASS | Cross-browser Playwright projects |
| Local QA | 27/27 PASS | QA server `127.0.0.1:4176` |
| Live QA | 27/27 PASS | Public URL; `live-qa-run-2.4.txt` |
| Benchmark | 237/237 PASS | `search-benchmark-2.4-summary.json` |
| Holdouts | 30/30 PASS | `search-holdout-2.4-summary.json` |
| Loko live | 22 dated results, 1 direct browser request, 0 proxy requests | `loko-live-integration.json` |
| National index UI | Lazy request, station and train lookup pass | `national-index-ui.json` |
| Transit provenance | Reverse metro fields persisted | `transit-provenance.json` |

The production build is `assets/index-DoEdELHM.js`, 950,515 bytes raw and 279,164 bytes gzip. The national index is 3,977,860 bytes with SHA-256 `a4ce6356d5e9ddfce08f726d06924874bc6f4e9da64dddd420079132064e1556`.

## 3. Deployment

The Webdev project uses a container with `/api/*` and `/health` routed to the server, then `/*` to the server's static SPA handler. Auto-publish is enabled. Post-publish verification is recorded in `PlanShift_2.4_Deployment_Receipt.json` and includes the public URL, served revision, served bundle, health response, capabilities JSON, CSP, national-index headers, unknown-API 404, unconfigured-search 503 and security headers.

The existing public URL is `https://planshift-aswqea7c.manus.space`.

## 4. Defect status

The machine-readable register is `qa/artifacts/planshift-2.4/defect-register-2.4.csv`.

| Status | Count | Examples |
| --- | ---: | --- |
| Fixed | 15 | Search, reverse metro, multimodal buffers, natural-language wiring, provenance, benchmark, national identity, cross-browser |
| Partial | 3 | RailRadar key absent; bus feeds absent; background alarms best effort |
| Open | 1 | Loko live-status adapter has no production UI action |
| Unverified | 1 | Human screen-reader/participant/device testing |

## 5. External blockers

| Blocker | Owner action | Effect |
| --- | --- | --- |
| No `RAILRADAR_API_KEY` | Add a server-side secret and confirm plan/terms | RailRadar remains disabled |
| No current licensed KSRTC/private-bus feed | Obtain a feed with redistribution rights | Bus remains manual-only |
| No human accessibility capacity | Run the supplied protocol with screen-reader users | Human accessibility remains unverified |
| No physical Android/iPhone | Run installation and offline tests on devices | Physical install remains unverified |
| No guaranteed push scheduler | Configure a supported push service if required | Closed-app alarms remain unavailable |
| Loko live-status UI not exposed | Add an explicit action with fixture tests | Live-status feature is not claimed |

## 6. Reproduction

```bash
cd /home/ubuntu/planshift
npm ci --legacy-peer-deps
npm run typecheck
npm test
npm run build
npm run test:e2e
CROSS_BROWSER=1 npm run test:e2e
PORT=4176 npm run demo:serve
QA_BASE_URL=http://127.0.0.1:4176 npx playwright test -c playwright.qa.config.ts
npx vitest run tests/qa/benchmark-2.4.test.ts
```

Do not replace the fixture tests with bulk live Loko calls. The one bounded live check is documented in `qa/artifacts/planshift-2.4/loko-live-integration.json`.

## 7. Release verdicts

| Dimension | Verdict |
| --- | --- |
| Implementation | READY |
| Live railway transport | CONDITIONAL: Loko works; RailRadar unconfigured |
| Provider breadth | CONDITIONAL: no current bus feed |
| Accessibility | CONDITIONAL: automated checks pass; no human audit |
| National identity | READY WITH HISTORICAL LABEL |
| Benchmark integrity | READY |

The detailed rationale is in `docs/release-readiness-2.4.md`. The release is suitable for a public demonstration of the tested capabilities. It is not suitable for claims of guaranteed live monitoring, current nationwide operation or certified accessibility.
