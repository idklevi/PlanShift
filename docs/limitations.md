# Limitations

This is an honest list of what PlanShift does not do, what was not tested, and where behaviour may surprise you. It is part of the deliverable, not fine print.

## Scheduling model

- **No splitting.** `canSplit` exists in the data model but the planner never splits an activity. D18 is not implemented.
- **No automatic map routing.** Locations are stored and shown, and structured journeys can assess walking, access and boarding buffers. The app never queries maps and never invents travel durations; an unknown transition is not claimed to be feasible.
- **No recurring routines.** A routine is a template you apply to a day; it does not repeat automatically.
- **No automatic rescheduling in the background.** Recovery runs only when you report a change or answer a check-in. Optional periodic background sync can show a best-effort reminder on supported browsers, but it cannot change a plan or guarantee an alarm.
- **No multi-day planning.** One plan per local date; a day's horizon is fixed when the plan is created.
- **Heuristic placement.** The planner is deterministic but greedy per activity with bounded candidate search (1,000 checks, 1.5 s per proposal). On very dense days it may report `partial` or `infeasible` even when a better packing exists. It will never return an invalid schedule.
- **No optimization across strategies.** Each strategy is computed independently; the score is a transparent weighted sum, not a global optimum.
- **No automatic completion.** Time passing never marks work complete. You record actual start/end yourself.
- **No guaranteed notifications or alarms.** A consented periodic background check-in is available only where the browser supports periodic sync; the browser controls timing. Use the `.ics` export for dependable calendar alerts.
- **Fixed appointments that cannot fit are shown as conflicts**, never moved to another day. If you want to move them, edit them explicitly.

## Data and sync

- **No accounts, cloud sync or multi-device merge.** Data lives in this browser profile only.
- **Storage can be evicted** by the browser or OS (especially under storage pressure or private browsing). Export JSON backups.
- **Memory fallback is temporary.** If IndexedDB cannot be opened, the app runs in a clearly labelled memory mode; everything is lost on reload.
- **Settings migration only.** Older settings are filled with new 2.0 preference defaults by schema parsing, and this is covered by an integration test. There is no general database-version migration beyond schema v1.
- **History is capped** at 50 revisions per plan; older snapshots are pruned.
- **Two tabs are not synchronised live.** The repository rejects stale commits, but the UI does not listen for changes from another tab; reload to see them.
- **Backup import limits:** 5 MB, validated with Zod, duplicate plan IDs rejected. Replacing data requires confirmation in the UI.
- **ICS import is bounded and lossy in edge cases:** only the first occurrence of an event with `EXDATE` is imported (with a warning); `SECONDLY`/`MINUTELY`/`HOURLY` recurrences are skipped; unknown TZIDs produce a warning and are treated as floating time; all-day events are not turned into activities. Re-importing an updated `.ics` into another calendar may create duplicates; PlanShift cannot control that.
- **ICS export** uses stable UIDs and `SEQUENCE`, but some calendars ignore updates.

## PWA and platforms

- **Tested only in Chromium (headless).** No Firefox, Safari, iOS or physical Android device testing. Do not claim verified physical installation.
- **Install prompt** depends on browser support and engagement heuristics; the app shows manual install instructions when the prompt is unavailable.
- **Service worker requires HTTPS** (or localhost). The public preview is served through an HTTPS tunnel.
- **Updates are prompt-based.** A new version waits for the user to tap "Reload"; there is no silent reload.
- **No push service.** Background reminders are limited to optional periodic sync on supported browsers; there is no server push and no closed-app guarantee.
- **Offline API calls fail** rather than returning cached HTML. A normalized transport result may be served from the bounded local cache and is labelled cached; AI is unavailable offline.
- **Bundle size** is about 931 KB raw / 273 KB gzip in one chunk. There is no route-level code splitting yet; first load on slow networks may be noticeable. Workbox precaches 21 entries (~1,132 KiB).
- **Browser storage persistence** (`navigator.storage.persist`) is not requested.

## AI

- **AI is optional and off by default.** It only interprets free text into a prefilled form; the deterministic planner still does the scheduling.
- **The Cloudflare Worker was not deployed.** No Cloudflare credentials were provided. The source is included, bundle-checked with esbuild, and exercised through the Node demo server, but not run under `wrangler dev` or deployed.
- **The public preview runs the Node demo server.** Its rate limiter is per process and file-backed; it resets if the process or file is removed. Cloudflare's per-isolate limiter is also approximate (each isolate has its own counter).
- **Provider availability, cost and quality are not guaranteed.** The default model name may not exist on your provider; set `AI_MODEL`.
- **Slow reasoning models may exceed the 20-second timeout**; the app falls back to manual entry with a clear message.
- **No streaming, no multi-turn conversation, no automatic retries.** One request per tap.
- **Consent denial is enforced in the UI**; there is no browser E2E test proving zero requests on denial, although the gateway refuses calls when AI is disabled.
- **Prompt injection is mitigated but not eliminated.** The model output is schema-validated and IDs are checked, but a manipulated summary could still mislead; the user must review every field and approve the plan.
- **No AI access to transport facts.** AI still only interprets free text. Rail facts come from the separate transport gateway or manual entry; weather and maps are not integrated.

## Accessibility and UX

- **Automated accessibility checks, not a formal audit.** Playwright + axe scans Today, Recovery, Review, Settings and the manual Journey Planner with WCAG 2.0/2.1/2.2 A/AA tags and reports no serious or critical violations. No screen-reader session, disabled-user study or manual WCAG conformance audit has been completed.
- **Keyboard and zoom are covered by implementation and layout tests, not a full manual journey.** Focus moves to main on route change, dialogs trap focus and Escape closes them, and layouts are checked at 320, 390, 430, 768 and 1280 px. 200% text zoom and all browser/OS combinations are not exhaustively tested.
- **Calm mode is a visual and information-reduction option.** It is not a clinical intervention and has not been evaluated for anxiety, attention or fatigue.
- **One-Step is a route, not a separate saved experience.** It always opens on the current step and does not keep its own plan or history.
- **Unknown values stay unknown.** When a duration or return time is missing, PlanShift shows conditional guidance rather than producing a complete schedule. A person who wants an exact new plan must supply the missing value.
- **The offline phrase checker is deliberately small.** It recognises a limited set of English phrases and returns nothing for anything else. It is not a general natural-language system.
- **AI help requires a configured gateway.** When the gateway is absent or offline, the AI option is unavailable; the manual and offline paths still work.
- **English-only UI** in this build.
- **12-hour clock** is a setting; default is 24-hour.

## Proactive check-ins and transport (2.1)

- **Live railway lookup is not configured on the deployed site.** The container gateway is implemented, but no `RAILRADAR_API_KEY` was provided. The UI says live lookup is unavailable; manual entry and official links work.
- **The transport gateway is fixture-tested, not credential-tested.** Schedule, live-status, segment, date, rate-limit and failure paths are tested against deterministic mocks. No real RailRadar response was exercised in this environment.
- **The gateway is server-mounted, not a static fallback.** `worker/transport-gateway.mjs` and `server/demo-server.mjs` are part of the container image, and `/api/*` is routed before the SPA fallback. Without a key it returns explicit JSON 503 responses.
- **RailRadar is not an official Indian Railways API.** It is an independent aggregator; reservation data is not authoritative. Verify travel with NTES/IRCTC and at the station.
- **No booking, fare payment, PNR enrichment or seat availability.** The app records a PNR if you enter one but does not query it.
- **No live Kochi transit feed.** Official static Kochi Metro and Water Metro timetables are integrated with attribution. Metro results are frequency-derived because exact 2026 trip times are not published; the GTFS service dates are stale and labelled. KSRTC and private buses remain manual-only.
- **No background train tracking.** Status refreshes only while the app is open or resumed and a provider is configured. Optional periodic check-ins cover saved activities, not train positions.
- **No automatic fleet-wide event ingestion.** The adapter normalizes cancellations, diversions, reschedules and skipped stations when returned for the requested service; there is no independent live test of every provider event shape.
- **No ticket or platform guarantees.** A platform or expected time is displayed only when supplied; it can change.
- **Cached data can become stale.** Cached provider results are explicitly labelled and should be refreshed before acting.
- **No two-tab live check-in sync.** A check-in in one tab is persisted, but another open tab does not update until reload/revision.
- **Reduced check-ins is a frequency preference, not a guarantee.** Urgent transport or fixed-commitment prompts can still appear; the preference does not suppress safety-relevant information.
- **Only one visible check-in is a UI rule.** The attention engine may compute several candidates internally; Today deliberately shows the highest-priority one.

## Operations

- The demo server has no TLS of its own; it is meant to sit behind a TLS terminator. Do not expose it directly on the public internet over HTTP.
- No structured logging, metrics or error reporting service is configured. The gateway logs nothing about user text; provider errors are returned as generic codes.
- No CI pipeline is included; commands are documented in the README. The 2.0/2.1 evidence was produced by running the commands locally in this sandbox.
