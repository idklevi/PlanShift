# Indian Railways Test Report

**Scope:** 30 real train identities, 25 Southern Railway station pairs, provider behavior, booking/PNR boundaries and overnight/downstream handling.  
**Time basis:** all dates and times interpreted in Asia/Kolkata. “Example time” means a demo fixture; “actual time” means the audit clock; “provider retrieval time” is absent because no provider was configured.

## 1. Result summary

| Check | Cases | Result |
|---|---:|---|
| Train identity and direction | 30 | **NOT IMPLEMENTED** — no train-name/number search |
| Southern Railway station pairs | 25 | **BLOCKED** — station-code form exists, provider disabled |
| Live RailRadar schedule/status/delay | 6 endpoint classes | **BLOCKED** — no key, no deployed gateway |
| Manual train entry | 2 | **PASS** — persists with `provenance: manual` |
| Early journey horizon | 1 | **PARTIAL** — generic submit-time rejection |
| Delay/downstream protection | 1 | **PASS** — dinner not moved |
| Booking, fare, seat, PNR | 4 | **NOT IMPLEMENTED** — PNR stored, never queried |

## 2. Train identity probes

The probe set uses public timetable identities to test whether PlanShift can resolve a service and its direction. It is not a claim that every identity was live-verified. Because the UI has no train field, none of the 30 queries can be submitted. Full rows are in `Southern_Railway_Probes.csv`.

| ID range | Examples | Expected | Actual |
|---|---|---|---|
| TR-001–TR-030 | 12625 Kerala Express TVC→NDLS; 12623 Chennai Mail MAS→TVC; 16347 Mangalore Express TVC→MAQ; 16603 Maveli MAQ→TVC; 12081 Jan Shatabdi CAN→TVC | Resolve number/name, direction, boarding date and scheduled times; reject the reverse direction | `NOT IMPLEMENTED`: no train-name or train-number field; only station-code pair form; provider disabled |

The reverse-direction pairs (for example 12625/12626 and 16347/16348) cannot be distinguished, so wrong-direction selection cannot be measured.

## 3. Southern Railway route probes

The 25 station pairs include TVC–MAS, ERS–NDLS, ERS–KTYM, CLT–MAQ, CAN–CLT, TVC–QLN, TCR–PGT, TVC–NCJ, MAS–MAQ, SBC–ERS and CAPE–SBC. The station-code fields accept them, but “Search trains” is disabled. No timetable, departure, arrival, duration or feasibility is returned.

| Status | Meaning |
|---|---|
| `BLOCKED` | The UI path exists, but no live provider/backend/key is available. This is not a code-level absence like train-name search. |
| Manual fallback | The user can type a train number, stations and times. PlanShift stores them as manual data and does not verify them. |

## 4. Provider verification

**RailRadar** documents trains-between, schedule, live status, delay, station live board, station timetable, train/station lookup, journey plan, exceptions, seats, fare and PNR endpoints. The adapter covers the normalized subset used by PlanShift. The gateway has 17 fixture tests.

No live call was made. The deployed site is static; `/api/transport/capabilities` returns HTML rather than JSON. No `RAILRADAR_API_KEY` was provided. Therefore no claim about live accuracy, latency, rate limits, cancellation shapes or platform data can be made.

**Commercial and trust boundary:** RailRadar is an independent aggregator, not IRCTC, CRIS or Indian Railways. The documented free plan is 500 requests/month; the Developer plan is ₹999 + 18% GST per month for 30,000 requests. Reservation data is aggregated from third-party public sources and is not authoritative. Provider terms prohibit resale, bulk redistribution or building a competing data service.

**Official alternatives:** NTES and IRCTC are linked for manual verification. No unrestricted official developer API was confirmed. PlanShift does not scrape them and does not book, pay, query PNR or guarantee a seat.

## 5. Recovery and downstream behavior

The deterministic “Train delayed before boarding” example shows a 16:00 train, 12625, expected 16:55, with dinner 19:00–20:00 protected. The UI warns that a fixed connection starts before the expected arrival. Tapping “I’m waiting” leaves the dinner schedule unchanged. This is a genuine scheduling pass, but it is an example fixture, not live recovery.

The mocked alternative flow exposes the opposite problem: selecting 12627 at 18:15–20:00 immediately creates the replacement, marks 12625 `skipped` and rewrites downstream dependencies before approval. The user can then abandon the review with the plan already changed. This is D-002.

## 6. Overnight, reservation and ticket boundaries

The manual form supports an arrival-day offset (same day, next day, two or three days later), which allows an overnight arrival to be represented. It does not validate that the service actually runs on that date, does not compute a multi-day horizon automatically, and does not split or re-plan a multi-day journey. The day horizon is fixed when the plan is created; an early or overnight activity outside it is rejected at save time.

Reservation is stored as a status (`confirmed`, `waitlisted`, `RAC`, `unreserved`, `unknown`) plus optional PNR, coach and seat. No fare, availability, PNR enrichment, platform guarantee or ticket is fetched. The app correctly avoids claiming a reservation is confirmed.

## 7. Verdict

Indian Railways functionality is **not release-ready**. Manual logging and deterministic recovery examples work; train discovery, live status, route feasibility and ticket verification do not. Live provider testing remains **BLOCKED**, and the recovery mutation is a **P1** blocker independent of the provider.
