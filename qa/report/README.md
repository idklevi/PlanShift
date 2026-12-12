# PlanShift 2.1 QA Audit Archive

This archive contains the independent QA audit of PlanShift 2.1 at <https://planshift-aswqea7c.manus.space>, commit `ebd147f`, bundle `index-DPMqeU4T.js`. The audit was performed on 12 December 2026, 20:12–20:24 IST.

Start with **Executive_Summary.md** or **PlanShift_QA_Audit.pdf**. The machine-readable registers are the source of truth for counts.

## Contents

| Path | What it is |
|---|---|
| `Executive_Summary.md` | Findings, counts, score and release verdicts |
| `PlanShift_QA_Audit.pdf` | Standalone print-ready report |
| `Regression_Test_Report.md` | Environment, suites, 21 QA cases, local/live results |
| `Indian_Railways_Test_Report.md` | 30 train identities, 25 routes, provider and booking boundaries |
| `Search_Benchmark_Report.md` | 237-case benchmark and why accuracy is not measurable |
| `Kochi_Transport_Report.md` | Metro, Water Metro, bus and multimodal status |
| `Cognitive_Accessibility_Report.md` | Axe, keyboard, text zoom, cognitive features |
| `Security_Privacy_Report.md` | Headers, local data, provider/AI boundaries |
| `Performance_Reliability_Report.md` | Load metrics, offline, recovery and background limits |
| `Remediation_Roadmap.md` | Phased fixes with acceptance gates |
| `Release_Readiness.md` | Demo/beta/public verdicts |
| `Defect_Register.csv` | 11 defects with reproduction, evidence, root cause and fix |
| `Test_Case_Register.csv` | 474 unique cases with status and evidence |
| `Search_Benchmark.csv` | 237 search cases |
| `Southern_Railway_Probes.csv` | 30 identities + 25 routes |
| `Requirements_Traceability.csv` | 25 requirements mapped to tests and gaps |
| `Provider_Capability_Matrix.csv` | Rail, official, Kochi, bus and map providers |
| `Test_Results.json` | Machine-readable run summary |
| `Automated_Tests/` | QA Playwright suite, config, inventory and generators |
| `Evidence/` | Raw JSON, logs, JUnit XML, Playwright results |
| `Screenshots/` | Defect and flow screenshots |
| `Recordings/` | Playwright traces where retained |

## Counts

- **474** registered cases: **181 PASS**, **1 FAIL**, **267 NOT IMPLEMENTED**, **25 BLOCKED**.
- **182** unique automated cases (143 Vitest, 18 E2E, 21 QA); **203** executions because the 21 QA cases ran locally and live.
- **11** defects: 3 P1, 7 P2, 1 P3.
- **0** live provider calls; **17** fixture-only gateway tests.

## Reproduce

```bash
cd /home/ubuntu/planshift
QA_BASE_URL=http://127.0.0.1:4176 npx playwright test --config=playwright.qa.config.ts
QA_BASE_URL=https://planshift-aswqea7c.manus.space npx playwright test --config=playwright.qa.config.ts
python3 qa/build_benchmark.py
python3 qa/build_probes.py
python3 qa/build_register.py
python3 qa/build_defects.py
```

The live run requires network access. The local run requires the production preview on port 4176. QA-018 is expected to fail on live until D-011 is fixed; it documents a real defect, not a test-environment mistake.

## Integrity note

No production source, user data or deployment configuration was modified. QA files are additive under `qa/` and `tests/qa/`. Mocked provider responses are labeled as fixtures. No result in this archive claims a live RailRadar, IRCTC, Kochi Metro, Water Metro or bus integration.
