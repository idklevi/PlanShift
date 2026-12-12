# PlanShift 2.5 — Final acceptance and QA report

**Release:** 2.5  
**Final audit date:** 13 December 2026  
**Deployed URL:** https://planshift-aswqea7c.manus.space  
**Runtime commit:** `ff5fc16de708e62b22d93721ec1977dbb0191b1e`  
**Served bundle:** `assets/index-DsJHB0_I.js`  
**Health:** HTTP 200

## 1. Executive summary

The earlier 2.5 QA package overstated coverage. Its 553-row register contained 27 duplicate occurrences (526 distinct IDs), counted seven legacy QA rows describing old defects as current passes, counted 42 Southern Railway 2.3 probe passes as fresh 2.5 results, and showed QA-022 as NOT TESTED while the PDF claimed a pass.

Those reporting defects are corrected. The new register has **622 rows and 622 distinct IDs**, with a complete legacy-to-canonical mapping. It separates **558 fresh 2.5 rows**, **42 historical 2.3 probe passes**, **15 blocked probes**, and **7 superseded legacy rows**. QA-022 is reconciled by current title and passes.

Two release-blocking product defects were found and fixed during this audit:

1. **Arrival deadlines:** a station arrival margin was treated as a final-destination margin. PlanShift now distinguishes station arrival, exit, walking, road transfer, accessibility buffer and user buffer; unknown transfer remains unknown.
2. **Provider route segments:** Loko returned some corridor segments that did not board at the requested station. The planner now shows only exact requested station pairs and discloses excluded mismatches.

The final deployed app passes all fresh automated suites. Two P3 first-time usability issues remain open: the journey action is hidden inside “View full day” after an activity exists, and Calm mode did not consistently expose “I missed it” after departure. Physical-device and human screen-reader validation was not available and is not claimed.

## 2. Corrected register

Source: `qa/artifacts/planshift-2.5/test-case-register-2.5.csv`  
Summary: `qa/artifacts/planshift-2.5/test-register-summary-2.5.json`  
Mapping: `qa/artifacts/planshift-2.5/test-id-map-2.5.csv`

| Measure | Corrected value |
|---|---:|
| Total rows | 622 |
| Distinct canonical IDs | 622 |
| Duplicate IDs | 0 |
| Fresh 2.5 rows | 558 |
| Historical 2.3 probe passes | 42 |
| Blocked historical probes | 15 |
| Superseded legacy rows | 7 |
| Not tested rows | 0 |
| PASS status rows (including historical) | 600 |

Layer totals:

| Layer | Rows | Current result |
|---|---:|---|
| Unit/integration/gateway | 201 | 200 Vitest cases + 1 benchmark wrapper |
| End-to-end implementation | 23 | Chromium pass |
| Independent QA audit | 30 | 23 current passes + 7 superseded legacy rows |
| Search benchmark | 267 | 237 benchmark + 30 holdout |
| Southern Railway probe | 57 | 42 historical passes + 15 blocked |
| UI silent selection | 13 | 13 pass |
| Railway acceptance matrix | 28 | 28 pass |
| Live Loko release gate | 3 | 3 pass |

### 2.1 Legacy QA reconciliation

The seven legacy rows whose titles describe old defects are marked **SUPERSEDED** and point to fresh replacements:

| Legacy row | Fresh replacement |
|---|---|
| QA-002 | NEW-QA-101 |
| QA-003 | NEW-QA-102 |
| QA-004 | NEW-QA-103 |
| QA-007 | NEW-QA-104 |
| QA-009 | NEW-QA-105 |
| QA-015 | NEW-QA-106 |
| QA-020 | NEW-QA-107 |

QA-022 is matched by its current title, not the legacy `NEW-QA-022` ID. It passes.

### 2.2 What the 42 historical passes mean

The 42 Southern Railway probe rows are **2.3 results**. They were not rerun in 2.5 because the RailRadar credential remains unavailable. They are preserved as historical evidence and are **not** counted in the 558 fresh rows. The 15 blocked probes remain blocked.

## 3. Broader railway validation

Evidence: `qa/artifacts/planshift-2.5/railway-matrix-2.5.json`, `live-route-acceptance-2.5.json`, `live-loko-identity-verification.json`.

- **11 live Loko identity queries** returned HTTP 200, including 12602 Chennai/Mangalore Mail, Malabar, Maveli, Parasuram, Ernad, Netravati, Kerala Express, Vande Bharat, Jan Shatabdi and MEMU.
- **5 live user-initiated route searches** returned HTTP 200: KGQ→CLT (22 exact), CAN→ERS (11 exact of 17 raw), CLT→KGQ (18), ERS→KTYM (7 of 27), SRR→PGT (13 of 26).
- **28/28 deterministic matrix cases** pass, covering identities, typos, ambiguity, direction, Kerala and outside-Kerala routes, missed/delayed departure, wrong direction, last train, overnight, previous-date origin, cancellation/no replacement and unknown transfer.
- Only RW-001 uses live identity evidence; the other 27 matrix cases are fixtures.
- The app now excludes provider segments that do not serve the requested pair instead of presenting them as direct options.

Detailed report: `docs/PLANSHIFT_2.5_RAILWAY_VALIDATION_REPORT.md`.

## 4. Arrival deadlines

Evidence: `docs/PLANSHIFT_2.5_ARRIVAL_DEADLINE_REPORT.md`, `tests/unit/railCandidates.test.ts`.

PlanShift now computes:

```
latest safe station arrival = final-destination deadline − known arrival-chain minutes
```

It distinguishes:

- station arrival vs final-destination deadline;
- station exit, walking, road transfer and accessibility/mobility buffer;
- the person’s own buffer;
- unknown transfer (not zero);
- station-only deadlines (not silently converted to destination deadlines).

A seven-minute station margin no longer establishes that a seven-minutes-later appointment is reachable. Six focused unit tests and the 28-case matrix cover the behaviour. The journey form exposes the chain fields; blank means unknown.

## 5. First-time usability

Evidence: `qa/artifacts/planshift-2.5/first-time-ux-2.5.json`, `docs/PLANSHIFT_2.5_FIRST_TIME_UX_REPORT.md`.

Clean-profile Standard, Calm and One-Step flows all completed: create activity, add a real train from a partial name, miss it, review a replacement, approve, see the next action and Undo.

| Measure | Standard | Calm | One-Step |
|---|---:|---:|---:|
| Completed | Yes | Yes | Yes |
| Taps | 12 | 13 | 14 |
| Typed characters | 38 | 38 | 38 |
| Decisions | 3 | 3 | 3 |
| Repeated questions | 0 | 0 | 0 |
| Navigation steps | 3 | 3 | 4 |

Open P3 issues:

- **D-037:** “Plan a journey” is hidden in the collapsed “View full day” section after an activity exists.
- **D-038:** Calm mode did not consistently expose “I missed it” after departure.

The Loko route response is mocked for the recovery fixture; identity, app state, approval and Undo are real. This is not a moderated human study.

## 6. Accessibility and devices

Automated and emulated checks passed:

- axe scan on main screens in Chromium, Firefox and WebKit;
- 320 px reflow on the journey form;
- 200% text zoom without horizontal overflow;
- keyboard operation of the journey form;
- 390 × 844 viewport across all 23 E2E cases in all three browsers.

Not executed: physical Android Chrome, installed PWA, iPhone Safari, TalkBack, VoiceOver, system large text, slow physical network, background/resume and keyboard obstruction. No participant validation is claimed. The reproducible manual protocol is in `docs/PLANSHIFT_2.5_ACCESSIBILITY_DEVICE_CHECKLIST.md`.

## 7. Safeguards

- No mutation before approval.
- Atomic commit after approval.
- Safe cancellation and correct Undo.
- Protected/completed activities preserved.
- Freshness, service date and previous-date origin remain explicit.
- Unknown transfer stays unknown.
- Reservation/ticket status is never guaranteed.
- Manual entry and saved local plans remain usable offline.
- RailRadar is optional; Loko workflows are not blocked by its absence.
- No bus data is invented and no guaranteed background tracking is claimed.

## 8. Test execution

| Suite | Result |
|---|---|
| Vitest unit/integration/gateway | 200/200 |
| Chromium E2E | 23/23 |
| Firefox E2E | 23/23 |
| WebKit E2E | 23/23 |
| Deployed QA audit | 23/23 |
| Deployed live Loko gate | 3/3 |
| Live route searches | 5/5 HTTP 200 |
| Railway matrix | 28/28 |
| Benchmark | 237/237 |
| Holdout | 30/30 |
| UI silent selection | 13/13 |

## 9. Defects

The defect register has 38 entries. New entries:

- **D-034 (P1, fixed):** station margin vs final-destination deadline.
- **D-035 (P1, fixed):** provider segments shown for the wrong station pair.
- **D-036 (P1, fixed):** duplicate IDs and historical/legacy rows counted as fresh.
- **D-037 (P3, open):** hidden journey action.
- **D-038 (P3, open):** Calm-mode missed action visibility.

Evidence: `qa/artifacts/planshift-2.5/defect-register-2.5.csv`.

## 10. Verdicts

### Hackathon

**PASS.** The deployed app demonstrates the core promise with real Loko-backed railway recovery, explicit uncertainty, approval-before-change, Undo and a clear next step. The remaining P3 discoverability issues do not block a demo.

### Controlled beta

**PASS with documented limitations.** Fresh automated coverage is green across three browsers, the deployed QA audit and the live gate. Safeguards hold. Beta users should be told that physical-device accessibility validation is pending and that the journey action may require opening “View full day”.

### Public release

**NOT YET APPROVED.** The product logic and safeguards are ready, but public release should wait for:

1. physical Android/iPhone and TalkBack/VoiceOver validation using the supplied checklist;
2. a fix for D-037 (visible journey action);
3. a fix or explicit design decision for D-038 (Calm-mode missed action);
4. confirmation that the provider route segment filtering is acceptable for the target audience;
5. a decision on RailRadar coverage, which remains unconfigured.

This is a conditional verdict, not a claim of failure in the tested paths.

## 11. Evidence

- `qa/artifacts/planshift-2.5/test-case-register-2.5.csv`
- `qa/artifacts/planshift-2.5/test-id-map-2.5.csv`
- `qa/artifacts/planshift-2.5/test-register-summary-2.5.json`
- `qa/artifacts/planshift-2.5/defect-register-2.5.csv`
- `qa/artifacts/planshift-2.5/railway-matrix-2.5.json`
- `qa/artifacts/planshift-2.5/live-route-acceptance-2.5.json`
- `qa/artifacts/planshift-2.5/live-loko-identity-verification.json`
- `qa/artifacts/planshift-2.5/first-time-ux-2.5.json`
- `qa/artifacts/planshift-2.5/vitest-junit-2.5.xml`
- `qa/artifacts/planshift-2.5/e2e-results-2.5.json`
- `qa/artifacts/planshift-2.5/qa-results-deployed-2.5.json`
- `qa/artifacts/planshift-2.5/deployment-2.5.json`

## 12. Limitations

- The live route sample is five pairs on one date, not a national audit.
- Loko is a dated timetable, not live tracking; it can be incomplete or stale.
- The 42 Southern Railway probe passes are historical 2.3 results.
- Physical-device and human screen-reader testing was not executed.
- The first-time flows are scripted clean-profile flows, not moderated usability sessions.
- No seat, ticket, platform, lift or guaranteed connection is promised.
