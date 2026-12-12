# Validation report

Environment: Ubuntu sandbox, Node 22.23.4, npm 10.9.9, Vitest 4.1.12, Playwright 1.66.0 with Chromium Headless Shell 160, fake-indexeddb 6.2.9, `TZ` fixed per test (`Asia/Kolkata`), fixed clock `2026-12-12T10:30+05:30`.

Commands:

```bash
npm run typecheck     # tsc -b, strict: pass
npm test              # Vitest: 8 files, 143 tests: pass
npm run test:e2e      # Playwright production build + preview, 18 tests: pass
```

Latest run: 2026-12-12 (PlanShift 2.1), 143/143 unit+integration+gateway tests and 18/18 E2E tests passed. E2E coverage includes onboarding, guided recovery, unknown-duration guidance, One-Step, calm mode, persistence, offline reload, history, axe scans of five screens (including the Journey Planner), manual and offline journeys, the train-delay demo, and layouts at 320/390/430/768/1280 px.

The 2.0 additions are covered by `tests/unit/features.test.ts` (offline phrase checker, extension classification, planner stability, unknown duration/resource, conditional guidance, sample clocks and the water example), the settings migration test in `tests/integration/repository.test.ts`, and `tests/e2e/app.spec.ts`.

## Mandatory domain cases (section 12.1)

| ID | Scenario | Status | Where |
| --- | --- | --- | --- |
| D01 | Empty day; first task persists and has a next action | Pass (persistence + reload) | `tests/integration/repository.test.ts` "D01 persists a plan across database re-open"; `tests/unit/planner.test.ts` D09/D25 |
| D02 | Touching flexible intervals | Pass | planner "D02 allows two flexible activities that touch at a boundary" |
| D03 | Fixed–fixed overlap | Pass (explicit conflict, nothing moved) | planner "D03 reports fixed-fixed overlap instead of moving anything" |
| D04 | Delayed flexible task crosses fixed class | Pass | planner "D04 moves a delayed flexible task around a fixed class…" |
| D05 | Overrun hits protected appointment | Pass (infeasible, hard violations) | planner "D05 refuses to pretend…" |
| D06 | Cancel fixed target | Pass | planner "D06 cancels only the reported fixed target" |
| D07 | Missed departure | Pass (status `skipped`, never completed) | planner "D07 marks a missed departure as missed…" |
| D08 | Completed task before disruption | Pass (same ID/actual times, commit preserves it) | planner D08; repository "D08 commit keeps completed work…" |
| D09 | Unmet prerequisite | Pass | planner "D09/D25 only recommends a task whose prerequisite is completed" |
| D10 | Dependency chain A→B→C delay | Pass | planner "D10 propagates a delay through a dependency chain" |
| D11 | Cycle / self-loop | Pass (rejected by schema and structure check) | planner "D11 rejects dependency cycles and self-loops" |
| D12 | Resource unavailable | Pass (blocked chain, others unchanged) | planner "D12 blocks resource consumers…" |
| D13 | Resource returns at 17:00 | Pass (no start before return) | planner "D13 schedules no earlier than a resource returns" |
| D14 | Impossible deadline | Pass (unresolved, no accepted violation) | planner "D14 reports an impossible deadline…" |
| D15 | Minimum duration > gap | Pass (never shortened below minimum) | planner "D15 never shortens below the minimum duration" |
| D16 | Shortening permitted | Pass (remaining minutes accounting, shorten/move change row) | planner "D16 shortens only when allowed…" |
| D17 | Split not allowed | Pass (no multi-block assignment) | planner "D17 never splits an activity into multiple blocks" |
| D18 | Split allowed (P1) | **Not implemented** | Splitting is out of scope; `canSplit` is stored but never used. See limitations. |
| D19 | New fixed event conflicts | Pass (infeasible, existing fixed unchanged) | planner "D19 shows a new fixed commitment as a conflict…" |
| D20 | Reduced capacity | Pass (protected lunch kept, optional walk deferred, no crash) | planner "D20 leaves optional work off for a lighter day…" |
| D21 | Cancel optional event opens free time | Pass (gap stays empty) | planner "D21 allows free time to stay free…" |
| D22 | Unaffected task stays put in familiar option | Pass | planner "D22 keeps unaffected flexible work…" |
| D23 | Unknown travel transition | **Not implemented** | No travel-time model; transitions are not represented as confirmed feasible because the app does not estimate travel at all. Buffers are user-entered. |
| D24 | Time passes without completion | Pass (no automatic completion) | planner "D24 does not mark anything complete…" |
| D25 | Next actionable vs scheduled but blocked | Pass | planner D09/D25 |
| D26 | Plan all complete | Pass (`nextActionFor` → done) | planner "D26 reports the day complete…" |
| D27 | All remaining tasks blocked | Pass (unresolved state, no crash) | planner "D27 handles a day where everything is blocked…" |
| D28 | DST nonexistent/ambiguous local time | Pass (explicit problems, both instants exposed) | `tests/unit/time.test.ts`; planner D28 |
| D29 | Day crosses midnight | Pass (rejected as outside horizon) | planner D29; time tests horizon |
| D30 | Same title on multiple activities | Pass (distinct IDs, only target changes) | planner "D30 keeps same-titled activities distinct…" |
| D31 | Duplicate proposal signature | Pass (deduplicated to one option) | planner "D31 deduplicates identical strategies…" |
| D32 | Deterministic repeated recovery | Pass (same signatures, scores, order with injected clock/IDs) | planner "D32 is deterministic for the same inputs" |
| D33 | Candidate changes completed/locked item | Pass (independent validator rejects; repository refuses tampered proposal) | planner D33; repository D38 |
| D34 | Missing ID / invalid duration | Pass | planner D34 |
| D35 | 100 activities, bounded runtime | Pass (under the 1.5 s assertion; 1,000-check/1.5 s budgets) | planner D35 |
| D36 | Random plans and disruptions | Pass (all feasible candidates pass `validateCandidate`, no overlaps) | planner D36 |
| D37 | Revision changes before acceptance | Pass (stale error, plan unchanged) | repository "D37 rejects a second acceptance…" |
| D38 | Double acceptance | Pass (one commit only) | repository D37/D38 tests |
| D39 | Undo latest revision | Pass (new revision, history preserved, second undo blocked) | repository "D39 undo restores…" |
| D40 | Undo after later completion | Pass (blocked with reason) | repository "blocks undo after new completions" |
| D41 | Resource alternative | Pass (only `source: 'user'`, known resources; change row `replace`) | planner "D41 applies only a user-approved resource alternative" |
| D42 | Fixed appointment cannot fit today | Pass (infeasible; end beyond horizon; never moved to another day) | planner "D42 never moves an impossible fixed appointment…" |
| D43 | Malicious HTML title | Pass (stored/displayed as text; source scan finds no `dangerouslySetInnerHTML`, `eval` or `new Function`) | planner D43 |
| D44 | Empty/negative/NaN/oversized input | Pass (Zod rejects; repository refuses invalid edits) | planner D44; repository "rejects invalid edits" |
| D45 | Disruption targets missing/closed activity | Pass (validation error; old plan preserved) | planner D45 |

## Database and import tests (section 12.2)

| Area | Status | Evidence |
| --- | --- | --- |
| Create/edit/start/complete/persist; reload reads same values | Pass | repository D01, D08; E2E persistence |
| Transaction failure leaves the original intact | Pass | "rolls back a failed transaction" (Dexie and memory) |
| Migrate older schema | **Not applicable yet** — only schema v1 exists; no migrations written |
| Corrupt record does not trigger a wipe | Pass (record untouched, `corrupt:plan:<id>` marker stored in its own transaction) | repository D40 |
| Simultaneous tabs conflict via revision check | Partial — optimistic revision check tested at repository level; no two-tab browser test |
| Backup round trip (IDs, relationships, time zones) | Pass (plans, routines, revisions, disruptions; replace and merge) | repository backup tests |
| Malformed JSON / duplicate ID / wrong shape rejected before mutation | Pass | repository "rejects malformed and duplicate imports" |
| Oversized import (> 5 MB) | Code path exists (`LIMITS.backupBytes`); not separately tested |
| Replace requires confirmation | UI dialog exists; E2E not written |
| Clear removes user records, app usable | Pass (repository `clearAll`, memory replace) |
| ICS: parser round trip, escaping, Unicode folding, stable UID, all-day, sequence | Pass | `tests/unit/calendar.test.ts` (12 tests) |
| ICS import: malformed, recurrence bound, TZID, unsupported frequency | Pass; EXDATE limitation warns and imports first occurrence only |
| Template instantiate: fresh IDs, remapped dependencies, repeat apply conflicts | Pass (routine apply on a fresh day; conflicts reported as issues) |

## AI and abuse tests (section 12.3)

The provider is mocked at the gateway boundary (`tests/gateway/gateway.test.mjs`, 11 tests):

| Case | Status |
| --- | --- |
| AI off / missing key → no provider call | Pass (503, zero calls) |
| Missing or wrong demo code → 401, no provider call | Pass |
| 429 from provider → 429, single attempt (no retry) | Pass |
| 5xx, network error → 502; timeout → 504 | Pass |
| Invalid JSON, schema mismatch, unknown activity/resource IDs, `requiresConfirmation: false` | Pass (502) |
| Injection text in the report | Pass (sent as user data, gateway still validates; IDs cannot be invented) |
| Oversized body / invalid request | Pass (413 / 400) |
| Limiter blocks before provider call; per-IP and daily caps | Pass |
| No provider key in responses or headers | Pass |
| Consent denial → zero upstream requests | Not automated (UI consent gate exists; no browser test of the denial path) |
| Two concurrent tabs / stale proposal in UI | Not automated (repository-level stale test passes) |
| Legitimate real call | Pass, recorded in `docs/evidence.md` (provider proxy, `gemini-3.8-flash`, 200, sanitized result) |

## End-to-end and PWA tests (section 12.4)

| ID | Status | Notes |
| --- | --- | --- |
| E01 fresh install path | Partial | E2E adds a sample day and persists it; custom activity creation is covered by repository tests, not E2E |
| E02 delay → review → approve → history → undo | Pass | `tests/e2e/app.spec.ts` "creates a day from a sample…" |
| E03 cancelled activity + dependent block | Not automated (domain tests cover cancellation/dependents) |
| E04 invalid fixed conflict and correction | Not automated (domain D03/D19) |
| E05 offline reload after readiness | Pass (offline reload shows the saved day; offline editing not automated) |
| E06 no service worker | Not tested |
| E07 no AI key / 429 / slow provider | Gateway tests cover AI off and 429; UI fallback not browser-tested |
| E08 two tabs stale proposal | Not automated |
| E09 app update | Not automated (prompt-mode update banner exists) |
| E10 | 320 px | Pass (no horizontal overflow); E2E also checks 390/430/768/1280 px; 200% zoom and a full keyboard-only journey are not automated |
| E11 backup import/export, ICS export | Repository + ICS tests pass; browser download/upload not automated |
| E12 no external requests in offline core | Not verified with a network log; the app has no runtime API calls except optional AI |
| E13 real mobile install/airplane mode | **Not run** — no physical device |
| E14 error boundary | Not automated |
| E15 deep link offline | Not automated (navigation fallback is precached and configured) |
| E16 `/api/unknown` JSON 404, offline API not HTML | Pass via curl (`404` JSON); offline API fallback denylisted in Workbox config |
| E17 arbitrary fresh inputs | Domain random-plan test (D36); no separate judge-input session |

## Known gaps that are release-relevant

- No physical-device install test; no iOS Safari test. Installability is verified through the manifest, icons, service worker and Chromium only.
- The Cloudflare Worker was bundle-checked with esbuild but never deployed or run under `wrangler dev` here.
- Automated axe scans report no serious or critical violations on Today, Recovery, Review, Settings and the manual Journey Planner. This is not a full manual WCAG audit, and no screen-reader session has been recorded.
- Splitting (D18) and travel-time inference (D23) are not implemented and are documented as such.

## PlanShift 2.1 verification

Measured on 2026-12-12 in the Manus sandbox with Node 22.23.4:

| Command | Result |
| --- | --- |
| `npm run typecheck` | Pass, strict TypeScript |
| `npm test` | **143/143 pass**, 8 files |
| `npm run build` | Pass; production bundle `dist/assets/index-DPMqeU4T.js` |
| `E2E_BASE_URL=http://127.0.0.1:4176 npx playwright test` | **18/18 pass**, Chromium |

### 2.1 test coverage

| Area | Evidence |
| --- | --- |
| Time-aware attention, priority, dedup, snooze/dismiss, reduced check-ins | `tests/unit/transport.test.ts` (19 tests) |
| Service-origin date, overnight/multi-day, segment order, catchability | `tests/unit/transport.test.ts` |
| Downstream fixed/protected commitment warnings | `tests/unit/transport.test.ts`; train-delay E2E |
| Alternative ranking and “no fabricated service” behaviour | `tests/unit/transport.test.ts`; gateway fixtures |
| RailRadar field normalization, IST/date math, safe failures | `tests/gateway/transport-gateway.test.mjs` (17 tests) |
| Gateway methods, validation, origins, limits, cache/dedup, no key leakage | `tests/gateway/transport-gateway.test.mjs` |
| Manual metro creation without a provider key | E2E “creates a manual metro journey…” |
| Manual journey entry offline | E2E “manual journey entry still works offline” |
| Train-delay demo and protected connection | E2E “train-delay demo shows a reported delay…” |
| One visible check-in for an activity starting now | E2E “shows one proactive check-in…” |
| Accessibility: Today, Recovery, Review, Settings | E2E axe scan, zero serious/critical |
| Accessibility: manual Journey Planner | E2E axe scan inside manual metro test, zero serious/critical |
| 320/390/430/768/1280 px overflow | Five E2E viewport checks |
| Offline app shell and saved day | E2E offline reload |

### Explicitly not proven

- No live RailRadar request was made: no provider key was provided.
- The transport gateway is not running on the owner-only static deployment.
- Kochi Metro GTFS, Water Metro and bus feeds were not retrieved or parsed; those modes are manual only.
- No physical-device, Safari/Firefox or screen-reader audit was performed.
- No push/background tracking was implemented or tested.
