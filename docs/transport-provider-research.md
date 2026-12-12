# Transportation provider research (PlanShift 2.1)

Saved 2026-12-12 from official provider pages. This file records documented capability only; implementation and test status are tracked separately.

## RailRadar

- Source: <https://railradar.in/docs>, <https://railradar.in/docs/quickstart>
- Base URL: `https://api.railradar.in`; all paths begin `/v1`.
- Authentication: `Authorization: Bearer rg_...`. Key created in the developer dashboard after mobile activation. Keep on the server.
- Free plan: 500 requests/month (the page showed an earlier 100-request figure during research); per-minute limits are shown in response headers `X-RateLimit-Limit-Month`, `X-RateLimit-Remaining-Month`, `X-RateLimit-Limit-Min`, `X-RateLimit-Remaining-Min`.
- Developer plan: ₹999 + 18% GST per month for 30,000 requests (per pricing page as shown on docs page).
- Response envelope: `{ success: true, data: ..., meta: { traceId, timestamp, executionTime, source } }`; errors use `success: false` and `error`.
- Documented endpoints relevant to PlanShift:
  - `GET /v1/trains/between/{from}/{to}` — trains between stations
  - `GET /v1/trains/{number}` — schedule
  - `GET /v1/trains/{number}/live` — live running status
  - `GET /v1/trains/{number}/delay` — delay report
  - `GET /v1/stations/{code}/live` — station live board
  - `GET /v1/stations/{code}/trains` — station timetable
  - `GET /v1/lookup/search/stations` — station search
  - `GET /v1/lookup/search/trains` — train search
  - `POST /v1/journeys/plan` — route planner
  - `GET /v1/trains/exceptions` — cancellations and diversions
  - `GET /v1/trains/{number}/seats` — seat availability
  - `GET /v1/trains/{number}/fare` — fare
  - `GET /v1/pnr/{pnr}` — PNR status
- RailRadar is independent and not affiliated with Indian Railways, CRIS or IRCTC. Reservation data is aggregated from third-party public sources and is not authoritative.
- Provider terms permit showing data in an app but prohibit resale, bulk redistribution or building a competing data service.
- Verified response fields used by the adapter: live status returns `trainNumber`, `startDate`, `status`, `delayMinutes`, `lastUpdatedAt`, `route[]` (station code/name, scheduled/actual times, platform, day), and `exceptions[]`. The schedule returns `train` plus `route[]` with `HH:mm` times and arrival/departure day offsets. Trains-between returns each service's `from`/`to` departure/arrival times and service-day offsets.

## Official links (verification fallback, not APIs)

- NTES: <https://enquiry.indianrail.gov.in/ntes/>
- CRIS NTES information: <https://www.cris.org.in/loadpage?page=proNTES>
- IRCTC: <https://www.irctc.co.in/>
- Indian Railways reservation enquiry: <https://www.indianrail.gov.in/>
- Southern Railway: <https://sr.indianrailways.gov.in/>

No official unrestricted developer API was confirmed. The app must link to these sources rather than claim an official API integration.

## Kochi Metro / Water Metro / buses

Official open-data pages to investigate:

- <https://corporate.kochimetro.org/open-data>
- <https://kochimetro.org/open-data/>
- <https://watermetro.co.in/>
- <https://ksrtcswift.kerala.gov.in/>
- <https://kochimetro.org/feeder-service-time-table/>
- <https://github.com/Jungle-Bus/KochiTransport>
- <https://web.chalo.com/kochi>

Kochi Metro advertises GTFS data. Do not claim a working real-time integration until a feed is actually retrieved, parsed and tested. Community bus data must be treated as possibly stale and used under its licence.
