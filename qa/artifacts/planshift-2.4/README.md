# PlanShift 2.4 QA evidence index

This directory contains the sanitized evidence for the 2.4 release. The formal narrative is `docs/planshift-2.4-qa-report.md`; the PDF is `qa/report/PlanShift_2.4_QA_Report.pdf`.

| Artifact | Purpose |
| --- | --- |
| `vitest-run-2.4.txt` | 171 Vitest tests across 13 files |
| `local-qa-run-2.4.txt` | 27 local QA cases |
| `cross-browser-run-2.4.txt` | 60 E2E executions: 20 Chromium, 20 Firefox, 20 WebKit |
| `search-benchmark-2.4.csv` | Per-query frozen benchmark results |
| `search-benchmark-2.4-summary.json` | 237/237 summary and measured silent selection |
| `search-holdout-2.4.csv` | Per-query independent holdout results |
| `search-holdout-2.4-summary.json` | 30/30 summary |
| `ui-silent-selection.json` | Actual production-UI measurement, 6 cases, 0 wrong |
| `loko-live-integration.json` | One bounded browser-direct dated search |
| `loko-live-route.png` | Screenshot of the selected Loko service |
| `planshift-2.4-schedule.json` | Sanitized Loko schedule evidence |
| `planshift-2.4-status.json` | Sanitized Loko status evidence |
| `national-index-ui.json` | Lazy-load and nationwide search evidence |
| `national-index-ui.png` | National search screenshot |
| `railway-index-quality.json` | Index counts, coverage and integrity |
| `transit-provenance.json` | Reverse metro provenance fields |
| `transit-provenance.png` | Provenance screenshot |
| `performance-2.4.json` | Bundle, gzip, precache and lazy-index sizes |
| `build-2.4.txt` | Production build log |
| `defect-register-2.4.csv` | 20-entry defect register |
| `requirements-traceability-2.4.csv` | 31 traced requirements |
| `provider-capability-matrix-2.4.csv` | Provider and licence matrix |
| `test-register-summary-2.4.json` | Suite execution summary |

## Reproduction

```bash
cd /home/ubuntu/planshift
npm ci --legacy-peer-deps
npm run typecheck
npm test
npm run build
CROSS_BROWSER=1 npm run test:e2e
PORT=4176 npm run demo:serve
QA_BASE_URL=http://127.0.0.1:4176 npx playwright test -c playwright.qa.config.ts
npx vitest run tests/qa/benchmark-2.4.test.ts
```

The QA server must be running before the local QA command. The Loko live test makes one user-initiated browser request. Do not convert it into a polling or bulk test.

## Sanitization

Provider evidence contains public endpoints, service numbers and normalized response fields. It contains no credentials, cookies, personal data, PNRs or private account identifiers. No server proxy received a Loko request.
