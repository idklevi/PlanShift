# PlanShift 2.0 demo script

> For the current release use [`planshift-2.1-demo.md`](planshift-2.1-demo.md), which adds proactive check-ins, structured journeys and train-delay recovery. This 2.0 script remains as historical material.

A five-minute run for a phone-sized browser. Every example is isolated and uses a simulated clock. The point is not that the app is clever; it is that a changed day becomes one understandable next step.

## 0:00 — Opening

> Most planning apps assume the plan will hold. PlanShift starts from the moment it does not. It is an offline-first recovery assistant: when something changes, it protects what matters, shows one recommended way forward, and changes nothing until you approve it.

Show Today with the example loaded. Point to the example banner: the clock says 11:15 because this is a practice day, not the real schedule.

## 0:45 — The situation

Open Recovery from the lecture example. Do not fill in a long form. Choose “This is taking longer”. Point out that the activity and a 45-minute overrun are already selected.

> The guided flow asks only what it needs. If I do not know how long it will take, I can say so.

Choose “I don’t know yet” and press “Find a way forward”. Show the guidance screen: the lecture is still in progress, Lunch and the Team meeting are at risk, and the app does not invent a finish time. Offer “Save and check later”. Then go back and choose 45 minutes.

## 2:00 — One recommendation

Press “Find a way forward” again. On Review, point to the headline “Only one thing needs to change.” Show “Stays unchanged” with Lunch and Team meeting, then “What changes” with Lecture marked **Extended** and the new end time.

> Other strategies exist, but they are under “Show other options”. The default is one decision, not a menu.

Open the alternatives briefly, then close them. Mention that Advanced mode adds scores but does not change the result.

## 3:00 — Approval and undo

Press “Use this plan”. Today shows a completion card with the next step, After that, Undo and “Continue in One-Step”. Press Undo once, then show that the previous schedule is back.

> Nothing was saved until I approved it, and the approval is reversible.

## 3:45 — One-Step and Calm

Load the example again and open One-Step. Show the single card and single main button. Point out the absence of a countdown, and that “I need more time” and “I can’t do this now” are secondary.

Return to Today and turn on Calm. Show the softer surfaces and hidden progress. Turn it off.

## 4:30 — Close

> Under the surface: a deterministic planner, an independent validator, IndexedDB, a service worker and an optional AI helper that never schedules. The offline path always works. This is a planning tool, not a medical device, and these examples are demonstrations rather than clinical evidence.

## Backup plan if the network fails

The PWA is offline after the first visit. If the deployed site is unreachable, run `npm run preview` locally. If AI is unavailable, say so and use the offline phrase checker or the guided choices; do not imply that AI is required.

## Things not to claim

Do not say the app reduces anxiety, treats ADHD, improves executive function or has been clinically validated. Do not call the examples real user results. Do not promise background reminders when the app is closed.
