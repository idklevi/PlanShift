# PlanShift 2.4 provider report

PlanShift now has two railway-provider paths. Loko is a keyless, browser-direct provider used for explicit dated searches. RailRadar remains a server-side adapter and still needs a secret. This reduces dependence on RailRadar without pretending that an unconfigured provider is live.

## Provider capability matrix

| Provider | Capability | Integration | Live evidence | Main limit |
| --- | --- | --- | --- | --- |
| Loko | Dated route search, station/train identity, schedule, status adapter | Browser-direct adapter | One user-initiated dated search returned 22 services; selected 12618 | Client-only terms; no proxy, polling or bulk work |
| RailRadar | Route, schedule, status, station board, PNR | Server adapter preserved | Fixture tests only | No `RAILRADAR_API_KEY` |
| Railway Engine / RailCore | Claimed rail APIs | Not integrated | None | No credential or confirmed access |
| DataMeet Indian Railways | Historical identity and route snapshot | Lazy offline index | 8,990 stations; 5,208 trains | 2016 data; not current operation |
| Kochi Metro | Static metro timetable | Static official schedule | Attribution and frequency provenance | Not live tracking |
| Kochi Water Metro | Static directed timetable | Static official schedule | 24 routes, 334 departures in 2.3 evidence | Not live tracking |
| KSRTC / private buses | Schedules and booking | Manual entry only | None | No licensed current feed |
| NTES / IRCTC | Official enquiry and ticketing | Official links | Manual link only | No confirmed developer API or booking integration |

## Loko integration

The adapter is in `src/integrations/loko.ts`. It uses `https://lokox.devh.in`, sends no credentials, applies a 300 ms client-side minimum between calls and caches successful responses in memory for the documented periods. The transport gateway declares Loko as `execution: 'browser-direct'`; it does not proxy Loko.

The live check recorded in `qa/artifacts/planshift-2.4/loko-live-integration.json` made one direct browser request to `/api/v1/search/route`. It returned 22 dated services and the UI selected service 12618. The check made zero server-proxy requests. This is a bounded user-initiated check, not a bulk test.

Loko's terms prohibit background polling, scraping, mirroring, grid scans, server-side automation and unrestricted proxying. PlanShift does not use simulated browsers to bypass those limits. Regression coverage uses fixtures. The live-status function is implemented and schema-normalized, but the 2.4 UI does not expose a running-status button; that remains an open feature gap rather than a live claim.

## RailRadar preservation

The existing RailRadar gateway remains in `worker/transport-gateway.mjs` and `server/demo-server.mjs`. The provider still needs a server-side `RAILRADAR_API_KEY`. Without it, capabilities return a JSON disabled state and dated RailRadar search returns JSON 503. No live RailRadar request was made.

The adapter's fixture suite covers schedule, status, segment, date, rate-limit and failure paths. It does not prove production availability or current provider quality.

## Content security policy

The application CSP adds only the Loko origin `https://lokox.devh.in`. Public hosting also injects its own analytics origin into the HTML response; the observed header is recorded in `qa/artifacts/security-headers.json`. The server serves the national index as `application/gzip` with `no-cache` and `nosniff`. No Loko call is made on page load, in the service worker or from the server.

## Recommendation

Use Loko for explicit, low-volume journey discovery where its terms apply. Keep RailRadar available for operators who need a server-side provider and can supply a secret. Do not add background monitoring, a Loko mirror or bulk live tests. For guaranteed live status, obtain a provider agreement that permits the required request pattern.
