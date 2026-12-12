# PlanShift — Product Requirements

PlanShift is an offline-first, installable PWA that helps a person recover their day when plans change. It is built from the master implementation prompt at `docs/`-level detail; this file is the product summary the hosting workflow requires at the project root.

## Core requirements (P0 — all implemented and tested)

1. **Plan activities** with a title, fixed start time, and duration; keep a day of them in a local routine.
2. **Mark a disruption** with the actual current time and the remaining capacity of the day.
3. **Recover the day** using three deterministic strategies (protect what matters, compress or shift what can move, and drop or defer the rest), producing a concrete, reviewable recovery proposal.
4. **Validate every proposal independently** before it is shown — no overlap, no impossible durations, no silent changes.
5. **Review and apply** the proposal explicitly; nothing changes until the user confirms. Applied changes keep a revision history and can be undone.
6. **Work fully offline** after first load: local IndexedDB storage, a service worker, and no network dependency for any P0 flow.
7. **Be installable** as a PWA with a manifest, icons, and a standalone display mode.
8. **Import and export** plans via ICS files.
9. **Keep data on the device**: no accounts, no telemetry, no secrets in URLs, storage, or logs.

## P1 / P2 (implemented where marked)

- Optional AI-assisted suggestions through an **optional** gateway (`worker/`) that is disabled by default, requires explicit configuration and a demo code, and never receives data unless the user asks. The published static site does not run the gateway, so AI is shown as unavailable there; manual recovery is unaffected.
- Routines, history, settings (text scale, reduced motion), install help, and a privacy screen.

## Explicitly not implemented

- Cloud sync, multi-device accounts, and real-time collaboration.
- Notifications/reminders beyond in-app cues.
- Any hosted AI endpoint: the static publication has no server, so the AI gateway is a self-hosted option only.

## Acceptance evidence

93 Vitest tests and 6 Playwright E2E tests pass against the production build, plus typecheck and build; see `docs/evidence.md` for the recorded matrix (D01–D45) and `docs/validation.md` for the validator rules.
