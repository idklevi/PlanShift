# PlanShift 2.2 — Remediation and Release Evidence

Date: 12 December 2026  
Baseline audited source: `ebd147f`  
Baseline QA evidence commit: `bb5b1d2`  
Remediation source commit: `214545f`  
Application: <https://planshift-aswqea7c.manus.space>  
Production bundle: `assets/index-aD4cExir.js`

## 1. What changed

PlanShift 2.2 is a code remediation, not another audit report. It fixes the plan-integrity, horizon, reflow, route-manifest and search defects that could be fixed without an external railway key, GTFS feed, or physical-device testing.

The main changes are:

- **Atomic recovery before approval.** A transport alternative is built as a pure candidate plan, validated, diffed and stored as a draft proposal. The original activity status, dependencies, schedule and revision are untouched until the user selects “Use this plan”. Approval commits one atomic revision with compare-and-swap. Cancelling leaves IndexedDB unchanged.
- **Explicit day-horizon extension.** Early or late journeys show an inline boundary warning as soon as times are known. The user can extend the day start or end explicitly; the extension is a normal history revision. Input is preserved and the day is never silently widened.
- **Two-path train identity search.** “I know my train” accepts a number fragment, name, Malayalam name, Manglish alias or likely typo. “Find a train” accepts station or city names through an accessible combobox and checks route order. Multiple identities and ambiguous cities such as Kochi are shown, not silently chosen. Manual entry remains available offline.
- **Canonical station identity.** Curated aliases resolve Calicut/Kozhikode to CLT, Cannanore/Kannur to CAN, Ekm to ERS/ERN, and similar cases. Station codes are no longer required from the user.
- **Dated identity index.** The mandatory 36-service corpus and 154 route-stop identities are stored in `src/data/railCatalog.ts`, version `2026-12-12.1`, compiled from public eRail route pages. It is explicitly labelled as route identity, not a timetable.
- **JSON gateway deployment source.** `worker/transport-gateway.mjs` and `server/demo-server.mjs` are mounted through a production Docker image. `/api/*` is routed before the SPA fallback; unknown API paths return JSON 404, and an unconfigured provider returns JSON 503 instead of HTML.
- **Security headers in the server.** CSP with `script-src 'self'` and `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, minimal Permissions Policy, HSTS and nosniff are set by the container.
- **Route manifest parity.** `/journey/new` and `/help` are registered.
- **200% reflow.** Shrinkable grid tracks, `min-width: 0`, `max-width: 100%` and wrapping fixes were added. The final sweep covers 320, 360, 390, 412, 430, 768 and 1280 px with search results visible.

## 2. Defect-to-fix-to-test matrix

| Defect | Baseline finding | Fix | Regression evidence | Status |
| --- | --- | --- | --- | --- |
| D-001 | No train name or number search; station codes only | Two-path identity search, number/name/alias/typo/Malayalam lookup, route direction, progressive disclosure | `QA-003`, `QA-015`, `QA-017`, `tests/unit/railSearch.test.ts` | **Partial — production index still limited** |
| D-002 | Selecting an alternative mutated the plan before approval | Pure candidate staging, proposal diff, atomic commit with revision CAS, cancel leaves storage byte-identical | `QA-009`, `QA-022` | **Fixed** |
| D-003 | `/api/transport/*` returned SPA HTML | Container gateway and path-split routing; JSON capabilities, 404 and 503 contracts | `QA-007`, `QA-011`, gateway tests | **Fixed for gateway presence; live provider blocked by key** |
| D-004 | Early journey failed with a generic horizon error | Inline boundary warning and explicit extend start/end actions | `QA-004` | **Fixed** |
| D-005 | Manifest omitted `/journey/new` and `/help` | Manifest updated and parity test added | `QA-002`, `QA-020` | **Fixed** |
| D-006 | No CSP, frame, referrer or permissions policy on deployment | Server headers, container routing for all paths, live header assertions | `QA-011` | **Fixed and verified live** |
| D-007 | Station aliases were free text, not canonical | Curated alias index, accessible combobox, canonical code/name stored | `QA-015`, `QA-017`, search unit tests | **Partial — 72 coded stations, not a national provider index** |
| D-008 | No Kochi Metro, Water Metro or bus feeds | Capability matrix keeps modes manual-only; no invented schedule | `QA-007`, `QA-010` | **Blocked — no licensed GTFS feed** |
| D-009 | No background tracking outside the open app | Foreground check-ins, resume refresh and explicit no-background statement retained | Existing E2E check-in tests | **Blocked/partial — no backend scheduler or Web Push** |
| D-010 | Search had no empty or error state | No-match banners, provider-unavailable banner, manual fallback | `QA-003`, `QA-008` | **Fixed** |
| D-011 | 200% text zoom caused horizontal overflow | Grid/field shrink fixes and wrapping | `QA-018`, `QA-023`, E2E width tests | **Fixed** |

## 3. Test results

| Suite | Result | Notes |
| --- | --- | --- |
| Vitest | **151 passed** | Baseline 143; 8 new rail-search tests |
| Playwright E2E | **18 passed** | Baseline 18 preserved |
| QA audit suite | **23 passed live** | Baseline 21; QA-022 atomic cancel and QA-023 width sweep added; run against `https://planshift-aswqea7c.manus.space` |
| Gateway fixture tests | Included in 151 | AI and transport gateway contracts |
| Full 474-case register | **Not rerun** | Original register retained; production search/GTFS/device cases remain blocked |
| Original 237-query benchmark | **Not rerun** | No production identity index or provider key; only the mandatory 36-service corpus was tested |
| Screen reader / physical Android / iOS | **Not tested** | No device or participant available |
| Firefox / WebKit | **Not tested** | Chromium only in this environment |

The QA suite was run against the production-shaped Node server, not only the Vite preview, so the JSON API and security-header assertions exercise the same handler mounted in the container.

### Search metrics from the limited identity corpus

- Exact train-number top-1 resolution: **36/36** mandatory services.
- Mandatory identity coverage: **36/36** service numbers.
- Station records: **154** total, **72** with canonical codes; 82 intermediate stops are name-only route identities.
- Curated aliases: Calicut/Kozhikode/CLT/കോഴിക്കോട്; Kasaragod/Kasargod/KGQ; Cannanore/Kannur/CAN; Ekm/Ernakulam/ERS/ERN; Alwaye/Aluva/AWY; Trichur/Thrissur/TCR; Trivandrum/TVC; Alleppey/ALLP; Quilon/QLN; Palghat/PGT; Mangalore/Mangaluru/MAQ/MAJN; Chennai Central/MAS; Egmore/MS; Payyoli/PYOL; Vadakara/BDJ; Kanhangad/KZE.
- Alias/typo tests pass for malbar, mavli, parsuram, eranad, vande, jan shat.
- Ambiguous “Kochi” returns both ERS and ERN; ambiguous “chennai mail” returns multiple services.
- Reverse-direction request `CLT → KGQ` excludes 12602; forward `KGQ → CLT` includes it.

These are corpus metrics, not claims about the full Indian Railways network. No top-five national recall figure is reported because the production identity index is not present.

## 4. Deployment state

The Manus Webdev project is configured as a container deployment:

- `features.server: true`
- Dockerfile at repository root
- health path `/health`
- published routes: `/api/*` → server, `/health` → server, `/*` → server
- static output still built into the image
- `/api/transport/capabilities` returns 200 JSON with `transportEnabled: false` when no key exists
- transport lookups return 503 JSON with a safe manual-entry message
- unknown `/api/*` paths return 404 JSON

The provider key is not present. The deployment therefore **does not claim live railway data**. `RAILRADAR_API_KEY` must be added as a server-side environment secret; it must never be a `VITE_*` value.

Publication completed on revision `214545f`. Live verification on 12 December 2026 confirmed:

- `/api/transport/capabilities` → **200 JSON**, `transportEnabled: false` without a key
- `/api/transport/not-a-route` → **404 JSON**
- `/api/transport/journeys/search` → **503 JSON** with a safe manual-entry message
- `/health` → **200 JSON**
- `/` → **200 HTML**, bundle `assets/index-aD4cExir.js`
- CSP, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, Permissions Policy, HSTS and nosniff present on the live response
- `x-manus-proxy-mode: routed-server/1`, confirming server routing rather than the previous static fallback

The platform adds its analytics origins to `script-src` and `connect-src`; no `unsafe-eval` or wildcard script source is used.

## 5. External blockers

| Blocker | Owner action | Effect |
| --- | --- | --- |
| No `RAILRADAR_API_KEY` | Add as server-side secret, confirm provider terms/quota | Live train lookup remains disabled; identity/manual paths work |
| No production railway identity index | Obtain a licensed/versioned station and train index | Search corpus remains limited to 36 mandatory services |
| No Kochi GTFS/GTFS-RT feed | Obtain KMRL/operator/KSRTC feed and license | Metro, Water Metro and bus remain manual-only |
| No background scheduler/Web Push credentials | Configure backend scheduler and push service with consent | Closed-app check-ins remain unavailable and are labelled as such |
| No physical devices/screen readers/participants | Run the supplied usability and accessibility protocol | Screen-reader, Android, iOS and human comprehension remain unverified |
| eRail route pages have not had redistribution terms confirmed | Operator must verify terms before production use | Identity snapshot is a development aid, not a licensed production catalog |

## 6. Release verdict

**Conditional private demo. Not an unconditional public release.**

Plan-integrity, silent-mutation, horizon, route-manifest, reflow and JSON-fallback defects are closed. The app remains a working local-first planner with manual fallback. The release gates for live railway recovery, a production search index, real Kochi multimodal data, background notifications and human accessibility validation are still open.

Indicative rubric score: **66/100**, up from the baseline **52/100**. This is an engineering estimate, not a certified audit score. The score is capped by the missing provider key, production search corpus, GTFS feeds and device/screen-reader evidence.

## 7. Reproduction commands

```bash
cd /home/ubuntu/planshift
npm ci --legacy-peer-deps
npm run typecheck
npm test
npm run build
npm run test:e2e
PORT=4177 HOST=127.0.0.1 STATIC_DIR=dist node server/demo-server.mjs
QA_BASE_URL=http://127.0.0.1:4177 npx playwright test -c playwright.qa.config.ts
```

Key artifacts:

- `qa/artifacts/playwright-results.json`
- `qa/artifacts/text-zoom-width-sweep.json`
- `qa/artifacts/api-fallback.json`
- `qa/artifacts/live-api.json` (sanitized live status/header evidence)
- `qa/artifacts/security-headers.json`
- `qa/artifacts/preapproval-mutation.json`
- `qa/artifacts/search-capability.json`
- `qa/artifacts/screenshots/qa-003-train-identity-search.png`
- `qa/artifacts/screenshots/qa-004-early-journey-warning.png`
- `qa/baseline/audit-2.1.spec.ts` (original suite preserved)
