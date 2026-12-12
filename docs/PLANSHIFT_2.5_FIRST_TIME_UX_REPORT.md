# PlanShift 2.5 — First-time usability report

**Release:** 2.5  
**Date:** 13 December 2026  
**Method:** Clean Playwright browser contexts with no saved storage; real app state, real identity search and real recovery logic. Only the Loko route response is mocked so the replacement fixture is deterministic.  
**Modes:** Standard, Calm and One-Step.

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

The script is `tests/acceptance/first-time-ux.spec.ts`. Raw measurements are in `qa/artifacts/planshift-2.5/first-time-ux-2.5.json`.

## 2. Results

| Measure | Standard | Calm | One-Step |
|---|---:|---:|---:|
| Completed all nine steps | Yes | Yes | Yes |
| Taps | 12 | 13 | 14 |
| Typed characters | 38 | 38 | 38 |
| Explicit decisions | 3 | 3 | 3 |
| Repeated questions | 0 | 0 | 0 |
| Navigation steps | 3 | 3 | 4 |
| Terminology issues | 1 | 2 | 1 |

All three modes reached **“Plan updated”**, showed **“Your next step”**, and restored the original journey after **Undo**. The approval was explicit; nothing was committed before it.

## 3. What worked

- A partial name (“Chennai”) resolved to 12602 with the current identity visible before selection.
- The app asked for boarding station and destination after identity selection instead of guessing.
- The recovery panel showed a recommended replacement, the reason it was recommended, the final-destination deadline and the latest safe station arrival.
- The review screen showed exactly what would change before approval.
- The replacement was staged, then committed atomically; Undo restored the original journey.
- The 10-minute arrival chain (exit 5 + walk 5 + road 0) was visible and editable; the replacement arrived exactly at the latest safe station arrival.

## 4. Friction found

### D-037 — “Plan a journey” is hidden after an activity exists (P3, open)

Once the day has an activity, the main day surface no longer shows the empty-state journey action. The only path is to discover and expand **“View full day”**. Every measured flow needed one extra disclosure and one extra navigation step. This is not a data-loss or safety defect, but it is a real first-time discoverability problem. Recommendation: add a compact **Add journey** action to the main day surface without removing the advanced toolbar.

### D-038 — Calm mode did not consistently expose “I missed it” after departure (P3, open)

In the Calm run, the missed-train action was not visible after reloading at 10:35 for a 10:00–10:30 journey; Standard and One-Step exposed it. The flow still completed after opening the relevant surface. Recommendation: keep the missed action on the Calm journey card when departure has passed.

### Minor terminology observations

- “View full day” is a disclosure label, not a journey action; a first-time user may not connect it to adding a train.
- Provider/date language is present but is not repeated excessively: no flow hit the repeated-question threshold.
- One-Step focus mode is understandable (“Back to the day”), but it adds one navigation step to the same task.

## 5. Safety behaviours preserved

- No mutation before approval: the original journey remained until “Use this plan”.
- Atomic commit: the review screen showed the change set before commit.
- Safe cancellation: “Keep my original plan” remained available.
- Correct Undo: the original journey reappeared after Undo.
- Protected/completed activities: the review showed what changed and kept the meeting’s protected/fixed status explicit.
- Unknown transfer: a blank exit/walk field makes the final destination uncertain, not reachable.
- Honest reservation requirement: the replacement remained a dated timetable, not a seat or ticket.

## 6. Accessibility and devices

No physical Android/iPhone, TalkBack or VoiceOver session and no human participant were available. No participant validation is claimed. Automated Chromium, Firefox and WebKit accessibility checks are reported separately, and the reproducible manual checklist is in `docs/PLANSHIFT_2.5_ACCESSIBILITY_DEVICE_CHECKLIST.md`.

## 7. Limits

- The test is a scripted clean-profile flow, not a moderated usability study.
- The Loko route response is mocked; identity matching, app state, review and Undo are real.
- The 38 typed characters include the activity name, start time, partial train name and four arrival-chain numbers.
- Tap counts are a proxy for effort, not a complete cognitive-load measure.
