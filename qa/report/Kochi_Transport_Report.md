# Kochi and Multimodal Transport Report

**Scope:** Kochi Metro, Kochi Water Metro, KSRTC Swift, private city buses, feeder services, walking/road connections and multimodal feasibility.  
**Time basis:** Asia/Kolkata. No live feed was retrieved, so no service date or retrieval timestamp can be reported.

## 1. Result summary

| Mode | UI path | Data source | Live integration | Result |
|---|---|---|---|---|
| Kochi Metro | Metro button + manual structured form | None | No GTFS import, no real-time feed | **NOT IMPLEMENTED** |
| Kochi Water Metro | Water Metro button + manual form | None | No feed | **NOT IMPLEMENTED** |
| KSRTC Swift | Bus button + manual form | None | No feed | **NOT IMPLEMENTED** |
| Private city bus | Bus button + manual form | None | No feed | **NOT IMPLEMENTED** |
| Walking / road | Walk/Road buttons + manual form | None | No map/travel-time API | **NOT IMPLEMENTED** |
| Multimodal | Multimodal button + manual form | None | No connection computation | **NOT IMPLEMENTED** |

The app does not falsely claim live Kochi data. That honesty is a strength. The functional gap remains: a user can log a trip they already know, but PlanShift cannot discover a metro train, a Water Metro sailing, a bus or a feasible connection.

## 2. What the UI actually does

The Journey Planner offers Train, Metro, Water Metro, Bus, Walk, Road and Multimodal mode buttons. For non-train modes it shows: “Verified live data is not configured for [mode]. Enter real details yourself; PlanShift will not invent a service or time.” The user can enter boarding stop, destination, service number/name, departure, arrival, arrival-day offset, platform, reservation, PNR, coach and seat. The record is saved as a normal travel activity with `provenance: manual`.

This is useful as a personal trip log and as an input to deterministic recovery. It is not a journey planner for an unfamiliar city.

## 3. Missing feed work

Kochi Metro advertises GTFS open data. A credible integration would:

1. Retrieve the feed under its published licence and record the retrieval timestamp.
2. Parse stops, routes, trips, stop_times and calendar/calendar_dates.
3. Match stops to a canonical station/stop dictionary with aliases.
4. Compute feasible connections with walking and transfer buffers.
5. Label scheduled vs real-time data and expire stale feeds.
6. Handle service exceptions and overnight trips.

Water Metro, KSRTC Swift and private buses need separate licence, freshness and coverage reviews. Community bus data must be treated as potentially stale and used under its licence. None of this was implemented or tested.

## 4. Multimodal feasibility

No multimodal connection was computed. The app has no travel-time model, no map integration and no automatic transfer feasibility. Its own limitations document says an unknown transition is not claimed feasible. Therefore a user cannot ask “Metro from Vyttila to MG Road, then walk to the Water Metro, then boat to Fort Kochi” and receive a verified plan.

## 5. What was tested

The mode selector was inspected and the manual forms were exercised indirectly through manual train/metro tests. No GTFS file, Water Metro timetable, KSRTC feed or bus API was available to test. There is no fixture GTFS importer, no stop lookup test and no multimodal connection test. Those are **NOT TESTED** because the capability is absent, not because a test was skipped after implementation.

## 6. Verdict

Kochi multimodal planning is **NOT IMPLEMENTED**. The manual path is usable and honest, but it cannot support a claim that PlanShift plans Kochi journeys. For a hackathon demo, show it as “manual trip logging with recovery”; do not show it as live metro/water/bus search.
