# PlanShift 2.5 — Arrival-deadline validation

**Release:** 2.5  
**Validation date:** 13 December 2026  
**Scope:** Railway replacement and journey-entry deadlines, not live train tracking.

## 1. What was wrong

The 2.4/early-2.5 candidate logic reduced the whole arrival problem to one `transferBufferMin`. A train reaching the station at 20:00 with a seven-minute buffer was therefore treated as reaching a 20:07 appointment. That is not the same event. A passenger still has to leave the platform, exit the station, walk or take road transport, and may need extra time for mobility or accessibility.

The UI also had no place to enter those components, so even the corrected calculation would have remained unknown for every user-created journey.

## 2. Corrected model

PlanShift now distinguishes:

| Component | Field | Meaning |
|---|---|---|
| Train arrival | `scheduledArrival` | The time the train reaches the station/platform. |
| Station exit | `stationExitMin` | Platform to station exit. |
| Walking | `walkToDestinationMin` | Station exit to the final destination. |
| Road transfer | `roadTransferMin` | Auto, bus or other road leg. |
| Accessibility / mobility | `accessibilityBufferMin` | Extra time for stairs, ramps, assistance, luggage or reduced walking speed. |
| User buffer | `transferBufferMin` | The person’s own spare time, retained separately. |

The recovery panel computes:

```
latest safe station arrival = final-destination deadline − known arrival-chain minutes
```

The deadline basis is explicit:

- **`final-destination`** when a downstream activity gives the real appointment time.
- **`station`** when the person only stated a station deadline.
- **Unknown** when exit, walking or road transfer is missing. PlanShift does not fill a missing value with zero.

A zero user buffer no longer implies a zero transfer. A seven-minute station margin no longer establishes that a seven-minutes-later appointment is reachable.

## 3. Worked examples

### 3.1 Seven-minute station margin

- Train arrival: **20:00**
- Appointment: **20:07**
- Known chain: exit 5 + walk 5 + road 0 = **10 minutes**
- Latest safe station arrival: **19:57**

The 20:00 arrival is **3 minutes too late** for the final destination: the latest safe station arrival is 19:57 and the train arrives at 20:00. It may still be a valid arrival at the station, but PlanShift does not call the appointment reachable. The 10-minute chain is the transfer time, not the lateness.

### 3.2 Station-only deadline

- Person says: “I need to reach the station by 20:00.”
- Deadline basis: **station**
- A train arriving at **19:58** is assessed against 20:00 only.

PlanShift does not invent an exit/walk chain for a station-only deadline, and it does not silently convert the station deadline into an appointment deadline.

### 3.3 Unknown transfer

- Train arrival: **20:00**
- Appointment: **20:07**
- Exit and walking fields: blank

The candidate is **uncertain**, not feasible. The recovery panel says that exit, walking or road transfer is unknown and that it will not claim the final destination is reachable.

### 3.4 Complete chain

- Arrival: **20:00**
- Exit 3 + walk 4 + road 0 + accessibility 0 = **7 minutes**
- Appointment: **20:07**

The chain is complete and the latest safe station arrival is 20:00. The candidate can be treated as conditionally feasible, still subject to the timetable, ticket and service-date checks.

## 4. Implementation

| File | Change |
|---|---|
| `src/domain/schemas.ts` | Optional `stationExitMin`, `walkToDestinationMin`, `roadTransferMin`, `accessibilityBufferMin`. |
| `src/domain/railCandidates.ts` | `deadlineBasis`, `arrivalChain`, `latestStationArrival`, `arrivalChainTotalMin`; unknown chain handling; station deadline preserved. |
| `src/components/TransportRecoveryPanel.tsx` | Builds the chain from saved fields; shows final-destination vs station deadline, latest safe station arrival and unknown-transfer warning. |
| `src/screens/JourneyPlanner.tsx` | Standard view asks for one plain-language total and an explicit “No transfer needed” option; Advanced keeps the detailed exit/walk/road/accessibility breakdown. Blank means unknown; saves only entered values; zero is explicit. |

### 4.1 Data-source distinctions

| Mode | What it means | What it does not mean |
|---|---|---|
| Loko dated timetable search | A user-initiated search of the published timetable for a specific date and exact station pair. | Continuous tracking or proof that the train is running. |
| Loko running-status check | A separate user-initiated check of the current reported running status for one saved service. The result is timestamped, cached briefly and labelled live or not live. | Background polling, automatic monitoring or a guarantee of the next platform. |
| Continuous live tracking | Real-time position updates without the person asking. | **Not implemented.** PlanShift does not poll providers or promise background notifications. |

## 5. Tests

Six focused tests were added to `tests/unit/railCandidates.test.ts`:

1. A station arrival shortly before an appointment is not proof the final destination is reachable.
2. The latest safe station arrival is used after exit, walking and road transfer.
3. Final-destination reachability stays unknown when exit and walking time are unknown.
4. A zero user buffer does not create a zero transfer.
5. A station deadline remains a station deadline.
6. A complete exit/walk/road breakdown is accepted without an unknown-transfer warning.

The full unit suite is **200/200 passing**. The 28-case railway acceptance matrix is **28/28 passing**, including the arrival/deadline scenarios. The clean-profile UX flow enters a known 10-minute chain and receives a replacement whose arrival exactly meets the latest safe station arrival; the flow completes in Standard, Calm and One-Step modes.

## 6. Limits

- The fields are user estimates, not measured walking times. PlanShift does not claim accessibility routing.
- A complete chain still does not confirm a seat, platform, lift availability or a running train.
- The live provider does not return a walking/transfer time. The app does not invent one.
- No human participant or physical-device measurement was performed. The reproducible manual checklist is in `docs/PLANSHIFT_2.5_ACCESSIBILITY_DEVICE_CHECKLIST.md`.
