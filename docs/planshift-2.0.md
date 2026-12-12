# PlanShift 2.0 — implementation summary

> Historical: this describes the 2.0 baseline. The current release is PlanShift 2.1; see [`planshift-2.1.md`](planshift-2.1.md) for the proactive attention layer, structured transport, secure RailRadar gateway and current test results.

PlanShift 2.0 keeps the existing offline-first engine and data model, and rebuilds the experience around one question: **when the day changes, what is the next manageable step?** Standard, Calm, One-Step and Advanced all read and write the same plans. No mode creates a second source of truth.

## What changed

| Area | Before | PlanShift 2.0 |
| --- | --- | --- |
| Today | Timeline first, progress and several equal actions | One current card, one primary action, next step, completion card, undo, calm toggle and One-Step link |
| Recovery | One long form asking for every field | Guided choice → only relevant details → review; presets skip questions already answered |
| Review | Up to three plans shown as equal options | One recommended plan; alternatives under “Show other options”; protected commitments listed separately |
| Uncertainty | A missing duration or return time was rejected or forced to a number | “I don’t know yet” produces conditional guidance, keeps values unknown and saves a draft |
| Recovery drafts | Lost when leaving the screen | Autosaved in IndexedDB against plan and revision, with resume and stale warnings |
| Examples | Synthetic plans with inconsistent times | Six isolated scenarios, each with a fixed simulated clock and an optional “start at the moment of change” flow |
| Activity editor | All constraints visible at once | Four basic questions first; category, priority, buffers, windows, dependencies and resources under “More options”; unsaved work preserved |
| Settings | Mixed technical sections | Experience, Planning, Privacy and AI, Reminders, Your data, Help |
| Planner | Moved still-valid activities; described an overrun as a move | Keeps valid original intervals; reports “Extended”; respects unknown durations and resources |
| Accessibility | Keyboard basics | 44 px targets, calm mode, reduced motion, focus on route change, safe areas, reflow at 320 px, labelled hidden inputs |

## Experience options

**Standard** is the default. It shows one recommended plan, the current activity, the next step and plain-language change rows. Scores and full search details are hidden.

**Calm** is a functional toggle rather than a theme. It removes background decoration, progress counts, dots and animation, softens shadows and borders, and stops progress from being shown even when the progress preference is on. It can be combined with Standard or Advanced.

**One-Step** is a route (`/focus`) with one activity, one main button and at most three secondary actions. The main button changes with context: start, mark done, check what changed, or view the day. There is no countdown and no invented task during free time. Read-aloud appears only when the browser exposes speech synthesis.

**Advanced** adds scores, strategy and revision details, the full day list by default, and full search-limit notices. It never changes how the planner works.

## Recovery flow

1. Today or One-Step opens recovery, optionally with the current activity and a preset report.
2. The person chooses a common situation or opens “Other situations”. “I don’t know what to do” offers four low-demand routes.
3. Only the fields for that situation appear. Durations use 15/30/45/60-minute presets, another value, or “I don’t know yet”.
4. A deterministic offline phrase checker can prefill the form. AI is offered only when it is enabled in Settings, the gateway is available, and consent is recorded. Voice input appears only when the browser supports it.
5. The deterministic planner produces candidates. If a duration or return time is unknown, recovery shows what is still happening, what is at risk, what can stay, and how to resume later.
6. Review shows one plan. Accepting revalidates the candidate, records a revision and returns to Today with a completion card and undo.
7. Drafts are keyed to the plan and revision. A draft from an older revision is labelled out of date and rechecked, never applied silently.

## Planner corrections

The planner now runs a stability pre-pass that keeps an activity’s original interval when it is still valid. In the lecture example, Lunch at 12:00 and the fixed Team meeting at 16:00 stay unchanged; only the lecture is extended and dependent flexible work is placed around it.

An overrun with a known end is reported as **Extended** with the old and new end times. The explanation distinguishes the planned work length from the extra overrun, instead of claiming the work became longer.

When a duration is unknown, the planner does not invent an end time. When a resource return time is unknown, activities that need it become `resource_unknown`, and the review lists them under “Still needs a time”.

Synthetic plans use their own simulated clock for recovery and status changes. Proposal expiry is not applied to example plans, so an example does not become stale while a person is reading it.

Hard conflicts are preserved and named. The planner does not move fixed or protected commitments to make a result look valid. Infeasible results offer “Keep my plan and record what happened” rather than a false acceptance.

When the candidate search is bounded, Advanced review says that a better plan may exist outside the search limit. A partial result is described as a search outcome, not a proof of impossibility.

## Examples

| Example | Simulated time | What it demonstrates |
| --- | --- | --- |
| Lecture runs 45 minutes over | 11:15 | Extension wording, fixed lunch and meeting protection |
| Lecture overrun moves two things | 11:00 | More than one flexible activity affected |
| Water is off until 14:00 | 10:15 | Resource window respected; no 19:00 fallback |
| Water return time unknown | 10:15 | `resource_unknown`, conditional guidance |
| Appointment cancelled | 13:30 | Freed time without pressure to fill it |
| Two commitments now overlap | 13:45 | Hard conflict named, record-only path |
| Train delayed before boarding | 16:00 | 2.1 addition: delay report, live/manual distinction, protected dinner and real-alternative recovery |

Examples never replace a day that contains a real plan. They are labelled, use an example clock, and can be restarted or left from Today.

## Accessibility

Targeted at WCAG 2.2 AA: semantic headings and landmarks, a skip link, visible focus, labelled controls, text alternatives for icons, polite status announcements, keyboard-reachable dialogs with focus trapping and Escape, 44 px minimum targets, reduced-motion support, safe-area padding, `100dvh`, and layouts that reflow from 320 px to desktop. The bottom navigation is removed during Recovery, Review and One-Step so it cannot cover the main action.

Automated Playwright + axe checks cover Today, Recovery, Review and Settings and report no serious or critical violations. This is not a complete manual WCAG audit, and no claim is made that every success criterion has been verified with assistive-technology users.

## Verified results

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test` | 107 tests in 6 files pass |
| `npx playwright test` | 14 tests pass (onboarding, recovery, uncertainty, One-Step, calm, persistence, offline, history, five viewport widths, axe) |
| `npm run build` | Pass; service worker precaches 20 entries |
| Live deployment | Owner-only Manus web project; URL below |

Screenshots are in `docs/screenshots/before` and `docs/screenshots/after`. They show the previous release and the current one at 390 × 844.

## Known limitations

The app does not measure attention, fatigue or mental health, and makes no medical or clinical claim. It cannot know real travel time, traffic or how long a task will actually take. Browser notifications are only reliable while the app is open. AI help is optional and depends on a configured gateway; the offline checker covers a deliberately small set of phrases. Automated accessibility checks cannot replace manual testing with disabled people. The example scenarios are simulated product demonstrations, not research evidence.
