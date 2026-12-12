# Loko API — verified documentation notes

Checked 12 December 2026. Source: https://loko.devh.in/docs

Base URL: `https://lokox.devh.in`. No authentication for permitted client-app requests. CORS is enabled. Documented limit: 4 requests/second; search has a higher limit. The provider explicitly says to use the API only when a person is doing something. It prohibits manual bulk downloading, scraping, grid scans, server-side automation, background polling and unrestricted proxying. Server-side/partner access requires contacting the provider; this project has not done that.

## Endpoints relevant to PlanShift

- `GET /api/health` → `{ "status": "ok" }`.
- `GET|POST /api/v1/search/station` — fuzzy station code/name; `q` or `query`, optional `s`/`station` for nearby results. Response array of `{code,name}`.
- `GET|POST /api/v1/search/train` — fuzzy train number/name; `q` or `query`. Response array of objects keyed by train number, e.g. `[{ "12951": "Mumbai Rajdhani" }]`.
- `POST /api/v1/search/route` — JSON `{from,to,date}`; returns `{from,to,count,trains:[{number,name}]}`. Includes nearby stations within 25 km.
- `POST /api/v1/resolve/names` — `{request_stations,request_trains}`; returns `{stations:{code:name},trains:{number:name}}`.
- `GET|POST /api/v1/station/coords/:code` — latitude/longitude.
- `POST /api/v1/station/live` — `{station,d,hrs}`; upcoming movements, `hrs` defaults to 3.
- `POST /api/v1/station/schedule` — `{station_code}`.
- `POST /api/v1/train/schedule` — `{train,stop_from?,stop_to?}`.
- `POST /api/v1/train/live/status` — `{train_number,date,provider?}`; upstream WIMT/Ixigo/RedBus, cached about one minute.
- `GET|POST /api/v1/train/:train_no/delays` and related delay-history endpoints; cached 24 hours.
- `GET|POST /api/v1/train/:train_no/route` — route/GeoJSON.
- `POST /api/v1/pnr-details` — PNR lookup; must not be treated as a booking or ticket transfer.

## Integration decision

Loko may be used for explicit, user-initiated browser requests if live checks confirm CORS and terms. It must not be proxied through the PlanShift server, polled in the background, or used for automated bulk tests. A small number of representative live checks is appropriate; extensive regression must use fixtures.
