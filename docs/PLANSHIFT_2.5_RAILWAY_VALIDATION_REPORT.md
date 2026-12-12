# PlanShift 2.5 — Broader railway validation

**Release:** 2.5  
**Date:** 13 December 2026  
**Provider:** Loko (`https://lokox.devh.in`), browser-direct and user-initiated. No proxy, polling, bulk lookup or scraping.

## 1. What was run

| Type | Count | What it proves |
|---|---:|---|
| Live Loko identity queries | 11 | The named services resolve to current Loko identities. |
| Live Loko route searches through the app | 5 | Representative Kerala and outside-Kerala station pairs return dated services and render them in the planner. |
| Deterministic railway matrix | 28 | Identity, direction, route, cancellation, missed/delayed departure, last train, overnight and previous-date origin cases behave consistently. |
| Deployed Loko release gate | 3 | Dated search/save, missed-train recovery and live-status actions work on the deployed app. |
| Southern Railway probe rows | 57 | 42 historical 2.3 passes and 15 blocked cases are preserved as historical, not counted as fresh 2.5. |

## 2. Live identity verification

Eleven bounded identity requests were made 400 ms apart. All returned HTTP 200. The catalogue entry for **12602** is “Mangaluru Ctrl - MGR Chennai Ctrl Mail”; the older short name “Mangalore Mail” remains an alias, not a separate identity.

Verified identities include 12602 Chennai/Mangalore Mail, 16603/16604 Maveli, 16605/16606 Ernad, 16629/16630 Malabar, 16649/16650 Parasuram, 16345/16346 Netravati, 12625/12626 Kerala Express, Vande Bharat, Jan Shatabdi and MEMU services. The full response evidence is in `qa/artifacts/planshift-2.5/live-loko-identity-verification.json`.

## 3. Live route searches

Each search was one user-initiated dated route lookup from the production planner, not a scripted provider call. All five returned HTTP 200.

| Route | Raw Loko results | Exact-pair results shown | First exact-pair service |
|---|---:|---:|---|
| Kasaragod (KGQ) → Kozhikode (CLT) | 22 | 22 | 16649 Parasuram Express, 05:40, 2h 47m |
| Kannur (CAN) → Ernakulam (ERS) | 17 | 11 | 16308 Kannur–Alappuzha Executive Express |
| Kozhikode (CLT) → Kasaragod (KGQ) | 18 | 18 | 20634 Vande Bharat Express |
| Ernakulam Junction (ERS) → Kottayam (KTYM) | 27 | 7 | 16303 Vanchinad Express |
| Shoranur (SRR) → Palakkad (PGT) | 26 | 13 | 56604 Shoranur–Coimbatore Passenger |

### 3.1 Provider segment mismatch found and fixed

Loko returned some corridor results whose segment did not board at the requested station. For example, a CAN→ERS query returned a CAN→AWY segment, and an ERS→KTYM query returned an AWY→KTYM segment. The planner was filtering none of these, so a user could see a train that did not serve the requested boarding station as a direct option.

PlanShift now filters provider results to the exact requested `from` and `to` codes and displays a warning with the number excluded. The live run excluded 6 CAN→ERS, 20 ERS→KTYM and 13 SRR→PGT mismatches. This is a correctness fix, not a claim that the excluded trains do not run; it means their returned segment does not prove the requested pair.

Raw response and rendered counts are in `qa/artifacts/planshift-2.5/live-route-acceptance-2.5.json`.

## 4. Deterministic matrix

The matrix is in `tests/acceptance/railway-matrix.test.ts`; results are in `railway-matrix-2.5.json` and `.csv`. **28/28 passed.**

It covers:

- 12602 Chennai Mail identity (live-verified identity case).
- Malabar, Maveli, Parasuram, Ernad, Netravati, Kerala, Vande Bharat, Jan Shatabdi and MEMU identities.
- Incomplete spellings and typos: “Malbar”, “Mavli”, “Parasuram”, “Ernad”, “Jan Shatabdi”, “Vande”.
- Ambiguous Vande Bharat results remain choices, not a silent selection.
- Correct and reverse direction: 16630 KGQ→CLT vs 16629 CLT→KGQ; 16603 CAN→ERS; 16649 KGQ→CLT; 16605 CLT→ERS; 16345 KGQ→ERS; 20633 KGQ→CLT; 12081 CAN→ERN.
- Kerala corridor and an outside-Southern fixture (12952 NDLS→MMCT).
- Kasaragod–Kozhikode, Kannur–Ernakulam, Kozhikode–Kasaragod and Shoranur–Palakkad route existence.
- Missed departure, delayed but catchable departure, wrong direction, last train missed with no replacement, previous-date origin uncertainty, overnight origin-date derivation, final-destination deadline with known buffer, unknown exit/walk time, and missed-train intent.

Only **RW-001** uses live identity evidence. The other 27 are deterministic fixtures. They test app logic, not today’s running status.

## 5. Service and date handling

- **Dated discovery:** route searches send the boarding date and retain the provider’s `day_num`. A day-2 boarding derives the previous calendar date as the service origin.
- **Previous-date origin:** when the origin date cannot be confirmed, the candidate stays uncertain; it is not silently treated as today’s train.
- **Weekly / outside-Southern:** the matrix includes a weekly identity and an outside-Southern fixture. No claim is made that every weekly train runs on the test date.
- **Cancellation / no replacement:** a missed last train produces an honest “no dated direct replacement” state and leaves the rest of the day unchanged.
- **Unknown live status:** absence of live status is not treated as on time or cancelled.
- **Seat/ticket:** a dated timetable is never a seat, ticket or reservation confirmation.

## 6. Arrival deadlines

The separate `PLANSHIFT_2.5_ARRIVAL_DEADLINE_REPORT.md` documents the station-arrival vs final-destination distinction. A seven-minute station margin is not a seven-minute appointment margin. Unknown exit/walk/road time stays unknown.

## 7. Limitations

- The live route sample is five pairs on one date, not a national timetable audit.
- Loko identity and route results can be stale or incomplete; the app labels them as dated timetables and does not claim live tracking.
- RailRadar remains unconfigured. Its 42 historical probe passes are not fresh 2.5 results, and 15 remain blocked.
- No guarantee is made that a provider result will run, stop at the platform shown, or have a seat.
- The 12602 live identity is current as of this run; names and schedules can change.
