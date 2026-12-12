# PlanShift 2.5.1 — First-time usability report

**Release:** 2.5.1 (targeted patch on deployed 2.5 runtime `ff5fc16`)  
**Date:** 13 December 2026  
**Method:** Clean Playwright browser contexts with no saved storage; real app state, real identity search and real recovery logic. Only the Loko route response is mocked so the replacement fixture is deterministic.  
**Modes:** Standard, Calm and One-Step, plus explicit D-037/D-038 checks in Advanced.

## 1. Task

A first-time person had to:

1. Understand the app.
2. Create a schedule (one activity).
3. Add a real train using a partial name.
4. Open the day after departure.
5. Report the train as missed.
6. Understand the consequence.
7. Approve a replacement.
8. Find the next action.
9. Undo.

The script is `tests/acceptance/first-time-ux.spec.ts`. Raw measurements are in `qa/artifacts/planshift-2.5.1/first-time-ux-2.5.1.json`.

## 2. Results

| Measure | Standard | Calm | One-Step |
|---|---:|---:|---:|
| Completed all nine steps | Yes | Yes | Yes |
| Taps | 11 | 12 | 13 |
| Typed characters | 36 | 36 | 36 |
| Explicit decisions | 3 | 3 | 3 |
| Repeated questions | 0 | 0 | 0 |
| Navigation steps | 2 | 2 | 3 |
| Terminology issues | 0 | 0 | 0 |

Compared with the 2.5 measurement (Standard 12 taps/3 navigation, Calm 13/3, One-Step 14/4), every mode removed the **View full day** disclosure tap and one navigation step. Calm now matches Standard for navigation.

All three modes reached **“Plan updated”**, showed **“Your next step”**, and restored the original journey after **Undo**. The approval was explicit; nothing was committed before it.

## 3. What worked

- A partial name (“Chennai”) resolved to 12602 with the current identity visible before selection.
- The app asked for boarding station and destination after identity selection instead of guessing.
- The recovery panel showed a recommended replacement, the reason it was recommended, the final-destination deadline and the latest safe station arrival.
- The review screen showed exactly what would change before approval.
- The replacement was staged, then committed atomically; Undo restored the original journey.
- Standard now asks for **one total time from the station to the destination**; the detailed exit/walk/road/accessibility breakdown remains available in Advanced.
- At 10:35, a passed-departure journey keeps a direct question with **I boarded**, **I missed it**, **I’m still waiting**, **It is delayed** and **Answer later** in every mode.

### 3.1 Final information hierarchy

The last refinement keeps the same functionality but changes what a person sees first when something has gone wrong. On a populated Calm day at 10:35, the recovery question now begins immediately below the compact date header at y=234px instead of y=653px at 390px, and y=683px at 320px. Creation controls and Undo follow the question rather than preceding it.

The date strip now contains the only date input, between the previous/next controls, so the separate date card is gone. The persistent Undo banner became a 56px row with a direct **Undo** button and a 44px **What undo does** disclosure. Notifications render in their own row at the top of `main` rather than floating over content; at 390px the notification ends at y=131px while bottom navigation begins at y=764px.

All five factual responses use the same secondary button treatment. The heading and transport summary show the verified identity as **12602 · Malabar Express** when a service name is available. Calm keeps the critical sentence “The scheduled departure has passed. That does not prove you missed it.” visible, with the longer explanation behind **Full detail**. At 320px the date label shortens to **Sun, Dec 13**, the duplicate time chip collapses into the eyebrow, and the key **I missed it** action remains visible without horizontal overflow.

Evidence: `qa/artifacts/planshift-2.5.1/hierarchy-results-2.5.1.json`; before/after screenshots for 390px and 320px; `tests/acceptance/information-hierarchy-2.5.1.spec.ts` (4/4 local and deployed).

## 4. Defects found and fixed

### D-037 — Journey creation was hidden on a populated day (P2, fixed)

The only visible journey path was inside the collapsed **View full day** section. The primary surface now has one compact **Add activity / Plan a journey** row outside that disclosure. It is keyboard reachable (the regression test opens it with Enter), screen-reader named, visible in Standard, Calm, One-Step and Advanced, and supports adding two journeys in the same day. The duplicate journey button inside the advanced toolbar was removed.

Evidence: `qa/artifacts/planshift-2.5.1/before-2.5-d037-populated.png` and `after-2.5.1-d037-populated.png`.

### D-038 — Calm missed-train recovery was not deterministic (P1, fixed)

At 10:35 the ordinary catch prompt could render, but the old measurement checked visibility without waiting, so the Calm run recorded a false negative. More importantly, recovery depended on one time-windowed prompt: after the four-hour catch window there was no stable journey follow-up, and delay reporting was not on the primary journey card.

The fix adds `unansweredTransportAttention`, a deterministic follow-up from the scheduled departure through six hours, with all five actions. It outranks routine activity prompts but never a cancellation or diversion. Time passing is explicitly **not** proof that the train was missed. A check-in for boarding or a missed report stops the question repeating.

Evidence: `qa/artifacts/planshift-2.5.1/before-2.5-d038-calm-recovery.png` and `after-2.5.1-d038-calm-recovery.png`; `tests/acceptance/experience-parity-2.5.1.spec.ts`.

The explicit regressions cover 09:59, 10:00, 10:01, 10:31 and 11:30; Standard, Calm, One-Step and Advanced; reload; background resume; offline; two unresolved journeys; and answered-check-in deduplication.

### D-039 — Arrival-chain entry required scheduling expertise (P2, fixed)

Standard no longer shows four expert fields plus a separate buffer. It asks one plain-language total, offers **No transfer needed — the station is my final destination**, and leaves a blank as unknown. Entering 0 is explicit. Advanced retains the detailed breakdown and personal buffer. The domain calculation is unchanged, and the 19 arrival/candidate unit tests and 28-case matrix still pass.

### D-040 — Arrival-deadline report wording (P3, fixed)

The report now states that a 20:00 arrival with a 10-minute chain against a 20:07 appointment is **3 minutes too late**, with latest safe station arrival **19:57**. It no longer confuses the 10-minute transfer duration with lateness. The report also distinguishes a Loko dated timetable search, a user-initiated running-status check and continuous live tracking (not implemented).

## 5. Safety behaviours preserved

- No mutation before approval: the original journey remained until “Use this plan”.
- Atomic commit: the review screen showed the change set before commit.
- Safe cancellation: “Keep my original plan” remained available.
- Correct Undo: the original journey reappeared after Undo.
- Protected/completed activities: the review showed what changed and kept the meeting’s protected/fixed status explicit.
- Unknown transfer: a blank total makes the final destination uncertain, not reachable; the app does not invent a duration.
- Explicit no-transfer: checking the option saves zeros deliberately, not as a fallback for missing data.
- Honest reservation requirement: the replacement remained a dated timetable, not a seat or ticket.

## 6. Accessibility and devices

No physical Android/iPhone, TalkBack or VoiceOver session and no human participant were available. No participant validation is claimed. Automated Chromium, Firefox and WebKit accessibility checks are reported separately, and the reproducible manual checklist is in `docs/PLANSHIFT_2.5_ACCESSIBILITY_DEVICE_CHECKLIST.md`.

## 7. Limits

- The test is a scripted clean-profile flow, not a moderated usability study.
- The Loko route response is mocked; identity matching, app state, review and Undo are real.
- The 36 typed characters include the activity name, start time, partial train name and one arrival total.
- Tap counts are a proxy for effort, not a complete cognitive-load measure.
- Physical-device and assistive-technology validation remains explicitly pending.
