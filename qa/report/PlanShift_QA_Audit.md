# PlanShift 2.1 — Independent QA Audit

**Audit window:** 12 December 2026, 20:12–20:24 IST (Asia/Kolkata)  
**Live target:** <https://planshift-aswqea7c.manus.space>  
**Repository:** `/home/ubuntu/planshift`, branch `main`, commit `ebd147f`  
**Bundle:** `/assets/index-DPMqeU4T.js`  
**Auditor stance:** independent senior QA, reliability, Indian transport, accessibility, security and usability review. Production code was not changed.

## 1. What was actually tested

The audit exercised the live site and the local production preview in headless Chromium, inspected the source, ran the existing 143 unit/integration/gateway tests and 18 implementation E2E tests, added 21 independent QA cases, generated a 237-case search benchmark and a 55-case Southern Railway probe matrix. The same 21 QA cases were run locally and against the live deployment.

| Measure | Actual result |
|---|---:|
| Registered cases | **474** |
| PASS | **181** |
| FAIL | **1** |
| NOT IMPLEMENTED | **267** |
| BLOCKED | **25** |
| Unique automated cases | **182** (143 Vitest + 18 E2E + 21 QA) |
| Automated executions | **203** (21 QA cases run twice) |
| Defects logged | **11** (3 P1, 7 P2, 1 P3) |
| Search benchmark cases | **237**, all non-executable |
| Southern Railway probes | **55** (30 identities NOT IMPLEMENTED; 25 routes BLOCKED) |
| Live provider calls | **0** |

The local QA run passed 21/21. The live run passed 20/21; QA-018 failed because the journey form overflows horizontally at 200% text zoom.

## 2. Quality score

**52 / 100 (Grade D).** This is a deliberately strict score for a transport assistant, not a code-quality score.

| Dimension | Weight | Score | Why |
|---|---:|---:|---|
| Core journey and rail functionality | 25 | 10 | Manual entry, provenance and deterministic recovery work; no live train data, no booking, no PNR lookup. |
| Search and discovery | 15 | 0 | No train-name, train-number, fuzzy, alias, Malayalam, Manglish or station autocomplete search. |
| Scheduling and recovery | 15 | 11 | Deterministic planning, delay protection and snooze work; alternative selection mutates before approval. |
| Reliability and offline | 15 | 11 | PWA/offline shell and manual offline entry work; no background tracking or push. |
| Accessibility | 15 | 10 | Axe reports no serious/critical issues; keyboard and normal 320 px reflow pass; 200% zoom overflows. |
| Security and privacy | 10 | 7 | HSTS and nosniff present; CSP, frame, referrer and permissions headers absent; local-only storage is clear. |
| Performance | 5 | 3 | 253 KB gzip JS, ~833 ms load in this environment; one large chunk and no route splitting. |
| **Total** | **100** | **52** | |

## 3. Highest-impact findings

**P1 — Train search is absent.** The Journey Planner has only “From station code” and “To station code”. There is no train name/number field, no station autocomplete, no alias or transliteration support, no fuzzy ranking and no empty/ambiguous-result state. All 237 benchmark cases are `NOT IMPLEMENTED`, so exact-match, partial-match, typo, alias, Malayalam, Manglish, wrong-direction and empty-result rates are **not measurable**, not “0%”.

**P1 — A replacement train is committed before recovery approval.** In the mocked alternative test, selecting “Use this” immediately creates 12627, marks 12625 `skipped`, and rewrites downstream dependencies before the user completes the “What happened?” review. Abandoning the review leaves the mutation in place. Root cause: `TransportRecoveryPanel.useAlternative()` calls `addActivity`, `recordCheckin`, and `updateActivity` before `beginRecovery` (`src/components/TransportRecoveryPanel.tsx:62–123`).

**P1 — Live rail integration is not deployed.** The live `/api/transport/capabilities` returns `200 text/html` SPA fallback rather than JSON; the local preview returns 500. No `RAILRADAR_API_KEY` exists, no live RailRadar response was exercised, and the 17 gateway tests are fixture-only. Live provider verification is `BLOCKED`.

**P2 — 200% text zoom breaks the journey form.** At a 390 px viewport the page is 14 px wider than the viewport; at 320 px and 768 px it is 76 px wider. Fields measure 372 px wide starting at x=32. This is a WCAG 1.4.4/1.4.10 reflow defect, distinct from the normal 320 px layout, which passes.

**P2 — Early journeys fail only on submit.** Kasaragod 07:00 → Kozhikode 10:00 is accepted by the form and then rejected with “is outside the day you are planning”. There is no inline horizon warning or one-tap way to extend the day.

**P2 — Route manifest omits `/journey/new` and `/help`.** Both screens work when opened directly, but neither is listed in `public/manus-routes.json`. This is a discoverability defect, not a dead route.

**P2 — Station aliases are stored verbatim.** “Calicut” is saved as “Calicut”; no canonical `CLT`/Kozhikode choice is offered. The same gap applies to Kochi/Ernakulam/Cochin and other aliases.

**P2 — Four security headers are missing.** HSTS and `X-Content-Type-Options: nosniff` are present. CSP, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy` are absent.

**P2 — Kochi multimodal feeds are not integrated.** Metro, Water Metro, bus and multimodal modes are manual structured entry only. No GTFS file is fetched or parsed; no connection feasibility is computed.

**P2 — No background tracking or push alerts.** Check-ins run only while the app is open or resumed. The app documents this honestly, but users cannot rely on it while travelling.

**P3 — No search empty state.** The capability does not exist, so empty, ambiguous and provider-error states cannot be reached. This becomes a launch blocker once search is added.

## 4. What genuinely passes

The deployed bundle matches the reviewed commit. Manual train entry persists with `provenance: manual`. A delay warning does not move “Dinner with family”, and “I’m waiting” preserves the protected downstream schedule. “Ask me later” hides the current check-in. The PWA manifest and service worker are reachable, offline shell behavior passes the existing E2E test, the normal 320 px layout has no sideways scroll, the privacy screen explains local-only storage, Malayalam titles persist without corruption, keyboard focus reaches the journey form, and axe reports zero serious/critical violations on Today and the recovery options screen.

These are real strengths, but they do not compensate for the absence of search and live data.

## 5. Release verdicts

| Release decision | Verdict | Evidence |
|---|---|---|
| Hackathon demo / controlled walkthrough | **CONDITIONAL GO** | Manual and deterministic example flows work; label all transport data manual/example; do not claim live search. |
| Controlled beta with real travellers | **NO-GO** | No train search, no live provider, pre-approval mutation, text-zoom reflow. |
| Public release | **NO-GO** | Search absent, live integration absent, recovery approval unsafe, security headers incomplete. |
| Railway recovery reliability | **NO-GO / INSUFFICIENT EVIDENCE** | Only fixture-tested gateway; no live delay/cancellation/platform data; no background tracking. |
| Search usability | **NO-GO** | Feature absent; 237/237 benchmark cases non-executable. |
| Cognitive accessibility | **CONDITIONAL GO** | Automated checks and keyboard pass; no participant study and one text-zoom defect. |
| Offline reliability | **CONDITIONAL GO** | App shell and manual entry work offline; no live data or background sync. |
| Security/privacy | **CONDITIONAL GO for demo, NO-GO for public** | Local-only data and HSTS/nosniff pass; CSP/frame/referrer/permissions missing. |

## 6. Limits of this audit

No physical Android/iOS device, Safari or Firefox run was possible. No screen-reader session or neurodivergent participant study was conducted. No live RailRadar key, IRCTC account or booking flow was available. No Kochi GTFS/real-time feed was retrieved. Load, soak and multi-user concurrency tests were not performed; the app is local-first with no backend accounts. AI gateway behavior was not re-audited beyond the existing fixture tests. These gaps are marked `NOT TESTED` or `BLOCKED`, not silently passed.

The detailed evidence is in the defect register, test-case register, benchmark CSV, probe CSV, provider matrix, screenshots and Playwright traces in this archive. The standalone PDF is the print-ready version of this report.


---

# Regression and Environment Test Report

**Date:** 12 December 2026, 20:12–20:24 IST  
**Live:** <https://planshift-aswqea7c.manus.space>  
**Local:** <http://127.0.0.1:4176> (production preview)  
**Browser:** Playwright 1.66 Chromium, headless, fresh browser context per test  
**Repo:** commit `ebd147f`, bundle `index-DPMqeU4T.js`

## 1. Suites executed

| Suite | Cases | Local result | Live result | Evidence |
|---|---:|---|---|---|
| Vitest unit/integration/gateway | 143 | 143 pass | n/a | `evidence/vitest-run.txt`, `evidence/vitest-junit.xml` |
| Implementation Playwright E2E | 18 | 18 pass | n/a | `evidence/e2e-run.txt`, `evidence/e2e-results.json` |
| Independent QA audit | 21 | 21 pass | 20 pass, 1 fail | `evidence/local-qa-run.txt`, `evidence/live-qa-run.txt`, `evidence/playwright-results.json` |
| **Automated unique total** | **182** | **182 pass** | **20/21 QA pass** | |

The 21 QA cases were executed twice (local and live), giving 203 automated executions. The only failing execution is QA-018 against live.

## 2. QA case results

| ID | Case | Local | Live | Finding |
|---|---|---|---|---|
| QA-001 | Deployment and bundle identity | PASS | PASS | Live bundle matches `index-DPMqeU4T.js`; status 200. |
| QA-002 | Route manifest gaps | PASS | PASS | `/journey/new` and `/help` missing from manifest (D-005). |
| QA-003 | Train name/number search absent | PASS | PASS | Only station-code fields exist (D-001). |
| QA-004 | Manual journey and early rejection | PASS | PASS | 08:30–10:30 saves; 07:00 rejected only on submit (D-004). |
| QA-005 | Delay warning does not move dinner | PASS | PASS | Protected dinner schedule unchanged after “I’m waiting”. |
| QA-006 | Snooze hides check-in | PASS | PASS | One visible check-in becomes zero. |
| QA-007 | Static API fallback | PASS | PASS | Live `200 text/html`; local `500`; no JSON (D-003). |
| QA-008 | Unavailable lookup UX | PASS | PASS | Banner explains live lookup unavailable; manual fields enabled. |
| QA-009 | Pre-approval mutation | PASS | PASS | 12625 `skipped`, 12627 created before approval (D-002). |
| QA-010 | Axe transport surfaces | PASS | PASS | Zero serious/critical on Today and recovery options. |
| QA-011 | Security headers | PASS | PASS | HSTS/nosniff only (D-006). |
| QA-012 | Performance evidence | PASS | PASS | DOMContentLoaded 831 ms; 253,670 bytes JS; 10 resources. |
| QA-013 | 320 px reflow | PASS | PASS | No overflow at normal text size. |
| QA-014 | Manifest and service worker | PASS | PASS | Both reachable; precache present. |
| QA-015 | Station alias | PASS | PASS | “Calicut” stored verbatim, no canonical code (D-007). |
| QA-016 | Malayalam title | PASS | PASS | Title persists exactly. |
| QA-017 | Keyboard form operation | PASS | PASS | Enter opens planner; typed “ers” becomes “ERS”; Tab reaches destination. |
| QA-018 | 200% text zoom | PASS | **FAIL** | 14 px overflow at 390; 76 px at 320/768 (D-011). |
| QA-019 | Unknown route | PASS | PASS | Recoverable 404 with “Go to Today”. |
| QA-020 | Help route | PASS | PASS | `/help` works despite manifest omission. |
| QA-021 | Privacy screen | PASS | PASS | “Where your plans live” and local-storage explanation visible. |

## 3. Why QA-018 fails only on live

The local suite measured after the form had settled and happened to avoid the overflow state. A dedicated live probe that waits for the “Plan a journey” heading and then sets the root font to 200% reproduces the defect consistently:

| Viewport | clientWidth | scrollWidth | Overflow |
|---:|---:|---:|---:|
| 320 | 320 | 396 | **76 px** |
| 390 | 390 | 404 | **14 px** |
| 768 | 768 | 844 | **76 px** |

The overflowing elements are the repeated `.field` blocks, labels and inputs. At 390 px they are 372 px wide starting at x=32, so their right edge is 404 px. The normal 320 px layout (no zoom) still passes QA-013. This is a text-zoom/grid min-content defect, not a general mobile layout failure.

Source references: `src/styles/base.css:444–452` (`.grid-2` becomes `1fr 1fr` at 560 px) and `src/screens/JourneyPlanner.tsx` (repeated `.grid-2` form rows). The fields have no `min-width: 0` and the grid tracks use `1fr` rather than `minmax(0, 1fr)`.

## 4. Existing regression suites

The 143 Vitest cases cover planner constraints, repository/IndexedDB integration, schema/features, transport normalization and the 17 fixture-only transport gateway cases. They pass, but they do not prove live provider behavior.

The 18 implementation E2E cases cover app smoke, manual metro entry, manual train entry, recovery revision history, manifest/service worker, offline reload, 320/390/430/768/1280 layouts, automated accessibility and a train-delay demo. They pass in Chromium only.

## 5. Environment and data hygiene

Each Playwright test used a fresh context. IndexedDB database `planshift` was created per context and discarded. No production data was modified. The live site remained owner-only and was not redeployed. QA files are additive under `qa/` and `tests/qa/`; no production source was edited.

## 6. Not tested

Firefox, Safari, iOS, physical Android, screen readers, 200% zoom on every screen, high-contrast/forced-colors, slow 3G throttling, long soak, multi-tab live sync, real provider outage/rate-limit behavior, and real ticketing/PNR flows. These are `NOT TESTED`, not implied passes.


---

# Indian Railways Test Report

**Scope:** 30 real train identities, 25 Southern Railway station pairs, provider behavior, booking/PNR boundaries and overnight/downstream handling.  
**Time basis:** all dates and times interpreted in Asia/Kolkata. “Example time” means a demo fixture; “actual time” means the audit clock; “provider retrieval time” is absent because no provider was configured.

## 1. Result summary

| Check | Cases | Result |
|---|---:|---|
| Train identity and direction | 30 | **NOT IMPLEMENTED** — no train-name/number search |
| Southern Railway station pairs | 25 | **BLOCKED** — station-code form exists, provider disabled |
| Live RailRadar schedule/status/delay | 6 endpoint classes | **BLOCKED** — no key, no deployed gateway |
| Manual train entry | 2 | **PASS** — persists with `provenance: manual` |
| Early journey horizon | 1 | **PARTIAL** — generic submit-time rejection |
| Delay/downstream protection | 1 | **PASS** — dinner not moved |
| Booking, fare, seat, PNR | 4 | **NOT IMPLEMENTED** — PNR stored, never queried |

## 2. Train identity probes

The probe set uses public timetable identities to test whether PlanShift can resolve a service and its direction. It is not a claim that every identity was live-verified. Because the UI has no train field, none of the 30 queries can be submitted. Full rows are in `Southern_Railway_Probes.csv`.

| ID range | Examples | Expected | Actual |
|---|---|---|---|
| TR-001–TR-030 | 12625 Kerala Express TVC→NDLS; 12623 Chennai Mail MAS→TVC; 16347 Mangalore Express TVC→MAQ; 16603 Maveli MAQ→TVC; 12081 Jan Shatabdi CAN→TVC | Resolve number/name, direction, boarding date and scheduled times; reject the reverse direction | `NOT IMPLEMENTED`: no train-name or train-number field; only station-code pair form; provider disabled |

The reverse-direction pairs (for example 12625/12626 and 16347/16348) cannot be distinguished, so wrong-direction selection cannot be measured.

## 3. Southern Railway route probes

The 25 station pairs include TVC–MAS, ERS–NDLS, ERS–KTYM, CLT–MAQ, CAN–CLT, TVC–QLN, TCR–PGT, TVC–NCJ, MAS–MAQ, SBC–ERS and CAPE–SBC. The station-code fields accept them, but “Search trains” is disabled. No timetable, departure, arrival, duration or feasibility is returned.

| Status | Meaning |
|---|---|
| `BLOCKED` | The UI path exists, but no live provider/backend/key is available. This is not a code-level absence like train-name search. |
| Manual fallback | The user can type a train number, stations and times. PlanShift stores them as manual data and does not verify them. |

## 4. Provider verification

**RailRadar** documents trains-between, schedule, live status, delay, station live board, station timetable, train/station lookup, journey plan, exceptions, seats, fare and PNR endpoints. The adapter covers the normalized subset used by PlanShift. The gateway has 17 fixture tests.

No live call was made. The deployed site is static; `/api/transport/capabilities` returns HTML rather than JSON. No `RAILRADAR_API_KEY` was provided. Therefore no claim about live accuracy, latency, rate limits, cancellation shapes or platform data can be made.

**Commercial and trust boundary:** RailRadar is an independent aggregator, not IRCTC, CRIS or Indian Railways. The documented free plan is 500 requests/month; the Developer plan is ₹999 + 18% GST per month for 30,000 requests. Reservation data is aggregated from third-party public sources and is not authoritative. Provider terms prohibit resale, bulk redistribution or building a competing data service.

**Official alternatives:** NTES and IRCTC are linked for manual verification. No unrestricted official developer API was confirmed. PlanShift does not scrape them and does not book, pay, query PNR or guarantee a seat.

## 5. Recovery and downstream behavior

The deterministic “Train delayed before boarding” example shows a 16:00 train, 12625, expected 16:55, with dinner 19:00–20:00 protected. The UI warns that a fixed connection starts before the expected arrival. Tapping “I’m waiting” leaves the dinner schedule unchanged. This is a genuine scheduling pass, but it is an example fixture, not live recovery.

The mocked alternative flow exposes the opposite problem: selecting 12627 at 18:15–20:00 immediately creates the replacement, marks 12625 `skipped` and rewrites downstream dependencies before approval. The user can then abandon the review with the plan already changed. This is D-002.

## 6. Overnight, reservation and ticket boundaries

The manual form supports an arrival-day offset (same day, next day, two or three days later), which allows an overnight arrival to be represented. It does not validate that the service actually runs on that date, does not compute a multi-day horizon automatically, and does not split or re-plan a multi-day journey. The day horizon is fixed when the plan is created; an early or overnight activity outside it is rejected at save time.

Reservation is stored as a status (`confirmed`, `waitlisted`, `RAC`, `unreserved`, `unknown`) plus optional PNR, coach and seat. No fare, availability, PNR enrichment, platform guarantee or ticket is fetched. The app correctly avoids claiming a reservation is confirmed.

## 7. Verdict

Indian Railways functionality is **not release-ready**. Manual logging and deterministic recovery examples work; train discovery, live status, route feasibility and ticket verification do not. Live provider testing remains **BLOCKED**, and the recovery mutation is a **P1** blocker independent of the provider.


---

# Search Benchmark Report

**Benchmark file:** `Search_Benchmark.csv`  
**Cases:** 237  
**Executable cases:** 0  
**Result:** all `NOT IMPLEMENTED`

## 1. Why the benchmark cannot produce accuracy numbers

PlanShift’s Journey Planner exposes “From station code” and “To station code”, a boarding date and a provider-gated “Search trains” button. It has no train-name field, no train-number field, no station autocomplete and no free-text search box. A benchmark query cannot be submitted, so there is no result set to rank.

Reporting “0% accuracy” would be misleading: the system does not return wrong answers because it does not accept the question. The correct status is **NOT IMPLEMENTED** and the correct metric value is **not measurable**. The same applies to typo tolerance, alias recognition, Malayalam/Manglish support, ambiguous-query handling, wrong-direction rate and empty-result frequency.

## 2. Case distribution

| Query class | Cases | Status | What was attempted |
|---|---:|---|---|
| Train name or number | 121 | NOT IMPLEMENTED | Exact number, “Train 12602”, partial number, full/partial name, station-prefixed name, aliases, typos, Manglish, Malayalam, natural language. |
| Search normalization | 12 | NOT IMPLEMENTED | Case, whitespace, punctuation, “train”, “express”, “SF”, number formatting. |
| Malayalam train names | 10 | NOT IMPLEMENTED | Malayalam script names and mixed script/number queries. |
| Manglish natural language | 12 | NOT IMPLEMENTED | Romanized Malayalam phrases such as “ente train”, “kollam ilekku”, “train evide”. |
| English natural language | 13 | NOT IMPLEMENTED | “train to Kottayam”, “next train to Ernakulam”, “Chennai mail status”. |
| Station alias | 59 | NOT IMPLEMENTED | Calicut/Kozhikode, Kochi/Ernakulam/Cochin, Trivandrum/Thiruvananthapuram, Mangalore/Mangaluru, Quilon/Kollam, etc. |
| Multilingual station | 10 | NOT IMPLEMENTED | Malayalam station names and mixed-script variants. |
| **Total** | **237** | **237 NOT IMPLEMENTED** | |

## 3. Required metrics

| Metric | Result | Reason |
|---|---|---|
| Exact-match accuracy | Not measurable | No query can be submitted. |
| Partial-name success rate | Not measurable | No train-name field. |
| Typo tolerance | Not measurable | No fuzzy matcher. |
| Alias recognition | Not measurable | No station/train dictionary. |
| Train-number resolution | Not measurable | No number lookup. |
| Malayalam support | Not implemented | No Malayalam matching or transliteration. |
| Manglish support | Not implemented | No Romanized Malayalam normalization. |
| Ambiguous-query handling | Not implemented | No disambiguation UI. |
| Wrong-direction selection rate | Not measurable | No ranking or direction filter exists. |
| Empty-result frequency | Not measurable | No empty state exists. |
| Station autocomplete | Not implemented | Free text is stored verbatim. |
| Median response time | Not recorded | No request is made. |

## 4. Representative probes and actual behavior

| Query | Expected relevant result | Actual |
|---|---|---|
| `12602` | Chennai Mail / Mangalore–Chennai Mail | No train-number field; cannot submit. |
| `Chennai Mail` | 12602/12623 family with direction choice | No train-name field; cannot submit. |
| `Chenai Mail` | Tolerant match to Chennai Mail | No fuzzy search; cannot submit. |
| `ചെന്നൈ മെയിൽ` | Malayalam match to Chennai Mail | No Malayalam search; cannot submit. |
| `Chennai mail train` | Natural-language resolution | No NL search; cannot submit. |
| `Calicut` | Canonical Kozhikode/CLT with disambiguation | Stored verbatim as “Calicut”; no canonical code. |
| `Kochi` | Ambiguous Ernakulam/Ernakulam Town/Vyttila choice | No lookup; free text accepted. |
| `Trivandrum` | Canonical Thiruvananthapuram/TVC | Stored verbatim; no alias resolution. |
| `Kollam ilekku train` | Manglish “train to Kollam” | No Manglish path; cannot submit. |
| `next train to Ernakulam` | Next departures with direction | No NL or departure ranking; cannot submit. |

## 5. Source-level explanation

`src/screens/JourneyPlanner.tsx:265–270` renders only `fromCode` and `toCode`, with a “Search trains” button disabled when `!configured`. There is no lookup call, no station dictionary, no train index and no ranking function. `src/integrations/transport.ts:226` calls the capabilities endpoint, but the deployed host returns SPA HTML for it.

The manual fallback accepts arbitrary text. In QA-015, “Calicut” was saved as the `from.name` with no code and no canonicalization. That is acceptable as an explicitly unverified manual record, but it is not search.

## 6. What a credible implementation needs

A real search layer needs a server-side or bundled index with normalized train numbers, names, station codes, station names, aliases and transliterations; typo-tolerant matching; direction and date context; deterministic ranking; an explicit ambiguity picker; a no-result state with suggestions; and cached/offline labeling. It must not ship a hard-coded timetable as if it were live.

Until that exists, all 237 cases remain `NOT IMPLEMENTED`. This is the largest single gap in the product and the reason the search release verdict is **NO-GO**.


---

# Kochi and Multimodal Transport Report

**Scope:** Kochi Metro, Kochi Water Metro, KSRTC Swift, private city buses, feeder services, walking/road connections and multimodal feasibility.  
**Time basis:** Asia/Kolkata. No live feed was retrieved, so no service date or retrieval timestamp can be reported.

## 1. Result summary

| Mode | UI path | Data source | Live integration | Result |
|---|---|---|---|---|
| Kochi Metro | Metro button + manual structured form | None | No GTFS import, no real-time feed | **NOT IMPLEMENTED** |
| Kochi Water Metro | Water Metro button + manual form | None | No feed | **NOT IMPLEMENTED** |
| KSRTC Swift | Bus button + manual form | None | No feed | **NOT IMPLEMENTED** |
| Private city bus | Bus button + manual form | None | No feed | **NOT IMPLEMENTED** |
| Walking / road | Walk/Road buttons + manual form | None | No map/travel-time API | **NOT IMPLEMENTED** |
| Multimodal | Multimodal button + manual form | None | No connection computation | **NOT IMPLEMENTED** |

The app does not falsely claim live Kochi data. That honesty is a strength. The functional gap remains: a user can log a trip they already know, but PlanShift cannot discover a metro train, a Water Metro sailing, a bus or a feasible connection.

## 2. What the UI actually does

The Journey Planner offers Train, Metro, Water Metro, Bus, Walk, Road and Multimodal mode buttons. For non-train modes it shows: “Verified live data is not configured for [mode]. Enter real details yourself; PlanShift will not invent a service or time.” The user can enter boarding stop, destination, service number/name, departure, arrival, arrival-day offset, platform, reservation, PNR, coach and seat. The record is saved as a normal travel activity with `provenance: manual`.

This is useful as a personal trip log and as an input to deterministic recovery. It is not a journey planner for an unfamiliar city.

## 3. Missing feed work

Kochi Metro advertises GTFS open data. A credible integration would:

1. Retrieve the feed under its published licence and record the retrieval timestamp.
2. Parse stops, routes, trips, stop_times and calendar/calendar_dates.
3. Match stops to a canonical station/stop dictionary with aliases.
4. Compute feasible connections with walking and transfer buffers.
5. Label scheduled vs real-time data and expire stale feeds.
6. Handle service exceptions and overnight trips.

Water Metro, KSRTC Swift and private buses need separate licence, freshness and coverage reviews. Community bus data must be treated as potentially stale and used under its licence. None of this was implemented or tested.

## 4. Multimodal feasibility

No multimodal connection was computed. The app has no travel-time model, no map integration and no automatic transfer feasibility. Its own limitations document says an unknown transition is not claimed feasible. Therefore a user cannot ask “Metro from Vyttila to MG Road, then walk to the Water Metro, then boat to Fort Kochi” and receive a verified plan.

## 5. What was tested

The mode selector was inspected and the manual forms were exercised indirectly through manual train/metro tests. No GTFS file, Water Metro timetable, KSRTC feed or bus API was available to test. There is no fixture GTFS importer, no stop lookup test and no multimodal connection test. Those are **NOT TESTED** because the capability is absent, not because a test was skipped after implementation.

## 6. Verdict

Kochi multimodal planning is **NOT IMPLEMENTED**. The manual path is usable and honest, but it cannot support a claim that PlanShift plans Kochi journeys. For a hackathon demo, show it as “manual trip logging with recovery”; do not show it as live metro/water/bus search.


---

# Accessibility and Cognitive Load Report

**Method:** automated axe scans, keyboard-only checks, 320/390/768/1280 layout checks, 200% text zoom, source inspection, and review of the calm/One-Step features. No manual screen-reader session or participant study was possible.

## 1. Automated WCAG scan

AxeBuilder ran WCAG 2.0/2.1/2.2 A/AA tags on the train Today screen and the recovery options screen. Both returned **zero serious or critical violations**. The existing E2E suite also scans main screens and reports zero serious violations.

This is a useful baseline, not a conformance claim. Axe cannot detect focus-order confusion, misleading announcements, cognitive overload, reading-order problems or whether a screen reader user can complete a journey.

## 2. Keyboard and focus

QA-017 passed. The “Plan a journey” button is reachable and activates with Enter. The From station code field accepts typed text (`ers` becomes `ERS`), and Tab moves to To station code. The app moves focus to main on route change, traps focus in dialogs and closes them with Escape according to the implementation and existing tests.

Not tested: a complete keyboard-only booking/journey flow, Shift+Tab order across every screen, screen-reader announcements after async saves, and keyboard behavior of the recovery approval flow.

## 3. Reflow and text zoom

The normal 320 px layout passes QA-013 with no horizontal overflow. Existing E2E covers 320, 390, 430, 768 and 1280 px at default text size.

At **200% text zoom**, the journey form fails:

| Viewport | Overflow |
|---:|---:|
| 320 px | 76 px |
| 390 px | 14 px |
| 768 px | 76 px |

The repeated `.field` blocks are 372 px wide at a 390 px viewport, starting at x=32. Their right edge reaches 404 px. This is a WCAG 1.4.4 (resize text) and 1.4.10 (reflow) defect. The fix is not to hide overflow; it is to let the grid tracks and fields shrink (`minmax(0, 1fr)` or `minmax(min(100%, 16rem), 1fr)`, `min-width: 0`, fluid padding).

![200% text zoom overflow at 390 px](screenshots/qa-018-text-zoom-200.png)

## 4. Cognitive accessibility features

PlanShift has several genuine strengths:

| Feature | What it does | Assessment |
|---|---|---|
| One-Step | Focus mode shows one current step at a time | PASS by inspection; no participant study |
| Calm mode | Reduces visual intensity and information | PASS by inspection; not a clinical intervention |
| Plain language | Short labels and explicit “what happened?” prompts | Generally clear; “outside the day you are planning” is vague |
| Single visible check-in | Today shows one highest-priority prompt | PASS QA-006; reduces decision load |
| Protected commitments | Dinner/fixed events are not silently moved | PASS QA-005 |
| Honest uncertainty | Unknown durations/returns stay unknown | Good safety posture |
| Malayalam text | Titles persist without corruption | PASS QA-016; UI is English-only |

No neurodivergent participant testing, cognitive walkthrough with a disabled user, reading-level analysis or anxiety/fatigue study was conducted. The calm and One-Step features are promising but unvalidated.

## 5. Color, contrast and motion

The app supports color intensity and reduce-motion settings. Axe did not flag serious contrast failures on the scanned screens. A manual forced-colors/high-contrast check, 200% zoom on every screen and a vestibular/motion review were not performed. No claim of full WCAG conformance is made.

## 6. Verdict

**CONDITIONAL GO for a demo, not a public accessibility sign-off.** Automated serious/critical violations are zero, keyboard basics work, normal mobile reflow works and Malayalam text is safe. The 200% zoom defect, lack of screen-reader testing and lack of participant research block a public accessibility claim. Fix D-011 and commission a manual WCAG 2.2 AA audit before launch.


---

# Security and Privacy Report

**Target:** live static PWA at <https://planshift-aswqea7c.manus.space>  
**Method:** response-header inspection, source review of data paths, privacy-screen check, provider boundary review. No penetration test or authenticated attack was possible because there are no accounts.

## 1. Headers

| Header | Present | Assessment |
|---|---|---|
| `Strict-Transport-Security` | Yes | `max-age=31536000; includeSubDomains; preload` |
| `X-Content-Type-Options` | Yes | `nosniff` |
| `Content-Security-Policy` | **No** | Missing; no script/style/frame restrictions |
| `X-Frame-Options` | **No** | No clickjacking protection |
| `Referrer-Policy` | **No** | Referrer behavior left to browser defaults |
| `Permissions-Policy` | **No** | Camera/microphone/geolocation not explicitly disabled |
| `Cache-Control` | Yes | HTML `no-cache, no-store, must-revalidate` |
| Hashed JS caching | Yes | 90 days, appropriate for immutable assets |

The missing four headers are D-006. For a local-first app with no third-party scripts, the practical risk is moderate, but a public release should add a restrictive CSP, `frame-ancestors 'none'`, `strict-origin-when-cross-origin`, and a minimal Permissions-Policy.

## 2. Data storage and privacy

Plans, routines, revisions, disruptions, drafts, settings and evidence are stored in IndexedDB database `planshift` in the browser profile. There are no accounts, cloud sync or multi-device merge. The privacy screen “Where your plans live” explains local storage. QA-021 passed.

Risks that remain explicit:

- Browser/OS storage eviction can delete data; users must export JSON backups.
- Private browsing or blocked IndexedDB falls back to memory; data is lost on reload.
- Two open tabs are not synchronized live; stale commits are rejected but the other tab does not update until reload.
- Backup import is limited to 5 MB and validated with Zod; duplicate plan IDs are rejected.
- No `navigator.storage.persist()` request is made.
- No structured logging, metrics or error reporting service is configured.

This is a reasonable privacy posture for a local-first demo. It is not a backup or multi-device guarantee.

## 3. Authentication and authorization

There is no login, no server-side user data and no multi-user authorization surface. The live site is owner-only. No credential or session attack surface exists in the deployed static app. The transport gateway, if deployed, would need a server-held provider key; the key must never be shipped to the browser.

## 4. Provider and AI boundaries

RailRadar is an independent aggregator, not an official Indian Railways/IRCTC/CRIS service. Its reservation data is not authoritative. Provider terms prohibit resale, bulk redistribution or building a competing data service. PlanShift does not currently call the provider, so no live key or provider data is exposed.

The AI gateway is optional and off by default. Existing tests cover refusal when AI is disabled, demo-code checks, malformed/oversized/schema-invalid bodies, prompt-injection mitigation and manual fallback. No live AI provider or Cloudflare Worker deployment was tested. AI is not allowed to invent transport facts.

## 5. Injection, XSS and supply chain

The app is React with schema validation and no `dangerouslySetInnerHTML` in the reviewed paths. Provider/AI output is normalized and schema-checked. The main residual risks are the missing CSP (defense in depth), third-party dependency compromise, and a future gateway that trusts unvalidated provider payloads. No SCA/dependency audit, CSP bypass test or penetration test was performed.

## 6. Privacy of test data

All QA contexts were fresh. Test plans and mocked provider responses were local to the test browser and discarded. No real user data, PNR or personal journey was used. The live site was not redeployed or modified.

## 7. Verdict

**CONDITIONAL GO for a private demo; NO-GO for public release until D-006 is fixed.** HSTS, nosniff, local-only storage, honest provider labeling and no-account architecture are strengths. Missing CSP/frame/referrer/permissions headers and the absence of an independent penetration test prevent a public security sign-off.


---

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


---

# Remediation Roadmap

The order is deliberate: fix plan integrity and accessibility before adding more data surfaces. A live provider on top of an unsafe approval flow would increase the damage radius.

## Phase 0 — Stop-ship fixes (before any beta)

| Priority | Defect | Action | Acceptance gate |
|---|---|---|---|
| P1 | D-002 pre-approval mutation | Stage the candidate in recovery state; perform `addActivity`, `recordCheckin` and dependency rewrites only in the approval commit; add cancel/rollback. | Abort at every review step leaves the plan byte-for-byte unchanged; approve produces one revision. |
| P1 | D-003 live gateway absent | Deploy the gateway behind HTTPS with a server-held key; return JSON 503 when unconfigured; stop SPA HTML fallback for `/api/*`. | Live capabilities is JSON; unconfigured is 503 JSON; configured fixture returns a dated service. |
| P2 | D-011 text-zoom overflow | Make grid tracks shrinkable (`minmax(0, 1fr)` or `minmax(min(100%, 16rem), 1fr)`), add `min-width: 0` to fields/inputs, use fluid padding. | 200% zoom at 320/390/768 has ≤1 px overflow on every form row. |
| P2 | D-006 missing headers | Add CSP, `frame-ancestors 'none'`, Referrer-Policy and Permissions-Policy. | Header assertions pass and the app/service worker still load. |
| P2 | D-005 manifest gaps | Add `/journey/new` and `/help`; add a router-to-manifest CI check. | Every public route appears in the manifest. |

## Phase 1 — Search foundation

Build a real search layer, not a hard-coded timetable. It needs train numbers, names, station codes/names, aliases, transliterations, typo tolerance, direction/date context, deterministic ranking, an ambiguity picker, a no-result state and cached/offline labeling.

**Acceptance:** at least 90% exact train-number resolution, at least 80% partial-name success, at least 80% typo tolerance, 100% correct direction on the 30 identity probes, no wrong auto-selection on ambiguous queries, and measurable latency. Run the 237-case benchmark and report actual numbers, including failures.

**Do not** mark search PASS because a provider returns something. A result must be relevant, dated, directionally correct and feasible.

## Phase 2 — Real rail data and recovery

Connect RailRadar (or another licensed provider) through the deployed gateway. Verify live status, delay, platform, cancellation/exception shapes, rate limits, stale cache and provider outage behavior. Add server-side monitoring and optional push only if the product can actually deliver it.

**Acceptance:** a live train journey can be created from provider data, refreshed, and recovered after a simulated delay; no plan mutation occurs before approval; every provider field has provenance and retrieval time; live tests are no longer BLOCKED.

## Phase 3 — Kochi multimodal

Start with a licensed Kochi Metro GTFS snapshot and a deterministic importer. Add Water Metro and KSRTC/bus feeds only after licence, freshness and coverage review. Compute connections with explicit walking/transfer buffers; label scheduled vs real-time and stale data.

**Acceptance:** fixture GTFS import, stop lookup, connection feasibility, service exceptions and stale-feed warnings pass. Do not claim live bus/water data without a live feed test.

## Phase 4 — Accessibility, security and release evidence

Commission a manual WCAG 2.2 AA audit with a screen-reader user and, separately, a neurodivergent participant study. Test Firefox, Safari, iOS and a physical Android device. Add slow-3G/Lighthouse, soak and multi-tab tests. Add CSP reporting and a dependency/security review.

**Acceptance:** no open P1/P2 accessibility defects; manual audit report; cross-browser matrix; CSP present; independent security review; performance budget met on a throttled mobile profile.

## Suggested sequencing

Phase 0 is days, not weeks. Phase 1 and Phase 2 should be separate releases: search without live data is still useful if it is honest about staleness; live data without search is not discoverable. Phase 3 is a distinct product bet and should not block the rail release. Phase 4 is the public-release gate.

Do not use the 52/100 score as a marketing number. Use it to show what is real: manual planning and deterministic recovery are credible; search, live rail data and public-release assurance are not.


---

# Release Readiness

**Audit date:** 12 December 2026, 20:12–20:24 IST  
**Commit:** `ebd147f`  
**Quality score:** 52/100 (Grade D)

## Verdict matrix

| Release | Verdict | Conditions / evidence |
|---|---|---|
| Hackathon demo or owner walkthrough | **CONDITIONAL GO** | Use manual entry and deterministic examples. Say “manual/example”, never “live train search”. Keep the owner-only deployment. |
| Controlled beta with real travellers | **NO-GO** | D-001, D-002, D-003 and D-011 are open. A beta would expose users to unsafe recovery writes and no train search. |
| Public release | **NO-GO** | Search absent, live provider absent, recovery approval unsafe, security headers incomplete, no cross-browser/device or participant evidence. |
| Railway recovery reliability | **NO-GO / INSUFFICIENT EVIDENCE** | Only fixture-tested gateway; no live delay/cancellation/platform data; no background monitoring. |
| Search usability | **NO-GO** | 237/237 benchmark cases NOT IMPLEMENTED; 30/30 train identities NOT IMPLEMENTED. |
| Kochi multimodal | **NOT IMPLEMENTED** | No GTFS/Water Metro/bus feed; manual entry only. |
| Cognitive accessibility | **CONDITIONAL GO** | Axe zero serious/critical, keyboard basics and Malayalam pass; 200% zoom fails; no participant study. |
| Offline reliability | **CONDITIONAL GO** | PWA/offline shell and manual offline entry pass; no live data or background sync. |
| Security/privacy | **CONDITIONAL GO for private demo; NO-GO for public** | HSTS/nosniff/local-only storage pass; CSP/frame/referrer/permissions missing; no penetration test. |

## Why the demo can proceed conditionally

The demo can show a real, tryable product: a day plan, a manual train, a delay warning that protects dinner, a snooze, an offline reload and a Malayalam title. Those flows passed. The app is honest when live data is unavailable. That is a credible hackathon story if the presenter labels the boundaries.

The demo must not claim:

- that live RailRadar or IRCTC data works;
- that 12625 is currently delayed;
- that train search resolves names or numbers;
- that Kochi Metro/Water Metro/bus data is live;
- that the app books, checks PNR or guarantees a seat;
- that a recovery alternative is safe to apply before approval.

## Hard blockers for public release

1. **D-002** pre-approval mutation — a correctness and trust failure.
2. **D-001** no train search — the core discovery path is absent.
3. **D-003** no deployed gateway/provider — no live rail evidence.
4. **D-011** 200% text zoom overflow — an accessibility failure on the core form.
5. **D-006** missing CSP/frame/referrer/permissions headers — public security hardening.
6. **D-005** route manifest gaps — discoverability.
7. **No cross-browser/device, screen-reader, participant or load evidence** — release assurance gap.

## Exit criteria for a public GO

All Phase 0 and Phase 1 items in the remediation roadmap must pass. A live provider contract test must run against the deployed gateway with a real key. The 237-case benchmark must produce actual accuracy, typo, alias, Malayalam, Manglish, direction and latency numbers. The 30 train identities and 25 routes must be executable and pass their acceptance thresholds. A manual WCAG 2.2 AA audit and a cross-browser/device matrix must be attached. Only then should the verdict move from NO-GO.

The current evidence supports a **52/100, demo-conditional** product, not a public transport assistant.
