# PlanShift 2.5 final acceptance progress

## User request
Final acceptance/evidence correction from deployed runtime commit c07ce8156a3c0629abdbe7fd9d219310e56748f3. Do not expand product. Fix release-blocking defects only. Deliver corrected register, mapping, fresh/historical breakdown, defect register, broader railway validation, arrival-deadline report, first-time UX report, accessibility/device results where actually executed, final QA PDF, evidence ZIP, limitations, and separate hackathon/controlled-beta/public-release verdicts.

## Current state
- Repo `/home/ubuntu/planshift`, branch main. Working tree has uncommitted final-acceptance changes.
- Deployed 2.5 runtime: https://planshift-aswqea7c.manus.space, bundle assets/index-wCu0ldnM.js, health 200.
- Tag planshift-2.5 points to c07ce81. Docs/evidence commit 08fbc18 (not deployed).
- Existing QA report/PDF claim 553 rows/535 pass; that is wrong and must be corrected.

## Confirmed defects
1. Register 553 rows, 526 distinct IDs, 27 duplicate occurrences (NEW-UT-001..025 and NEW-E2E-001..002 duplicated by appended rows).
2. QA-022 shown NOT TESTED because builder keyed legacy `NEW-QA-022` against fresh `QA-022`; PDF says passed. Must reconcile to PASS.
3. Legacy QA-002, QA-003, QA-004, QA-007, QA-009, QA-015, QA-020 titles describe defects that 2.5 fixed but builder counted them PASS against new tests. Mark historical rows SUPERSEDED and add fresh replacement rows.
4. 42 Southern Railway probe PASS rows are 2.3 historical, not fresh 2.5. Mark HISTORICAL_PROBE_2.3, not fresh.
5. Arrival deadline only subtracted `transferBufferMin`; no explicit exit/walk/road/accessibility chain. Confirmed release-blocking. Code fixed in `railCandidates.ts`, `TransportRecoveryPanel.tsx`, `schemas.ts`; 6 new tests, unit suite now 200/200.

## Code changes made
- `src/domain/schemas.ts`: added optional `stationExitMin`, `walkToDestinationMin`, `roadTransferMin`, `accessibilityBufferMin`.
- `src/domain/railCandidates.ts`: added `deadlineBasis`, `arrivalChain`, `latestStationArrival`, `arrivalChainTotalMin`; final-destination deadline subtracts known chain; unknown chain => uncertain; station deadline stays station. Zero user buffer no longer invents reachability.
- `src/components/TransportRecoveryPanel.tsx`: computes chain, distinguishes final destination vs station deadline, displays latest safe station arrival and unknown-transfer warning.
- `tests/unit/railCandidates.test.ts`: 19 tests (6 new deadline tests).
- `tests/acceptance/railway-matrix.test.ts`: 28 deterministic/live-verified cases. 28/28 pass.
- `vitest.acceptance.config.ts`: acceptance config.
- `playwright.acceptance.config.ts`: acceptance Playwright config.
- `tests/acceptance/first-time-ux.spec.ts`: Standard/Calm/One-Step clean-profile UX measurement (not yet run).

## Live identity verification
File `qa/artifacts/planshift-2.5/live-loko-identity-verification.json`: 11 browser-direct Loko train identity queries, 400 ms apart, status 200. 12602 = Mangaluru Ctrl–MGR Chennai Ctrl Mail. Malabar 16629/16630, Maveli 16604/16603, Parasuram 16649/16650, Ernad 16605/16606, Netravati 16345/16346, Kerala 12625/12626, Vande Bharat (many), Jan Shatabdi (many), MEMU 10107/10108.

## Railway matrix result
File `qa/artifacts/planshift-2.5/railway-matrix-2.5.json`/csv: 28 cases, 28 pass; 27 fixture cases, 1 live-verified identity case (RW-001 12602). Covers 12602, Malabar, Maveli, Parasuram, Ernad, Netravati, Kerala, Vande Bharat, Jan Shatabdi, MEMU fixture, weekly fixture, overnight, outside Southern, routes, wrong direction, missed/delayed departure, no replacement, previous-date origin, unknown transfer.

## Register rebuild design
- Preserve 505 baseline rows in order.
- Canonical IDs: keep unique legacy IDs; rename duplicate second occurrences `NEW-UT-001-R2` etc; new rows allocated NEW-UT-026..052, NEW-E2E-003..005, NEW-QA-101..107, NEW-HO-001..030, NEW-UI-001..013, NEW-LIVE-001..003.
- Add columns: legacy_test_id, execution_class (FRESH_2.5/HISTORICAL_PROBE_2.3/BLOCKED/NOT_TESTED/SUPERSEDED), freshly_executed, execution_count, environments, source_release, superseded_by.
- Mark 7 legacy QA rows SUPERSEDED (QA-002/003/004/007/009/015/020), add 7 fresh replacements.
- Mark 42 probe PASS + 15 BLOCKED as historical.
- Expected corrected total ~588 rows, ~523 fresh cases.
- Mapping file `test-id-map-2.5.csv` with every old->new ID and change type.

## Remaining work
1. Run UX acceptance spec; fix selectors/mode issues; capture metrics.
2. Rebuild register with corrected classifications, mapping, summary; regenerate QA report/PDF numbers.
3. Build live route acceptance spec (5 bounded routes KGQ→CLT, CAN→ERS, CLT→KGQ, ERS→KTYM, SRR→PGT) against final deployed app; record network/results.
4. Physical/accessibility: no real devices/participants. Run emulated mobile/touch/slow network/large text/background-resume; provide manual checklist; do not claim human validation.
5. Re-run full tests after deadline fix: Vitest 200, E2E 23x3, QA 30 deployed, live gate 3.
6. Build, commit/push, wait for publication, verify bundle; run acceptance against deployed.
7. Update defect register (deadline defect, register/reporting defects), reports, QA PDF, evidence/source ZIPs, tag.
8. Final verdicts: hackathon, controlled beta, public release; explicit limits.

## Key evidence paths
- `qa/artifacts/planshift-2.5/` current evidence.
- `qa/build_register_2_5.py`, `qa/build_benchmark_2_5.py`, `qa/build_defects_2_5.py`.
- Existing QA report `docs/PLANSHIFT_2.5_QA_REPORT.md`.
- Live gate `qa/artifacts/planshift-2.5/live-gate-deployed-2.5.txt`.

## Final completion (13 Dec 2026)
- Deployed runtime commit ff5fc16, bundle assets/index-DsJHB0_I.js, health 200.
- Corrected register: 622 rows, 622 distinct IDs, 558 fresh, 42 historical, 15 blocked, 7 superseded, 0 not tested.
- QA-022 reconciled PASS by current title.
- Fixed arrival-chain deadline logic and editable fields; 6 new unit tests; 200/200.
- Fixed provider route segment mismatch filtering; 5 live route searches on deployed app.
- First-time Standard/Calm/One-Step flows all complete; D-037/D-038 remain open P3.
- 23 Chromium + 23 Firefox + 23 WebKit E2E pass; 23 deployed QA pass; 3 live Loko gates pass.
- Reports and PDF regenerated; source/evidence ZIPs created.
- Verdicts: hackathon PASS; controlled beta PASS with limits; public release NOT YET APPROVED pending device/accessibility validation and P3 fixes.
