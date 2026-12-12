# PlanShift 2.5 implementation progress

## Current base
- 2.4 tag/commit `563be3ab7c7ecb0e86607cf7473232f3e31ee176`
- Deployed 2.4: https://planshift-aswqea7c.manus.space
- 2.5 brief: `/home/ubuntu/upload/pasted_content.txt`

## Implemented
- `src/integrations/transport.ts`: timetable/cache provenance (`sourceUpdatedAt`, `cacheAgeMs`, `expiresAt`, `quality`, `uncertainty`), service-origin confirmation and segment-aware live status.
- `src/integrations/loko.ts`: runtime response validation, cache provenance retained, boarding-date/service-origin date correction, route-level live status adapted to the saved segment. Dated timetable is never labelled live.
- `src/integrations/providerManager.ts`: shared capability-aware RailRadar/Loko facade for train identity, station search, dated journey search, replacement search, schedule retrieval, running status, capabilities, fallback, attribution and freshness. A successful Loko result is not degraded merely because RailRadar has no key; `degraded` means a configured RailRadar fell back to Loko.
- `src/domain/railCandidates.ts`: independent four-outcome validator (feasible, conditional, uncertain, infeasible) covering identity, station order, service date, departure evidence, access/walk/buffer, cancellation/diversion, missed original, arrival deadline, transfers, tickets and freshness.
- `src/screens/JourneyPlanner.tsx`: manager-backed identity/dated schedule search; fresh Loko results no longer claim to be saved or non-live.
- `src/components/TransportRecoveryPanel.tsx`: Loko-backed missed-train recovery without reconstructing the journey; one recommended replacement plus alternatives, feasibility and downstream impact, explicit approval and Undo.
- `src/components/CheckinCard.tsx`: production live-status action, scheduled/expected/actual times, delay, last/next station, source and retrieval timestamps, freshness, provider and explicit boarding uncertainty.
- `src/domain/attention.ts`: proactive boarding question with all five choices; delayed-train choices for waiting, travelling, aboard, unable to catch and unknown delay.
- `src/domain/transit.ts`: multimodal transfer/recovery assessment; unknown transfer duration is not zero; frequency windows and completed legs preserved.
- `src/app/store.tsx`, `schemas.ts`: atomic staging/approval, cached provenance and live-status metadata persistence.

## Verification completed locally
- Vitest: 194/194 passed (`qa/artifacts/planshift-2.5/vitest-final-2.5.txt`).
- Chromium E2E: 23/23; Firefox: 23/23; WebKit: 23/23.
- Local QA: 27 passed, 3 skipped live-only cases.
- Search benchmark: 237/237 plus 30/30 holdout from the same machine-readable CSV/JSON.
- UI silent selection: 13 ambiguous railway queries, 0 wrong selections.
- Live Loko gate on local preview: 3/3 (dated search/save, missed recovery/approval/Undo, live status).
- Frozen 2.4 evidence restored from Git and kept separate from 2.5 evidence.

## Remaining release steps
- Commit and publish through the authorized Webdev project.
- Re-run the live Loko gate against the deployed URL.
- Capture deployed bundle/header/health evidence, final register, defect register and QA PDF.
- Tag `planshift-2.5` and verify the public URL.

## Constraints
- Loko is browser-direct only, user-initiated, no proxy/polling/bulk requests.
- Never present a dated timetable as live tracking.
- Never treat train-wide location as proof of boarding at the user's station.
- RailRadar remains an optional configured provider; its missing key is not an internal blocker for operations Loko can verify.
