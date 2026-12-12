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
