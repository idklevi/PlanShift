# PlanShift 2.3 transit sources

Retrieved 12 December 2026 (Asia/Kolkata).

## Kochi Metro Rail Limited (KMRL)

- Official current timetable: https://kochimetro.org/train-time-table/
  - Effective 17 February 2026.
  - Monday–Saturday: 06:00–23:00; peak 7 min 13 sec, non-peak 8 min 30 sec.
  - Sunday: 07:30–23:00; 9 min 05 sec all day.
  - Public holidays: 06:00–23:00; 08:00–20:00 at 9 min 45 sec, other hours 11 min 06 sec.
- Official open data: https://kochimetro.org/open-data/
  - GTFS download: https://kochimetro.org/opendata/KMRLOpenData.zip (feed version 1.0, service dates 2024-08-12 to 2025-12-31).
  - Licence permits commercial and non-commercial reuse with attribution: “Contains data provided by Kochi Metro Rail Limited.” No endorsement may be implied.
  - The feed is retained only for station order and run-time offsets. It is marked stale in the app because its service period ended 31 December 2025.
- 25 stations, Aluva to Tripunithura. Representative GTFS weekday run time is 54 minutes.
- Exact 2026 per-trip times are not published. The app labels metro results “official-frequency-derived” and exposes a headway window, not a guaranteed exact departure.

## Kochi Water Metro

- Official schedule page: https://watermetro.co.in/boat-schedule
- Schedule endpoint used by the official page: https://watermetro.co.in/api/schedule?from=…&to=…
- 24 directed route pairs and 334 published departure/arrival times captured in `data/transit/water-metro.json`.
- Times are published passenger information from Kochi Water Metro Limited; attribution is shown. Weather, water level and operations can change them.
- No live Water Metro feed is configured. Results are labelled static timetable, not live.

## KSRTC and private buses

- KSRTC has no confirmed official GTFS/API available to this project.
- The community Jungle Bus KochiTransport feed (https://jungle-bus.github.io/KochiTransport/) is ODbL licensed but dates from 2022 and covers only a subset of city/mofussil ordinary buses. It is not used as a current production schedule.
- Bus and KSRTC remain manual-entry only until an owner obtains a current licensed feed.

## RailRadar

- Documentation: https://railradar.in/docs
- Train autocomplete endpoint: `GET /v1/lookup/search/trains?q=&limit=&lang=`.
- Credentials are server-side only. No `RAILRADAR_API_KEY` is present in this environment, so no live provider call is claimed.
- Free plan: 500 requests/month; Developer plan: ₹999 + 18% GST/month for 30,000 requests. Bulk redistribution and resale are prohibited.
