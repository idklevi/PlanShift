# PlanShift 2.1 — proactive, time-aware daily assistant

PlanShift 2.1 extends the 2.0 recovery PWA rather than replacing it. The same deterministic planner, validator, revision history, offline store, Calm/One-Step/Advanced modes and approval-first recovery remain in place. 2.1 adds four connected capabilities:

1. a **time-aware attention layer** that turns the current moment into at most one useful check-in;
2. **structured journeys** for trains, metro, water metro, buses, walking, road travel and multimodal trips;
3. a **secure RailRadar gateway** for real Indian Railways schedule and running-status data;
4. **transport recovery** that can search real alternatives, warn about downstream commitments and keep every change reviewable.

The important boundary is unchanged: the app never silently moves a plan. A clock reaching a time does not complete an activity, mark it missed or rewrite the day. Only a user response, or an approved recovery plan, changes the schedule.

- Deployed PWA (owner-only visibility): <https://planshift-aswqea7c.manus.space>
- Repository directory: `/home/ubuntu/planshift`
- Current deployment mode: **static PWA hosting**. Live transport lookup is **not configured** on that host. Manual journeys, demo data and official verification links work without a backend.
- The transport gateway and local/demo server routes are implemented and fixture-tested; they have **not** been tested with a real RailRadar key.

## What changed from 2.0

| Area | 2.0 | 2.1 |
| --- | --- | --- |
| Initiative | User opens Recovery when something changes | Today evaluates the current time on open, resume, visibility change, day change, plan revision and transport refresh |
| Guidance | Recovery form | One prioritized contextual check-in with dismiss/snooze, deduplicated across revisions |
| Transport | Free-text activity and user-entered buffers | Structured transport details, legs, provenance, reservation, service date, expected/actual times, arrival deadlines |
| Railway data | None | RailRadar adapter plus secure normalized gateway (server-side key) |
| Missed train | Generic disruption | Waiting/boarded/missed/arrived responses; real alternative search; replacement becomes a locked travel activity only after approval |
| Downstream impact | Generic dependency | Expected arrival compared with linked fixed commitments; warnings remain warnings until approved |
| Demo examples | 6 synthetic days | 7, including “Train delayed before boarding” |
| Tests | 107 Vitest, 14 Playwright | 143 Vitest/gateway, 18 Playwright |

## Architecture

### Attention layer

`src/domain/attention.ts` derives a list of possible prompts from the current plan, the current instant and the transport state. Each prompt has a stable key, priority, kind, activity and allowed actions. The engine:

- treats `now` as an input, not an ambient global, so tests can use a simulated clock;
- handles active, starting-soon, overdue, fixed-commitment and transport states;
- ranks immediate transport problems above routine check-ins;
- returns at most one visible check-in in Today;
- remembers a dismissed or snoozed response on the activity and does not ask the same question again for the same revision;
- reduces prompts when `reducedCheckins` is enabled;
- never changes activity status from clock time alone.

Today evaluates attention on mount, window focus/visibility, date rollover, plan revision changes and successful transport refreshes. There are no simultaneous modal popups and no timer-driven completion.

### Transport model

`src/domain/schemas.ts` adds optional fields, preserving readability of 2.0 backups:

- `TransportMode`: train, metro, water-metro, bus, walk, road, multimodal.
- Stations with optional code and display name.
- Up to 12 legs with scheduled, expected and actual departure/arrival, platform and service number.
- Reservation status: confirmed, waitlisted, RAC, unreserved, unknown, not required; optional PNR, class, coach and seat.
- Provenance: manual, live-provider, cached-provider or synthetic.
- Boarding and transfer buffers (0–180 minutes), linked downstream activity IDs, provider IDs, fetch time, validity and source URL.
- Check-in response: on my way, waiting, boarded, arrived, missed, delayed, still working, completed, starting or skipped; stored with time, snooze and dismissal.

`serviceStartDate` is the date the service started, which can differ from the boarding date for overnight, multi-day or weekly services. Journey construction validates that arrival is after departure and preserves cross-day arrival offsets rather than truncating them.

### Journey rules

`src/domain/transport.ts` contains pure rules for:

- service-origin date versus boarding date;
- requested-segment validation against a provider route;
- catchability using departure time and boarding buffer;
- scheduled versus expected versus actual arrival;
- downstream connection risk against fixed/protected commitments;
- alternative ranking by feasibility, arrival deadline and transfer buffer;
- cross-day arrival display and unresolved-time handling.

### Secure provider gateway

The browser calls only same-origin `/api/transport/*`. `worker/transport-gateway.mjs`:

- reads `RAILRADAR_API_KEY` only on the server;
- validates methods, station codes, train numbers, dates and body size (8 KiB);
- restricts origins through same-host checks or `TRANSPORT_ALLOWED_ORIGINS`;
- applies per-IP hourly and global daily limits;
- caches schedule/station data for up to six hours and live data for at most 90 seconds;
- deduplicates concurrent requests;
- returns normalized envelopes and safe errors, never upstream bodies containing credentials;
- exposes only the four normalized lookups below, not a general paid proxy.

`worker/providers/railradar.mjs` performs Bearer authentication, normalizes documented RailRadar fields, handles IST and service-day offsets, and maps provider failures to safe `ProviderError` values. `worker/index.ts` and `server/demo-server.mjs` both mount the same handler.

### Client fallback

`src/integrations/transport.ts` detects gateway availability, applies a 12-second timeout, caches only normalized results (12 entries maximum), marks cached responses as cached, and falls back to manual entry when the gateway is absent. A cached result is never labelled live. The static production deployment therefore shows “Live travel lookup is not available in this deployment” while keeping every manual field usable.

## Implemented endpoints

All routes return JSON. Success uses `{ success: true, data, meta? }`; errors use `{ success: false, error: { code, message } }`. These contracts are verified by gateway tests, not by a live RailRadar credential.

| Method | Path | Purpose | Important validation |
| --- | --- | --- | --- |
| GET | `/api/transport/capabilities` | Provider/mode availability, attribution, manual-entry guarantee | Always available; no key returned |
| GET | `/api/transport/stations?q=` | Station lookup | 2–100 characters |
| POST | `/api/transport/journeys/search` | Trains between two stations | JSON, two different codes, real date, optional deadline/buffer |
| GET | `/api/transport/trains?from=&to=&date=` | Normalized trains-between result | Codes and real date |
| GET | `/api/transport/trains/:number/schedule?serviceDate=&from=&to=` | Schedule and requested segment | Train number, service date, optional station codes |
| GET | `/api/transport/trains/:number/status?date=&from=&to=` | Running status and segment validity | Train number, journey start date, optional segment |

Errors include `origin_not_allowed` (403), `method_not_allowed` (405), `too_large` (413), `validation_error` (400), `rate_limited` (429), `transport_disabled` / `provider_not_configured` (503), and normalized provider failures. Responses set `cache-control: no-store`, `x-content-type-options: nosniff` and `referrer-policy: no-referrer`.

## Provider integration matrix

| Provider / mode | Documented | Implemented | Tested with fixtures | Tested with live credential | Deployed |
| --- | --- | --- | --- | --- | --- |
| RailRadar train schedules | Yes — official docs | Yes | Yes — schedule, segment and date cases | **No** — no key was provided | No — static host |
| RailRadar trains between stations | Yes | Yes | Yes | **No** | No |
| RailRadar live running status | Yes | Yes | Yes — delay, route, exceptions | **No** | No |
| RailRadar station lookup | Yes | Yes | Yes | **No** | No |
| Kochi Metro GTFS | Advertised by operator | No | No | No | No |
| Kochi Water Metro | Operator site only | Manual entry | UI fallback only | No | Manual only |
| KSRTC / city buses | No verified open real-time API | Manual entry | UI fallback only | No | Manual only |
| Walking, road, multimodal | User-provided | Manual structured entry | Unit/UI tests | Not applicable | Manual only |

RailRadar is an independent provider, not IRCTC, CRIS or Indian Railways. Its reservation information is aggregated and not authoritative. The app links to NTES and IRCTC for verification rather than implying official status.

### Documented provider facts and cost

From the official RailRadar documentation and pricing page checked on 2026-12-12:

- Free plan: **500 requests/month**.
- Developer plan: **₹999 + 18% GST per month for 30,000 requests**.
- Rate-limit headers expose monthly and per-minute remaining quota.
- Terms allow display in an application but prohibit resale, bulk redistribution or a competing data service.

PlanShift adds its own caps (`TRANSPORT_PER_IP_PER_HOUR`, default 30; `TRANSPORT_DAILY_CAP`, default 150) and caching, so one page view does not become an unbounded provider bill. These are engineering defaults, not a claim about the user's actual quota.

## Recovery behaviour

### Before departure

The check-in offers waiting, on my way, missed, show other options and ask later. A reported delay updates expected times but does not move any activity. Selecting “missed” opens transport recovery.

### Delayed while waiting or on board

The expected arrival is compared with downstream fixed/protected commitments. The connection card names the activity and says it is at risk. It does not move it. Recovery can search provider alternatives using the actual origin, destination and boarding date.

### Real alternatives

Alternatives are shown only when returned by the configured provider. Each candidate must be feasible for the requested segment and date; the app does not fabricate a timetable, reservation or platform. Accepting a replacement is a normal deterministic plan revision: the original is marked missed only after the replacement is chosen, the replacement becomes a fixed, locked travel activity, and Undo remains available.

### Manual and unknown details

Every mode supports manual entry when no provider exists. Unknown times stay unknown. A cross-day arrival is explicit. A manual journey is labelled manual, never “live” or “verified”. Manual reports remain possible offline and sync into the local plan when the app is available.

## Deployment and operations

The current Webdev project is static-only (`features.server: false`, `features.database: false`). Static hosting cannot execute `worker/` or `server/` routes, and enabling server hosting is a one-way project change. No RailRadar key exists in this environment, so enabling a backend would still not produce live data. For those reasons the owner-only deployment remains a static PWA and the interface states that live lookup is unavailable.

To run the full gateway locally:

```bash
cp .env.example .env
# set RAILRADAR_API_KEY=... and TRANSPORT_ENABLED=true
set -a; . ./.env; set +a
npm run demo:serve
```

For a Cloudflare Worker:

```bash
npx wrangler deploy
npx wrangler secret put RAILRADAR_API_KEY
```

No Worker deployment or live provider call was performed. `RAILRADAR_BASE_URL`, timeout, cache TTL and rate caps are documented in `.env.example`.

## Verification results

Measured on 2026-12-12 in the Manus sandbox:

- `npm run typecheck`: pass (strict TypeScript).
- `npm test`: **143 tests pass** — unit, integration, planner, accessibility-adjacent logic and gateway/adapter fixtures.
- `npm run build`: production PWA build succeeds.
- Playwright Chromium: **18 tests pass**, including manual metro creation, offline manual entry, the train-delay demo, 320/390/430/768/1280 px overflow checks, and axe scans.
- Serious/critical axe violations: **0** on Today, Recovery, Review, Settings and the manual Journey Planner.
- Offline: app shell and saved day load after first visit; manual journey entry works offline. Provider lookup is not claimed offline.

Fixtures are deterministic and live under `tests/`; production code contains no mock timetable.

## Accessibility and offline notes

- The check-in is a labelled region with native buttons and a visible question.
- Snooze/dismiss are secondary controls; the primary answer is unambiguous.
- Journey fields have associated labels; transport mode uses a radio-style button group with a text label.
- Calm mode still suppresses decoration; reduced check-ins lowers prompt frequency without changing the schedule.
- Offline app shell, saved plans and manual entry work; cached provider data, when present, is labelled cached.
- Only Chromium was exercised. No physical screen-reader or iOS/Android installation audit was performed.

## Screenshots

Before — 2.0 Today after loading the lecture example:

![PlanShift 2.0 Today](screenshots/before-2.0-today.png)

After — 2.1 train-delay check-in with a protected downstream dinner:

![PlanShift 2.1 train check-in](screenshots/after-2.1-train-checkin.png)

After — transport recovery with real-alternative search:

![PlanShift 2.1 transport recovery](screenshots/after-2.1-transport-recovery.png)

After — manual metro journey on a static deployment with no provider key:

![PlanShift 2.1 manual journey](screenshots/after-2.1-journey-manual.png)

## Honest limitations

- Live RailRadar data is **not configured** on the deployed static site. The adapter and gateway are implemented and tested against fixtures, not a real key.
- No Kochi Metro GTFS, Water Metro or bus feed is integrated. Those modes are manual only.
- AI is unchanged: it may interpret text but cannot invent transport facts or bypass validation. It is off by default.
- Real-time cancellation, diversion, rescheduling and skipped-station events are normalized when the provider returns them; there is no live credential test proving every event shape.
- Push notifications are not implemented. Check-ins occur while the app is open or resumed.
- Automatic travel-time estimation and ticket booking are not implemented.
- The demo is owner-only. Public access has not been authorized.
