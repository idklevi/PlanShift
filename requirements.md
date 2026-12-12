# PlanShift — Product Requirements

PlanShift is an offline-first, installable PWA that helps a person recover their day when plans change. It also records and assesses rail, metro, water-metro and bus journeys without inventing live data.

## Core requirements (P0 — implemented and tested)

1. **Plan activities** with a title, fixed start time, and duration; keep a day of them in a local routine.
2. **Mark a disruption** with the actual current time and the remaining capacity of the day.
3. **Recover the day** using three deterministic strategies (protect what matters, compress or shift what can move, and drop or defer the rest), producing a concrete, reviewable recovery proposal.
4. **Validate every proposal independently** before it is shown — no overlap, no impossible durations, no silent changes.
5. **Review and apply** the proposal explicitly; nothing changes until the user confirms. Applied changes keep a revision history and can be undone.
6. **Work fully offline** after first load: local IndexedDB storage, a service worker, and no network dependency for any P0 flow.
7. **Be installable** as a PWA with a manifest, icons, and a standalone display mode.
8. **Import and export** plans via ICS files.
9. **Keep data on the device**: no accounts, no telemetry, no secrets in URLs, storage, or logs.

## Transport and search requirements (2.4)

- Natural-language descriptions can be interpreted into a journey intent. Ambiguous or identity-only text must not silently select a service or station pair.
- Railway identity search covers the curated 36-service catalogue and, on explicit request, a lazily loaded national identity index.
- The national index is a CC0 historical identity/route snapshot. It is never presented as current operation, timetable, availability or booking.
- Loko is a keyless browser-direct provider. Calls are explicit, user initiated and rate-limited client-side. No server proxy, polling, scraping, mirroring or simulated-browser workaround is permitted.
- RailRadar remains a server-side provider adapter for environments that supply a server secret.
- Kochi Metro and Kochi Water Metro results preserve operator, source, retrieval date, schedule version, service reference, exact-versus-frequency-derived status and staleness.
- Multimodal assessment reports feasible, tight, unknown or infeasible buffers. Unknown transitions are not treated as zero.
- Journey creation and recovery persist the same provenance fields. Frequency windows remain windows and are never rewritten as exact times.
- Reverse-direction metro searches must produce the correct absolute travel time and ordered stops.

## P1 / P2 capabilities

- Optional AI-assisted suggestions through a server gateway that is disabled by default and requires explicit configuration. The app remains usable without it.
- Routines, history, settings (text scale, reduced motion), install help, and a privacy screen.
- Optional, consented periodic background check-ins on browsers that support periodic sync. This is best effort and cannot guarantee an alarm.

## Not implemented

- Cloud sync, multi-device accounts, and real-time collaboration.
- Guaranteed background tracking, push alarms or fleet-wide disruption ingestion.
- Current KSRTC, private-bus or feeder-bus feeds.
- Booking, payment, seat availability or authoritative PNR enrichment.
- Human screen-reader, physical-device or participant-based accessibility testing.

## Acceptance evidence

The 2.4 release passes 171 Vitest tests across 13 files, 20 Chromium E2E tests, 40 Firefox/WebKit cross-browser E2E tests, 27 local QA tests, and the frozen 237-query benchmark plus 30 holdout queries. Typecheck and production build pass. Evidence is recorded under `qa/artifacts/planshift-2.4/`.
