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
