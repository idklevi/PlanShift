# QA audit working notes (2026-12-12)

## Baseline
- Repo: `/home/ubuntu/planshift`, branch `main`, commit `ebd147f` (PlanShift 2.1).
- Live: https://planshift-aswqea7c.manus.space, bundle `/assets/index-DPMqeU4T.js`, matches repo build.
- QA time: 2026-12-12 20:12–20:20 IST (Asia/Kolkata).
- Deployed hosting: static; `/api/transport/capabilities` returns `200 text/html` SPA fallback on live, `500 text/plain` on vite preview.
- No RAILRADAR_API_KEY. No live provider call possible.
- Existing tests: 143 Vitest/gateway + 18 Playwright, all pass.
- New QA suite: `tests/qa/audit.spec.ts`, config `playwright.qa.config.ts`, 16 unique tests (QA-001..QA-016).
- Search benchmark: `qa/build_benchmark.py` -> 237 cases, all NOT IMPLEMENTED because no train-name/number search UI exists.
  - 121 train name/number cases
  - 12 normalization cases
  - 10 Malayalam train cases
  - 12 Manglish natural-language cases
  - 13 English natural-language cases
  - 59 station alias cases
  - 10 Malayalam station cases

## Confirmed high-impact findings
1. **P1 — Train-name, train-number, fuzzy, alias, Malayalam and Manglish search are NOT IMPLEMENTED.** Journey Planner only has From/To station-code inputs and a provider-gated Search trains button. No train name/number field, no autocomplete, no station alias lookup, no fuzzy ranking. All 237 benchmark queries are non-executable. Exact/partial/typo/alias accuracy cannot be measured; feature absent.
2. **P1 — Mocked alternative selection mutates the plan before recovery approval.** In QA-009, a fixture alternative (12627) is selected via `Use this`; before any review approval, the original 12625 is already `skipped` and replacement 12627 exists in IndexedDB. Root cause: `TransportRecoveryPanel.useAlternative()` calls `store.addActivity`, `store.recordCheckin(original,'missed')`, updates downstream dependencies, then `beginRecovery`. No rollback if user abandons review. This violates approval-first and can leave unauthorized schedule changes.
3. **P1 — Live transport integration is not deployed.** Static host cannot execute gateway; no key. `/api/transport/capabilities` is HTML/500, not JSON. Manual entry remains available with an honest banner. Live provider tests BLOCKED.
4. **P2 — Early manual journey is rejected by day horizon with only a generic error.** QA-004: Kasaragod 07:00→10:00 fails `outside the day you are planning`; no inline warning or suggestion to extend day start. After changing to 08:30–10:30 it saves.
5. **P2 — Route manifest missing `/journey/new` and `/help`.** `public/manus-routes.json` lists 11 routes; App has both routes. Discoverability/route-manifest defect.
6. **P2 — Security headers incomplete on live static host.** HSTS + nosniff present; no CSP, X-Frame-Options, Referrer-Policy or Permissions-Policy. Hashed JS cached 90 days.
7. **P2 — No station alias/canonicalization/autocomplete.** Manual "Calicut" is stored verbatim; no canonical CLT choice. Similarly named stations cannot be disambiguated.
8. **P2 — No Kochi Metro GTFS, Water Metro, KSRTC/bus live feed.** Manual structured entry only; no multimodal connection computation.
9. **P2 — No physical-device, Safari/Firefox, manual screen-reader or neurodivergent participant testing.** Automated axe only.
10. **P2 — No background/push train tracking.** Check-ins only while app open/resumed.

## Passes/partials observed
- QA-001 deployment/bundle identity: pass.
- QA-003 absence of train-name/number search confirmed.
- QA-004 manual journey persists after using 08:30–10:30; transport provenance `manual`.
- QA-005 delay warning does not move Dinner with family; `I’m waiting` preserves dinner schedule.
- QA-006 Ask me later hides check-in.
- QA-008 UI explains unavailable live lookup; manual fields enabled.
- QA-009 evidence of pre-approval mutation (defect confirmed).
- QA-010 axe: zero serious/critical on train Today and recovery options.
- QA-011 headers captured.
- QA-012 performance captured.
- QA-013 320px journey form no horizontal overflow.
- QA-014 manifest/SW reachable.
- QA-015 station alias stored verbatim (no canonicalization).
- QA-016 Malayalam title persists exactly.

## Files/commands
- `QA_BASE_URL=http://127.0.0.1:4176 npx playwright test --config=playwright.qa.config.ts`
- `QA_BASE_URL=https://planshift-aswqea7c.manus.space npx playwright test --config=playwright.qa.config.ts`
- `python3 qa/build_benchmark.py`
- `node qa/inventory.mjs`
- Evidence: `qa/artifacts/*.json`, `qa/artifacts/screenshots/*.png`, `qa/artifacts/playwright-results.json`.

## Release verdict plan
- Hackathon demo: CONDITIONAL GO (manual/deterministic flows work; no live rail/search).
- Controlled beta: NO-GO (no train search, no live provider, pre-approval mutation).
- Public release: NO-GO.
- Railway recovery reliability: NO-GO/INSUFFICIENT EVIDENCE.
- Search usability: NO-GO (feature absent).
- Cognitive accessibility: CONDITIONAL GO (automated checks pass; no user study).
- Offline reliability: CONDITIONAL GO (app shell/manual entry pass; live data not available).

## Latest rerun (20:20 IST)
- New QA suite expanded to 21 cases (QA-001..QA-021).
- Local: 21/21 pass.
- Live: 20/21 pass; QA-018 fails.
- New P2 defect: at 200% text zoom the journey form grid overflows horizontally by 14 px at 390 px viewport, 76 px at 320 px and 76 px at 768 px. Root cause is fixed/min-content grid columns in the journey form; fields measure 372 px wide starting at x=32 inside a 390 px viewport. Evidence: `text-zoom.json`, `screenshots/qa-018-text-zoom-200*.png`, `test-results/...dce47...`.
- Live QA-009 passed after poll stabilization; source-level pre-approval mutation remains reproducible in local and live once IndexedDB write is observed.
