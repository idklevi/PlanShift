# PlanShift 2.5.1 — Targeted patch acceptance and QA report

**Release:** 2.5.1 (targeted patch on the accepted 2.5 runtime)  
**Final audit date:** 13 December 2026  
**Deployed URL:** https://planshift-aswqea7c.manus.space  
**Runtime commit:** `32900d429195e58199e15744498abd4e8b04061b` (`32900d4`)  
**Served bundle:** `assets/index-sir1Eun6.js`  
**Health:** HTTP 200

## 1. Executive summary

The earlier 2.5 QA package overstated coverage. Its 553-row register contained 27 duplicate occurrences (526 distinct IDs), counted seven legacy QA rows describing old defects as current passes, counted 42 Southern Railway 2.3 probe passes as fresh 2.5 results, and showed QA-022 as NOT TESTED while the PDF claimed a pass.

Those reporting defects are corrected. The new register has **622 rows and 622 distinct IDs**, with a complete legacy-to-canonical mapping. It separates **558 fresh 2.5 rows**, **42 historical 2.3 probe passes**, **15 blocked probes**, and **7 superseded legacy rows**. QA-022 is reconciled by current title and passes.

Two release-blocking product defects were found and fixed during this audit:

1. **Arrival deadlines:** a station arrival margin was treated as a final-destination margin. PlanShift now distinguishes station arrival, exit, walking, road transfer, accessibility buffer and user buffer; unknown transfer remains unknown.
2. **Provider route segments:** Loko returned some corridor segments that did not board at the requested station. The planner now shows only exact requested station pairs and discloses excluded mismatches.

The 2.5.1 targeted patch fixes both first-time usability defects. **D-037 (P2, fixed)** promotes journey creation to the primary Today surface in every mode; **D-038 (P1, fixed)** adds a deterministic passed-departure journey question with boarding, missed, waiting, delay and later actions; **D-039 (P2, fixed)** reduces arrival-chain entry to one total in Standard and keeps details in Advanced; **D-040 (P3, fixed)** corrects the arrival-deadline report to 3 minutes late.

A final information-hierarchy refinement now places an active contextual check-in immediately below a compact date header, before banners, Undo and creation controls. Date selection is consolidated into the date strip; Undo is a 56px action row with a disclosure for safety details; notifications occupy their own row in document flow; factual boarding responses share the same visual weight; verified service names appear beside train numbers; and Calm explanations are shortened with full detail available on demand. **D-041 (P1, fixed)** corrects a railway identity-integrity defect found during final review. The hierarchy fixture had manually paired train 12602 with “Malabar Express”; 12602 is Chennai Mail (the Mangaluru Central–MGR Chennai Central Mail), while 16629/16630 are Malabar Express. The fixture exposed a real persistence gap: a saved manual name was trusted for a known exact number. PlanShift now resolves exact numbers to the catalog identity before persistence and on every display surface, preserves the corrected name after reload, and discloses any rejected recorded name. Malabar remains bound to 16629/16630.

The final deployed app passes all fresh automated suites. Physical-device and human screen-reader validation was not available and is not claimed.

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

- **11 live Loko identity queries** returned HTTP 200, including 12602 Chennai Mail (Mangaluru Central–MGR Chennai Central Mail), 16629/16630 Malabar Express, Maveli, Parasuram, Ernad, Netravati, Kerala Express, Vande Bharat, Jan Shatabdi and MEMU.
- **5 live user-initiated route searches** returned HTTP 200: KGQ→CLT (22 exact), CAN→ERS (11 exact of 17 raw), CLT→KGQ (18), ERS→KTYM (7 of 27), SRR→PGT (13 of 26).
- **28/28 deterministic matrix cases** pass, covering identities, typos, ambiguity, direction, Kerala and outside-Kerala routes, missed/delayed departure, wrong direction, last train, overnight, previous-date origin, cancellation/no replacement and unknown transfer.
- Only RW-001 uses live identity evidence; the other 27 matrix cases are fixtures.
- The app now excludes provider segments that do not serve the requested pair instead of presenting them as direct options.

Detailed report: `docs/PLANSHIFT_2.5_RAILWAY_VALIDATION_REPORT.md`.

### 3.1 Railway identity integrity

Evidence: `qa/artifacts/planshift-2.5.1/railway-identity-integrity-2.5.1.json`, `tests/unit/trainIdentity.test.ts`, `tests/acceptance/railway-identity-integrity.spec.ts`.

The incorrect “12602 · Malabar Express” pairing originated in the test fixture, not in a Loko response. The manual journey helper filled number 12602 and name “Malabar Express”. The UI rendered the saved text faithfully, but the persistence boundary did not validate a recorded name against an exact catalog number. The report therefore repeated the fixture error.

The correction adds one exact-number identity resolver and uses it for persistence and every identity label. For a known number, the current catalog name wins over a manual, saved or provider-supplied name; aliases are accepted as input but never displayed as current names. A conflicting recorded name is disclosed on the check-in card instead of being silently discarded. Unknown numbers retain the user’s custom name and are not claimed as verified.

| Check | Result |
|---|---|
| 12602 canonical identity | Chennai Mail, MAQ → MAS |
| 16629 / 16630 canonical identity | Malabar Express |
| Manual 12602 + Malabar | Stored and displayed as Chennai Mail; conflict disclosed |
| Historical “Mangalore Mail” input | Accepted as an alias; stored and displayed as Chennai Mail |
| Fuzzy query “malbar” | Selects 16629 Malabar Express, not 12602 |
| Query “12602 Malabar Express” | Still resolves exact number 12602 as Chennai Mail |
| Unknown 99999 + custom name | Custom name preserved, explicitly unverified |
| Reload, check-in card and Focus | Same Chennai Mail identity; no Malabar text |
| Conflict note | Persists after canonicalization and reload |

The tests assert the number–name relationship, not merely that a name is present. The hierarchy fixture now uses Chennai Mail. Three browser regressions deliberately enter the conflicting name and prove the saved, reloaded and derived views cannot retain it.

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

A seven-minute station margin no longer establishes that a seven-minutes-later appointment is reachable. The worked example is now explicit: 20:00 arrival, 20:07 appointment and a 10-minute chain give a latest safe station arrival of 19:57, so the arrival is **3 minutes too late**, not 10. Six focused unit tests and the 28-case matrix cover the behaviour. Standard asks for one plain-language total and an explicit no-transfer option; Advanced retains the detailed fields; blank means unknown and zero is explicit.

## 5. First-time usability

Evidence: `qa/artifacts/planshift-2.5.1/first-time-ux-2.5.1.json`, `docs/PLANSHIFT_2.5_FIRST_TIME_UX_REPORT.md`.

Clean-profile Standard, Calm and One-Step flows all completed: create activity, add a real train from a partial name, miss it, review a replacement, approve, see the next action and Undo.

| Measure | Standard | Calm | One-Step |
|---|---:|---:|---:|
| Completed | Yes | Yes | Yes |
| Taps | 11 | 12 | 13 |
| Typed characters | 36 | 36 | 36 |
| Decisions | 3 | 3 | 3 |
| Repeated questions | 0 | 0 | 0 |
| Navigation steps | 2 | 2 | 3 |

Resolved in 2.5.1:

- **D-037 (P2):** one primary **Add activity / Plan a journey** row is visible outside “View full day” in Standard, Calm, One-Step and Advanced.
- **D-038 (P1):** an unanswered journey keeps a direct question with **I boarded**, **I missed it**, **I’m still waiting**, **It is delayed** and **Answer later** after departure, without treating elapsed time as a miss.
- **D-039 (P2):** arrival-chain entry uses one total in Standard and a detailed breakdown in Advanced.

The Loko route response is mocked for the recovery fixture; identity, app state, approval and Undo are real. This is not a moderated human study.

### 5.1 Final information hierarchy

Evidence: `qa/artifacts/planshift-2.5.1/hierarchy-results-2.5.1.json`, `tests/acceptance/information-hierarchy-2.5.1.spec.ts`.

On a populated Calm day at 10:35 with a passed 10:00 train, the old Today order placed creation at y=528px and the recovery question at y=653px on a 390px viewport. The refined order places the recovery question at y=234px, immediately below the 80px date header; creation begins at y=887px. At 320px the check-in also begins at y=234px. The recovery question is therefore visible before any unrelated card and requires no scroll.

| Refinement | Verified result |
|---|---|
| Check-in first | `.checkin-card` begins directly below `.screen-header`; creation and current-day cards follow it |
| Date controls | One date input, inside `.date-strip`; previous/next remain; Back to today remains conditional |
| Undo | 56px row with direct Undo button and a 44px “What undo does” disclosure |
| Notifications | Static row inside `main`, y=76–131; bottom navigation begins at y=764, so there is no overlap |
| Calm wording | Short uncertainty message visible; full explanation collapsed under Full detail |
| Factual responses | All five buttons use `btn-secondary`; none is visually promoted as the expected answer |
| Train identity | “12602 · Chennai Mail” appears in the heading and transport summary; Malabar Express remains bound to 16629/16630 |
| Narrow screens | No horizontal overflow at 320px or 390px; all buttons clear 44px touch targets |

Four focused tests pass locally and on the deployment: hierarchy at 390px, hierarchy at 320px, in-flow notifications, and compact Undo with its safety disclosure.

## 6. Accessibility and devices

Automated and emulated checks passed:

- axe scan on main screens in Chromium, Firefox and WebKit;
- 320 px reflow on the journey form;
- 320 px and 390 px Today hierarchy with the check-in first and no horizontal overflow;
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

### 7.1 Essential-action parity audit

Presentation differs by mode; availability and correctness do not. The primary Today surface now exposes creation directly, and the journey card exposes recovery directly. Advanced tools remain behind disclosure.

| Essential action | Standard | Calm | One-Step | Advanced | Evidence |
|---|---|---|---|---|---|
| Create activity | Yes | Yes | Yes | Yes | Primary Create row / empty state |
| Create journey | Yes | Yes | Yes | Yes | D-037 parity test |
| Confirm boarding | Yes | Yes | Yes | Yes | Journey question and actions |
| Report missed transport | Yes | Yes | Yes | Yes | D-038 parity test |
| Report delay | Yes | Yes | Yes | Yes | Journey question includes It is delayed |
| Check live status | Yes | Yes | Yes | Yes | CheckinCard user-initiated lookup |
| Confirm arrival | Yes | Yes | Yes | Yes | Arrival follow-up after boarding |
| Find another journey | Yes | Yes | Yes | Yes | Recovery panel |
| Review recovery | Yes | Yes | Yes | Yes | Review screen |
| Approve | Yes | Yes | Yes | Yes | Explicit Use this plan |
| Cancel | Yes | Yes | Yes | Yes | Keep original plan |
| Undo | Yes | Yes | Yes | Yes | Today and completion card |
| Return to day | Yes | Yes | Yes | Yes | One-Step Back to the day |

Calm does not display every advanced control. It uses contextual prioritisation: one journey question, five direct actions and a link to deeper recovery only after an explicit report.

## 8. Test execution

| Suite | Result |
|---|---|
| Vitest unit/integration/gateway | 213/213 |
| Chromium E2E | 23/23 |
| Firefox E2E | 23/23 |
| WebKit E2E | 23/23 |
| Deployed QA audit | 23/23 |
| Deployed acceptance suite (18 targeted + 1 live-routes test) | 19/19 |
| Deployed 2.5.1 parity suite | 8/8 |
| Deployed information hierarchy | 4/4 |
| Deployed railway identity integrity | 3/3 |
| Deployed live Loko gate | 3/3 |
| Live route searches | 5/5 HTTP 200 |
| Railway matrix | 28/28 |
| Benchmark | 237/237 |
| Holdout | 30/30 |
| UI silent selection | 13/13 |

Final deployed rerun after the railway identity correction (13 December 2026): QA audit 23/23; identity 3/3; hierarchy 4/4; parity 8/8; first-time UX 3/3; live-routes 1/1 covering five HTTP searches; live Loko gate 3/3. The two replacement-approval QA fixtures were also corrected to use an unknown number (`99991`) and the example day’s actual UTC departure window, so they test approval atomicity without colliding with a real catalog identity. Local typecheck, Vitest 213/213 and Chromium/Firefox/WebKit 23/23 each also passed.

## 9. Defects

The defect register has 41 entries. 2.5.1 entries:

- **D-037 (P2, fixed):** hidden journey action.
- **D-038 (P1, fixed):** non-deterministic Calm missed-train recovery.
- **D-039 (P2, fixed):** expert-only arrival-chain entry.
- **D-040 (P3, fixed):** arrival report said 10 minutes instead of 3.

Evidence: `qa/artifacts/planshift-2.5/defect-register-2.5.csv`.

## 10. Verdicts

### Hackathon

**PASS.** The deployed app demonstrates the core promise with real Loko-backed railway recovery, explicit uncertainty, approval-before-change, Undo and a clear next step. Journey creation and missed-train recovery are now directly discoverable.

### Controlled beta

**PASS with documented limitations.** Fresh automated coverage is green across three browsers, the deployed QA audit, the deployed 2.5.1 parity suite and the live gate. Safeguards hold. Beta users should be told that physical-device accessibility validation is pending.

### Public release

**CONDITIONALLY APPROVED for public release after human accessibility validation.** The product logic, safeguards and targeted 2.5.1 fixes are ready. Public release should still wait for:

1. physical Android/iPhone and TalkBack/VoiceOver validation using the supplied checklist;
2. confirmation that the provider route segment filtering is acceptable for the target audience;
3. a decision on RailRadar coverage, which remains unconfigured.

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
- `qa/artifacts/planshift-2.5.1/deployment-2.5.1.json`
- `qa/artifacts/planshift-2.5.1/deployment-2.5.1-final.json`
- `qa/artifacts/planshift-2.5.1/deployment-2.5.1-identity-final.json`
- `qa/artifacts/planshift-2.5.1/railway-identity-integrity-2.5.1.json`
- `qa/artifacts/planshift-2.5.1/identity-conflict-planner-2.5.1.png`
- `qa/artifacts/planshift-2.5.1/identity-corrected-checkin-2.5.1.png`
- `qa/artifacts/planshift-2.5.1/hierarchy-results-2.5.1.json`
- `qa/artifacts/planshift-2.5.1/first-time-ux-2.5.1.json`
- `qa/artifacts/planshift-2.5.1/before-2.5-d037-populated.png`
- `qa/artifacts/planshift-2.5.1/after-2.5.1-d037-populated.png`
- `qa/artifacts/planshift-2.5.1/before-2.5-d038-calm-recovery.png`
- `qa/artifacts/planshift-2.5.1/after-2.5.1-d038-calm-recovery.png`
- `qa/artifacts/planshift-2.5.1/before-2.5.1-hierarchy-390.png`
- `qa/artifacts/planshift-2.5.1/final-2.5.1-hierarchy-390.png`
- `qa/artifacts/planshift-2.5.1/before-2.5.1-hierarchy-320.png`
- `qa/artifacts/planshift-2.5.1/final-2.5.1-hierarchy-320.png`
- `qa/artifacts/planshift-2.5.1/before-2.5.1-notification-390.png`
- `qa/artifacts/planshift-2.5.1/final-2.5.1-notification-390.png`
- `qa/artifacts/planshift-2.5.1/final-2.5.1-compact-undo-390.png`
- `tests/acceptance/experience-parity-2.5.1.spec.ts`
- `tests/acceptance/information-hierarchy-2.5.1.spec.ts`

## 12. Limitations

- The live route sample is five pairs on one date, not a national audit.
- Loko supplies dated route/timetable data for the workflows described here. Separately, PlanShift offers an optional user-initiated running-status refresh, tested in the live gate and E2E suite. Neither capability is continuous background tracking, and both can be incomplete or stale.
- The 42 Southern Railway probe passes are historical 2.3 results.
- Physical-device and human screen-reader testing was not executed.
- The first-time flows are scripted clean-profile flows, not moderated usability sessions.
- No seat, ticket, platform, lift or guaranteed connection is promised.
