# Architecture

PlanShift is a static single-page React app with a deterministic TypeScript domain core, an IndexedDB persistence layer, and an optional server-side AI gateway. There is no application server in the P0 path: once the app shell is cached, planning, recovery and history work entirely offline.

## Layers

```
screens / components  ── React 19, mobile-first UI, accessible dialogs and toasts
        │
app store             ── PlanShiftStore (useSyncExternalStore), router, PWA registration
        │
data repository       ── transactions, optimistic revision checks, undo/restore, backups
        │
domain core           ── pure functions: schemas, time, planner, validator, revisions
        │
Dexie / IndexedDB     ── plans, revisions, disruptions, drafts, routines, settings, evidence
```

The domain layer has no React, DOM or database imports. It receives an explicit `now` and an ID generator, which makes every test deterministic. The only exception is the planner's wall-clock budget guard, which uses `Date.now()` to stop long searches; the budget is also bounded by a fixed number of candidate checks.

## Domain model

- **Plan** — one local day: `localDate`, IANA `timeZone`, `horizon` (start/end epoch ms), revision, activities, resources, preferences.
- **Activity** — title, category, priority (`essential`/`important`/`optional`), flexibility (`fixed`/`flexible`), status (`planned`/`in-progress`/`completed`/`cancelled`/`skipped`/`deferred`), scheduled interval, duration and remaining minutes, earliest start, deadline, allowed windows, buffers, dependencies, resources, alternatives, location, actual start/end, blocks, source.
- **Resource** — name, availability, optional `unavailableUntil`, user-defined alternatives (names).
- **Disruption** — kind, affected activity IDs, optional delay, new times, resource, new activity, capacity end, free text, base revision, source (`manual`/`ai`), occurred-at.
- **Proposal** — a candidate plan plus change rows, score breakdown, unresolved items, hard violations, strategy, validity window and signature.
- **Revision** — immutable before/after snapshots with kind (`create`/`edit`/`recovery`/`undo`/`restore`), revision number, summary, disruption/proposal IDs.

All persisted and AI-returned data is validated with strict Zod schemas (`src/domain/schemas.ts`). IDs are random UUIDs in production and counters in tests. Times are epoch milliseconds; intervals are half-open; durations are integer minutes.

## Time handling

Luxon converts wall-clock times to instants. `wallToEpoch` detects nonexistent times (spring-forward gap) and ambiguous times (fall-back overlap) and reports them instead of silently shifting; the UI asks the user to confirm or fix them. A plan's day is bounded by its horizon, and the validator rejects activities outside it, including activities that would cross midnight.

## Planner

`computeRecovery` runs once per strategy:

1. **Validate the disruption** against the base plan and revision.
2. **Clone and apply** the report (`applyDisruption`): mark missed/cancelled, shift or extend times, add a new fixed commitment, mark a resource unavailable, set a capacity end, change status, etc.
3. **Release** movable activities: flexible, unlocked, not fixed and not in progress (an in-progress activity is released only for overrun/interruption reports). Fixed, locked, completed and in-progress work stays reserved with its buffers.
4. **Place** released activities in topological dependency order using strategy-specific ordering:
   - `familiar` — original start times first, minimal churn;
   - `protect` — essential work and deadlines first;
   - `lighter` — fewer optional items, earlier finishes.
5. **Candidates**: gap starts, the original start, align-up after busy blocks, and the latest start that still meets the deadline, snapped to a 5-minute grid. Each candidate is checked for horizon/capacity end, minimum duration, earliest start, deadline, allowed windows, resources and overlap. Durations include the remaining duration and, if `canShorten`, a few shorter options down to the minimum.
6. **Resources**: if a required resource is unavailable, a user-approved alternative (`source: 'user'`) with available resources is applied. Suggestions are never applied automatically.
7. **Unresolved items** are recorded with a reason and user-facing options instead of being forced into invalid slots: `fixed_conflict`, `deadline_impossible`, `resource_unavailable`, `dependency_blocked`, `capacity_exceeded`, `travel_time_unknown`, `no_valid_window`, `duration_too_long`, `user_deferred`, `activity_missing`.
8. **Rank** candidates deterministically (changes, priority violations, unresolved items, finish time, strategy-specific weights), deduplicate identical signatures, and return up to the configured number of options with plain-language explanations.

Budgets: at most 1,000 placement checks per candidate and a 1,500 ms wall-clock deadline per proposal; if the budget is exhausted the result is marked partial rather than pretending to be complete. A 100-activity scenario is tested to finish under 1.5 s.

## Independent validation

`validateCandidate(base, disruption, candidate, now)` re-checks the proposed plan without trusting the planner:

- same plan ID, date, time zone and horizon;
- no activity removed (only a new activity from a `new-commitment` report may be added);
- completed work is byte-for-byte immutable (status, actual times, remaining minutes);
- in-progress work stays anchored unless the report is overrun/interrupted;
- fixed/locked work is unchanged unless it is the explicit target of the report;
- intervals are within the horizon, at least the minimum duration and not in the past (in-progress/interrupted exempt);
- remaining-minute accounting, deadlines, allowed windows, resource availability, no overlaps, dependency order.

A candidate that fails becomes `infeasible` and cannot be committed. The repository repeats the same validation before writing, so a tampered or stale proposal is rejected.

## Persistence and revisions

`Repository` wraps a `DataStore` transaction. Two implementations exist:

- `DexieStore` — real IndexedDB tables with a single read-write transaction per operation;
- `MemoryStore` — an explicitly temporary fallback when IndexedDB cannot be opened (the UI labels it). It snapshots and restores data on failure and serializes transactions.

Writes use read-modify-write inside the transaction. Commits check the proposal's base revision (optimistic concurrency), reject expired proposals (5-minute grace after `validUntil`), re-run `validateCandidate`, then write the plan, a revision snapshot, the disruption, and delete the recovery draft. Undo restores the latest revision's `before` as a *new* revision and is blocked if new completions would be lost or the last action was already an undo. Restore applies an explicitly chosen snapshot after confirmation. History is pruned to 50 revisions per plan.

## PWA and offline

Vite + `vite-plugin-pwa` generate a Workbox service worker in `prompt` mode. All build assets, the manifest and icons are precached; navigation falls back to `index.html` with `/api/` excluded. There is no runtime caching of API responses. The app registers the service worker after load, shows an offline-ready state, and offers an update banner instead of silently reloading. The manifest is standalone, portrait, with maskable icons; install help is provided for Android/Chromium and iOS Safari.

## AI flow and trust boundary

1. The user writes a report, selects activities, and taps **Interpret with AI**.
2. A consent sheet explains exactly what is sent: the report text, the selected and nearby activities (IDs, titles, times, durations, fixed flag, priority, resource IDs), resources and the current time/zone — never the whole database, history or settings.
3. `buildProjection` limits the payload (50 activities, 30 resources, 2,000 characters). The client sends one POST to `/api/interpret` with a 20-second abort and no retry.
4. The gateway (Worker or demo server) validates the body, checks the demo code and limits, calls the provider with a JSON-only prompt and `max_completion_tokens`, validates the model output, checks that all IDs are known, and overwrites `requestId`/`baseRevision` with the request values.
5. The result only prefills the manual form ("I understood this as…"). The user can correct every field. The deterministic planner still produces the actual options, and the validator still guards the commit.

Provider keys exist only in Worker secrets or the demo server's environment. They are never bundled, stored in IndexedDB, put in URLs or logged.

## Module map

| Path | Responsibility |
| --- | --- |
| `src/domain/schemas.ts` | Zod schemas, limits, defaults, labels, inferred types |
| `src/domain/time.ts` | Luxon wall-clock conversion, DST problems, gaps/merges, formatting |
| `src/domain/dependencies.ts` | cycle detection, topological order, transitive dependents |
| `src/domain/planner.ts` | release/reserve, strategies, placement, scoring, unresolved reasons |
| `src/domain/validate.ts` | structure checks, conflicts, independent candidate validation |
| `src/domain/disruptions.ts` | report validation and application |
| `src/domain/diff.ts`, `rank.ts`, `explain.ts` | change rows, scoring, plain-language explanations |
| `src/domain/interpret.ts` | small deterministic offline phrase checker; returns nothing rather than guessing |
| `src/domain/guidance.ts` | conditional guidance when a duration or resource return time is unknown |
| `src/domain/revisions.ts`, `routines.ts`, `factory.ts` | undo/restore snapshots, routine templates, new entities |
| `src/data/db.ts`, `store.ts`, `repository.ts`, `seed.ts` | persistence, transactions, backups, synthetic fixtures |
| `src/integrations/calendar.ts` | RFC 5545 export, bounded ical.js import |
| `src/integrations/ai.ts` | capability check, projection, bounded interpret call |
| `src/app/store.tsx` | application state, actions, error reporting |
| `src/hooks/usePlanNow.ts` | real clock, or the fixed simulated clock of an example plan |
| `src/app/pwa.ts` | service-worker registration and update control |
| `worker/gateway.mjs` | shared AI gateway (validation, prompt, limits, provider call) |
| `worker/index.ts` | Cloudflare Worker routing and per-isolate limiter |
| `server/demo-server.mjs` | static hosting + the same API for local/demo use |

## PlanShift 2.0 experience layer

The recovery engine is unchanged in its trust model. The experience layer adds:

- **Preferences** for `experience` (`standard` | `advanced`), `calmMode`, `progressVisible` and `colorIntensity`. Older stored settings are parsed through the Zod defaults on `init`, so no destructive migration is needed.
- **Guided recovery** in `screens/Recovery.tsx`: a situation step, a details step that only renders relevant fields, duration presets, “I don’t know yet”, a deterministic offline parser, and optional AI/voice gated by preference, consent and capability.
- **Recovery drafts** stored in the existing `drafts` table under `recovery:<planId>`, with `baseRevision` and `savedAt`. A draft from a different revision is shown as out of date and is rechecked rather than applied.
- **Single-plan review** in `screens/Review.tsx`: one recommendation, protected “Stays unchanged” rows, concrete change rows (including `extend`), unresolved activities, and alternatives inside “Show other options”.
- **One-Step** in `screens/Focus.tsx`: context-aware primary action, expected finish as a time (never a countdown), an after-this preview, and secondary recovery actions.
- **Calm mode** as document-level data attributes (`data-calm`, `data-color`) that remove decoration, animation, dots and progress, and soften borders and shadows. The layout and information hierarchy do not change.
- **Example clock** (`Plan.demoNow`, `Plan.demoScenario`): `nowForPlan` and `usePlanNow` use the simulated time for recovery, status changes and screens. Proposal expiry is skipped for synthetic plans.
- **Stability pre-pass** in the planner: an activity whose original interval still validates keeps that interval before the placement loop runs. This prevents cosmetic movement of lunch, fixed meetings and other unaffected work.
- **Uncertainty**: `durationUnknown` and `availabilityUnknown` are stored on the disruption. Guidance names at-risk commitments without inventing an end or return time; resource-dependent work becomes `resource_unknown`.

The navigation shell removes the bottom bar on Recovery, Review and One-Step, moves focus to `main` on route changes, and provides a skip link. Styles for the new surfaces and calm mode live in `src/styles/planshift2.css`, loaded after the existing neo-brutalist component styles.

## PlanShift 2.1 proactive and transport layer

### Attention is derived, not stored as status

`src/domain/attention.ts` is a pure projection over the plan, preferences, check-in history and a supplied `now`. It produces ranked candidates for starting, overdue, fixed-commitment and transport situations. A candidate carries a stable key, the activity, the allowed responses and the reason it is due.

The visible check-in is selected by priority and deduplicated by key. A response is persisted on the activity, so re-evaluation on focus or revision does not repeat a question that was already answered, dismissed or snoozed. The engine never writes `completed`, `missed` or a new start time from the clock. Those changes still require a response or an approved recovery revision.

Today re-evaluates attention on mount, visibility/focus, date rollover, plan revision changes and successful transport refresh. The architecture deliberately uses events rather than a background scheduler; push notifications are not part of 2.1.

### Transport is optional data on the existing activity

`Activity.transport` is an optional structured object, and `Activity.checkin` is optional response history. All 2.0 records remain valid because the new fields have defaults or are absent. A journey is still an activity: it participates in the timeline, dependencies, planner, validator, revisions and backup format.

`src/domain/transport.ts` keeps date and time rules independent of React:

- `serviceStartDate` identifies when the service began, not necessarily where the user boards.
- Segment checks verify that the requested boarding and destination stops belong to the provider route and are in the right order.
- Catchability combines the current instant, departure and boarding buffer.
- Expected and actual times are separate from scheduled times; freshness is explicit.
- Downstream risk is a warning until a recovery revision is approved.
- Alternative ranking only orders returned candidates; it never synthesizes one.

`TransportDetails.provenance` distinguishes manual, live-provider, cached-provider and synthetic records. The UI renders that provenance rather than inferring “live” from the presence of a time.

### Gateway boundary

The client calls same-origin routes only. `worker/transport-gateway.mjs` is a normalized facade over one configured adapter. It owns method and input validation, origin checks, body limits, per-IP/daily limits, cache and in-flight deduplication. `worker/providers/railradar.mjs` owns provider authentication and field normalization. The provider key is read from the runtime environment and never enters a response, log or client bundle.

The gateway does not expose arbitrary upstream paths, so it cannot be used as an unrestricted paid proxy. When no key is configured, it returns `provider_not_configured`; the client then presents a manual-entry state instead of pretending a search ran.

The same handler is mounted by `worker/index.ts` and `server/demo-server.mjs`. Static hosting cannot execute either one, which is why the current deployed PWA shows the unavailable state.

### Recovery and validation

Transport recovery reuses the 2.0 deterministic path rather than adding a second scheduler. A missed-train replacement is a candidate revision with a locked fixed travel activity. The independent validator still checks overlaps, fixed/protected commitments, dependencies, resources, horizon and stale revisions. A provider result is evidence for a candidate, not permission to bypass those checks.

Cross-day arrivals are represented as real epoch instants. The planner keeps them explicit; it does not truncate them into the current day. If an arrival or connection cannot be resolved, it remains unresolved and is described that way.

### Module additions

| Module | Responsibility |
| --- | --- |
| `src/domain/attention.ts` | derived prompts, priority, deduplication, snooze/dismiss and reduced-check-in behaviour |
| `src/domain/transport.ts` | service-date, segment, catchability, downstream-impact and alternative-ranking rules |
| `src/components/CheckinCard.tsx` | single prioritized check-in and optional live refresh |
| `src/components/TransportRecoveryPanel.tsx` | real-alternative search and replacement approval |
| `src/screens/JourneyPlanner.tsx` | structured/manual journey entry and downstream linking |
| `src/integrations/transport.ts` | capability detection, timeout, bounded cache and manual fallback |
| `worker/transport-gateway.mjs` | secure normalized routes, limits, caching and safe errors |
| `worker/providers/railradar.mjs` | server-only RailRadar authentication and normalization |
| `tests/unit/transport.test.ts` | pure attention and transport rules |
| `tests/gateway/transport-gateway.test.mjs` | endpoint, adapter and failure fixtures |

## PlanShift 2.3 provider, official transit and background layer

The railway identity boundary has two sources. A dated local catalog (`src/data/railCatalog.ts`) supplies deterministic number, name, alias, typo and route-direction matching. When a server-side provider key exists, `/api/transport/trains/search` returns additional identities from RailRadar; the client hydrates a schedule only after the user selects one. A five-digit query is treated as an exact identity, so an unknown number produces no result rather than a fuzzy substitute. Provider routes and running status remain optional and are never inferred from the local catalog.

Kochi transit is data-driven, not hardcoded in components. `data/transit/kochi-metro.json` records the official 25-station order, GTFS provenance, dated headways and stale-feed disclosure. `data/transit/water-metro.json` records directed route schedules. `src/domain/transit.ts` performs direction-aware search, ticket/source labels and buffer assessment. Unknown transfer times stay unknown. KSRTC, private and feeder buses remain manual until a current licensed feed exists.

Background check-ins use a separate consent boundary. Settings requests notification permission and periodic-sync registration only on supported browsers. A bounded snapshot in the Cache API contains at most eight upcoming activity titles and times; notes and bookings are excluded. `public/background-checkins.js` is imported into the Workbox service worker and handles due reminders and notification clicks. If any capability or permission is missing, the UI reports the limitation and stays foreground-only.

The service worker remains prompt-based and never claims a guaranteed closed-app alarm. Atomic recovery, IndexedDB persistence and revision compare-and-swap are unchanged.
