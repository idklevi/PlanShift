# PlanShift 2.5 release QA report

**Release:** PlanShift 2.5 — live journey recovery and provider parity  
**Public app:** https://planshift-aswqea7c.manus.space  
**Deployed commit:** `c07ce8156a3c0629abdbe7fd9d219310e56748f3`  
**Served bundle:** `assets/index-wCu0ldnM.js`  
**QA date:** 13 December 2026 (IST)  
**Verdict:** Release-ready for the Loko-supported journeys verified below, with the explicit external and coverage limits listed at the end.

## 1. What changed

The 2.4 app could search a dated Loko timetable but could not carry a missed train through to a real replacement when RailRadar had no key, and its live-status adapter had no production action. PlanShift 2.5 makes the existing journey recovery work end to end through a shared, capability-aware transport provider manager. A saved journey now triggers a boarding question at departure, accepts the five explicit responses, and sends a missed-train report into a permitted browser-direct Loko replacement search without asking the user to reconstruct the journey.

The recovery panel returns one recommended replacement with alternatives, validates each candidate independently against identity, station order, service date, departure evidence, access and buffer time, cancellation, arrival deadline, transfers, tickets and freshness, and shows downstream impact. Nothing is written before approval; approval commits one revision, and Undo restores the previous plan. The same provider manager powers dated journey search, train and station identity, schedule retrieval, replacement search and live status.

Live status is now a user-initiated action on a saved railway journey. It displays scheduled, expected and actual departure and arrival, delay, last and next reported station, provider source timestamp, retrieval timestamp, freshness and provider. It does not treat a train-wide location as proof that the train departed the user's boarding station; boarding is shown as unknown unless the provider establishes it for the relevant segment. The adapter also separates a dated timetable from live running status.

## 2. Verification summary

All results below were produced after the final source changes and, for deployed checks, against the public URL above. Evidence files are under `qa/artifacts/planshift-2.5/`.

| Layer | Result | Evidence |
|---|---|---|
| Vitest unit/integration | **194 / 194 passed** | `vitest-final-2.5.txt`, `vitest-junit-2.5.xml` |
| Chromium E2E | **23 / 23 passed** | `chromium-e2e-run-2.5.txt`, `e2e-results-2.5.json` |
| Firefox E2E | **23 / 23 passed** | `firefox-e2e-run-2.5.txt` |
| WebKit E2E | **23 / 23 passed** | `webkit-e2e-run-2.5.txt` |
| Local QA audit | **27 passed, 3 live-only skipped** | `local-qa-final-2.5.txt` |
| Deployed QA and live gate | **30 / 30 passed** | `qa-deployed-2.5.txt`, `qa-results-deployed-2.5.json` |
| Real Loko release gate | **3 / 3 passed** | `live-gate-deployed-2.5.txt`, `live-loko-*.json/png` |
| Frozen search corpus | **237 / 237 passed** | `search-benchmark-2.5.csv` |
| Independent holdout | **30 / 30 passed** | `search-holdout-2.5.csv` |
| UI silent-selection measurement | **13 queries, 0 wrong selections** | `ui-silent-selection-2.5.json` |
| Per-case register | **505 original rows preserved; 553 total** | `test-case-register-2.5.csv` |

The three skipped local QA cases are the real-provider checks that require a deployed or live browser origin; they were executed in the 30/30 deployed run instead. The deployed run includes the 23-case audit, the three 2.5 Loko workflows, the legacy Loko dated-route check, the national-index lazy-load check, the legacy silent-selection measurement and the transit-provenance check.

## 3. Real Loko release gate

Each workflow made one user-initiated request to `https://lokox.devh.in` from the deployed browser. No server proxy, background polling or bulk lookup was introduced. The app's CSP allows the browser to connect directly to Loko.

| Workflow | Observed result | Evidence |
|---|---|---|
| Dated Loko search, selection and save | Real dated results appeared, a result was selected, and a provider journey was saved inside the day horizon. | `live-loko-dated-search.json/png` |
| Missed-train recovery | A saved journey was disrupted, the boarding question was answered “I missed it”, the recovery panel requested Loko replacements, a suitable replacement was staged, nothing changed before approval, approval committed one revision and Undo restored the day. | `live-loko-missed-recovery.json/png` |
| Live status | “Check live status” performed one Loko status POST and displayed a verified live-check state without claiming unproven boarding. | `live-loko-status.json/png` |

In the missed-train run, Loko returned one suitable candidate for the available window: **66321 Ernakulam Jn.–Kollam MEMU**, departing 18:15 and arriving Kottayam at 19:38 against a 19:45 deadline. The review showed the original 12625 service marked missed and the new service added, while dinner stayed unchanged. Because only one suitable candidate was returned, the alternatives disclosure correctly showed zero additional options. The JSON evidence records the deployed base URL, direct browser requests, replacement text, downstream impact and result count. The screenshots show the review before approval and the restored day after Undo.

## 4. Search and identity benchmark

The 237-case frozen corpus and the independent 30-case holdout were re-run from the same code. The report separates identity and intent metrics from live timetable claims:

| Metric | Result | Scope |
|---|---|---|
| Intent classification | 35 / 35 | Frozen corpus |
| Train identity retrieval (top 3) | 141 / 141 | Frozen corpus |
| Station identification (top 1) | 75 / 75 | Frozen corpus |
| Positive retrieval case pass | 237 / 237 | Frozen corpus |
| Negative-result integrity | 3 / 3 | Frozen corpus |
| Holdout case pass | 30 / 30 | Independent holdout |
| Holdout intent classification | 9 / 9 | Independent holdout |
| UI silent-selection safety | 13 / 13 | Actual production planner |
| Actual dated journey creation | 1 / 1 | Deployed Loko workflow |
| Actual missed-train recovery | 1 / 1 | Deployed Loko workflow |
| Actual live-status check | 1 / 1 | Deployed Loko workflow |

The identity corpus measures normalized search and ranking against a frozen catalogue and national index. It is **not** a live timetable accuracy measurement. Live journey creation, recovery and status are separate deployed checks with network evidence. The reconciled metric table is `benchmark-2.5-summary.csv` and `benchmark-2.5-report.json`; every value is generated by `qa/build_benchmark_2_5.py` from the CSV/JSON results.

## 5. Service date, cache and multimodal evidence

**Overnight and service origin.** Candidate validation no longer assumes that the service start date equals the boarding date. The tests derive a previous-day origin for a day-2 boarding, keep a same-day boarding on its origin date, and handle month and year boundaries. A provider-derived origin is marked uncertain until confirmed. Evidence: `derives a previous-day origin for a day-2 boarding`, `handles month and year boundaries without assuming same-day origin`, and `marks a provider day-2 origin as derived and uncertain until confirmed` in `vitest-junit-2.5.xml`.

**Cache freshness.** A cache hit retains the original retrieval timestamp, provider timestamp, cache age, expiry, provider identity, data quality and uncertainty. Cached candidates remain conditional and display their original retrieval time; staging does not reset freshness. Evidence: `preserves the original retrieval timestamp and cache age on a cache hit` and `keeps cached results conditional and exposes the original retrieval time`.

**Runtime validation.** External Loko route responses are validated at runtime rather than cast to TypeScript types. Malformed responses are rejected explicitly. Evidence: `rejects an external route response that does not match the runtime schema`.

**Multimodal recovery.** Unknown transfer or walking time is not treated as zero. Completed legs are preserved, later legs and daily activities are recalculated, frequency windows use the latest practical departure, and railway-to-railway, metro, Water Metro and walking transfers have explicit tests. Evidence: the five new 2.5 scenarios in `tests/unit/transit.test.ts`, including `preserves unknown transfer time as uncertainty rather than zero` and `recovers a missed metro connection by using a later railway departure`.

**Candidate feasibility.** The independent validator has four outcomes: “Appears feasible”, “Conditionally feasible”, “Uncertain” and “Infeasible”. A dated timetable is conditional, never a guaranteed catch. The original missed service is excluded unless corrected; departed trains and candidates inside the access buffer are excluded; unknown buffers remain uncertain. Evidence: `tests/unit/railCandidates.test.ts` (13 tests).

## 6. Atomicity, accessibility, offline and security

The recovery flow still stages a candidate without mutating the plan. Approval commits one revision; cancel leaves the plan unchanged; Undo restores the prior state. QA-009 and QA-022 pass against the deployed app, and the live missed-train gate repeats the approval/Undo check with real Loko data.

Automated accessibility scans cover Today, Recovery, Review, Settings, the journey planner and transport surfaces with WCAG 2 A/AA/2.2 AA tags; no serious or critical violations were reported. The 320 px, 390 px, 430 px, 768 px and 1280 px width checks and the 200% text-zoom checks pass. Offline reload after the first visit still works. The manifest, icons, service worker and route manifest are reachable.

The deployed response carries HSTS, CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a restrictive `Permissions-Policy`, a strict referrer policy and `Cache-Control: no-cache, no-store, must-revalidate`. The CSP `connect-src` includes only the app origin, Loko and Manus analytics. Health returns `{"status":"ok","service":"planshift","transport":"gateway-ready"}`; `/api/capabilities` returns JSON rather than SPA HTML. Full headers are in `deployment-2.5.json`.

## 7. Defect register

The 2.4 register is preserved and extended to 33 defects. Twenty-nine are fixed, one is mitigated, two are partial and one is unverified. The critical 2.5 fixes are: missed-train recovery no longer depends on RailRadar; all transport callers use the shared manager; live status has a production action; cache and service-date metadata survive staging; candidate feasibility is independent; multimodal unknown durations remain unknown; provider labels no longer confuse fallback with freshness; ambiguous queries do not silently select a service; benchmark reporting separates identity from live claims; and the boarding/delayed workflows expose all required choices.

The open or limited items are D-008 (bus feeds are not integrated), D-009 (no guaranteed closed-app alerts), D-019 (no human screen-reader or physical-device study), D-003 (RailRadar remains optional and unconfigured) and the preserved 15 blocked Southern Railway probe rows. These are stated as limits, not presented as passes.

## 8. Release readiness and remaining blockers

**Ready:** the deployed 2.5 app, commit and bundle above; Loko-backed dated search, missed-train recovery, approval/Undo and live status; provider-aware labels; service-date and cache metadata; multimodal recovery; all automated regressions listed in section 2.

**External or coverage limits:**

1. **RailRadar key not supplied.** This no longer blocks Loko-supported user-initiated journeys. It limits only RailRadar-specific breadth and the 15 preserved probe cases. It is an optional provider credential, not an internal 2.5 implementation gap.
2. **No guaranteed closed-app alerts.** The PWA can cache and reload, but guaranteed background notifications were not implemented or claimed.
3. **Bus feeds are not integrated.** Bus journeys remain manual; no live bus provider was added.
4. **No human screen-reader, participant or physical-device study.** Automated WCAG checks and responsive/zoom checks pass, but they do not replace a human study.
5. **Historical identity corpus is not live timetable accuracy.** The 237 + 30 results measure identity and intent; live accuracy is limited to the three deployed Loko workflows and any future provider checks.

No paid plan, leaked credential or unauthorized account was used. Loko requests remain browser-direct, user-initiated and within the documented one-request-per-workflow pattern.

## 9. Evidence index

| File | Purpose |
|---|---|
| `vitest-junit-2.5.xml`, `vitest-final-2.5.txt` | 194 unit/integration tests |
| `e2e-results-2.5.json`, `chromium-e2e-run-2.5.txt` | 23 Chromium E2E tests |
| `firefox-e2e-run-2.5.txt`, `webkit-e2e-run-2.5.txt` | Cross-browser E2E |
| `local-qa-final-2.5.txt` | 27 local QA passes, 3 live-only skips |
| `qa-results-deployed-2.5.json`, `qa-deployed-2.5.txt` | 30 deployed QA/live checks |
| `live-loko-dated-search.json/png` | Real dated Loko search and save |
| `live-loko-missed-recovery.json/png` | Real missed-train recovery, approval and Undo |
| `live-loko-recovery-review.png` | Review before approval with replacement and downstream impact |
| `live-loko-status.json/png` | Real user-initiated live status |
| `search-benchmark-2.5.csv`, `search-holdout-2.5.csv` | Per-case frozen benchmark results |
| `benchmark-2.5-report.json`, `benchmark-2.5-summary.csv` | Reconciled metrics |
| `ui-silent-selection-2.5.json/png` | 13 ambiguous-query UI measurements |
| `test-case-register-2.5.csv` | 505 preserved rows plus new 2.5 cases |
| `test-register-summary-2.5.json` | Register totals by layer |
| `defect-register-2.5.csv` | 33 defects and statuses |
| `deployment-2.5.json` | Public URL, commit, bundle, health, API and headers |
| `build-2.5.txt` | Production build and bundle output |
