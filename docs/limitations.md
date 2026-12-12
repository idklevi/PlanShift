# Limitations

This is an honest list of what PlanShift does not do, what was not tested, and where behaviour may surprise you. It is part of the deliverable, not fine print.

## Scheduling model

- **No splitting.** `canSplit` exists in the data model but the planner never splits an activity. D18 is not implemented.
- **No travel-time estimation.** Locations are stored and shown, but the app never queries maps or railways and never invents travel durations. Add a buffer manually. Because there is no travel model, an unknown transition is not claimed to be feasible; D23 is not implemented.
- **No recurring routines.** A routine is a template you apply to a day; it does not repeat automatically.
- **No automatic rescheduling in the background.** Recovery runs only when you report a change.
- **No multi-day planning.** One plan per local date; a day's horizon is fixed when the plan is created.
- **Heuristic placement.** The planner is deterministic but greedy per activity with bounded candidate search (1,000 checks, 1.5 s per proposal). On very dense days it may report `partial` or `infeasible` even when a better packing exists. It will never return an invalid schedule.
- **No optimization across strategies.** Each strategy is computed independently; the score is a transparent weighted sum, not a global optimum.
- **No automatic completion.** Time passing never marks work complete. You record actual start/end yourself.
- **No notifications or reminders.** No push, no alarms, no background sync.
- **Fixed appointments that cannot fit are shown as conflicts**, never moved to another day. If you want to move them, edit them explicitly.

## Data and sync

- **No accounts, cloud sync or multi-device merge.** Data lives in this browser profile only.
- **Storage can be evicted** by the browser or OS (especially under storage pressure or private browsing). Export JSON backups.
- **Memory fallback is temporary.** If IndexedDB cannot be opened, the app runs in a clearly labelled memory mode; everything is lost on reload.
- **No migrations yet.** Only database schema v1 exists. A future version change will need a migration; older fixtures were not migrated in tests.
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
- **No push notifications**, so no background reminders.
- **Offline API calls fail** rather than returning cached HTML; AI is simply unavailable offline.
- **Bundle size** is about 748 KB raw / 225 KB gzip in one chunk. There is no route-level code splitting yet; first load on slow networks may be noticeable. Workbox precaches 15 entries (~767 KiB).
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
- **No provider adapters for other services** (no live rail, weather or maps). No fabricated live data is shown.

## Accessibility and UX

- **No formal accessibility audit.** Native controls, focus trapping/restoration, live-region toasts, reduced-motion support and 320 px layout are implemented, but no screen-reader or axe run was recorded.
- **Keyboard journey and zoom were not end-to-end tested.**
- **English-only UI** in this build.
- **12-hour clock** is a setting; default is 24-hour.

## Operations

- The demo server has no TLS of its own; it is meant to sit behind a TLS terminator. Do not expose it directly on the public internet over HTTP.
- No structured logging, metrics or error reporting service is configured. The gateway logs nothing about user text; provider errors are returned as generic codes.
- No CI pipeline is included; commands are documented in the README.
