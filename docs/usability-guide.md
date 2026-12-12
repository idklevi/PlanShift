# PlanShift usability guide

> For everyday instructions use [`user-guide-2.1.md`](user-guide-2.1.md). This document is a moderated usability-session plan, not the product manual.

This guide is for a short moderated session with 3–5 people. It tests whether the interface is understandable and usable. It does not measure medical outcomes, attention or mental health, and it should not be described as clinical validation.

## Before the session

Use a phone-sized browser window (390 px wide) and a desktop window. Open the deployed site or `npm run preview`. Clear local data from Settings → Your data if the participant should see the welcome screen. Have a notebook with columns for task, completed without help, hesitation, comment and severity.

Read this aloud:

> PlanShift is a planning tool. We are testing the design, not you. There are no wrong answers. Please think aloud. You can stop at any time, and you do not need to share anything personal. Nothing here is medical advice.

Do not explain the interface during a task. If the person is stuck for more than about a minute, ask what they expected to happen, then help and record it.

## Tasks

| # | Task | What to observe | Pass signal |
| --- | --- | --- | --- |
| 1 | Open the site and choose a starting view | Does the welcome screen explain the purpose? Is one option clearly preselected? | Person can start without help |
| 2 | Add “Read one chapter”, 30 minutes, time can move | Are the four basic questions enough? Is “More options” clearly optional? | Activity saved without opening advanced details |
| 3 | Load “Lecture runs 45 minutes over” and find what to do next | Does the example clock make sense? Is the example clearly labelled? | Person can explain that it is not their real day |
| 4 | Report that the lecture is taking longer, then review the recommendation | Is only one plan shown? Are unchanged commitments clear? | Person can say what changes and what stays |
| 5 | Accept the plan and find the next step | Is the completion card clear? Can they undo? | Person finds Undo or the next step without help |
| 6 | Repeat task 4 but choose “I don’t know yet” | Does the guidance avoid inventing a finish time? Is “save and check later” understandable? | Person can explain that the end time is unknown |
| 7 | Leave recovery halfway, return to Today, and resume | Is the unfinished-report banner noticeable? Is it clear that nothing changed yet? | Draft resumed or deliberately discarded |
| 8 | Turn on Calm mode, then turn it off | Does the screen become quieter without losing the main action? | Toggle found and understood |
| 9 | Open One-Step and mark the current activity done | Is there one obvious button? Any pressure from a timer? | Person completes the step and notices there is no countdown |
| 10 | Change text size to Extra large and use the app at 320 px width | Does anything overlap or require sideways scrolling? | No loss of content or controls |
| 11 | Use only the keyboard: reach the main action, open a menu, close a dialog | Is focus visible? Does Escape close the dialog? | All three possible |
| 12 | Load “Train delayed before boarding” and explain what is scheduled, expected and at risk | Does the person distinguish a report from a guarantee? Do they see that dinner has not moved? | Correctly explains that the delay is reported and the connection is a warning |
| 13 | Answer the train check-in “I’m waiting”, then choose “Ask me later” | Is only one question shown? Is it clear that no schedule changed? | Answer is understood; no repeated question after snooze |
| 14 | Plan a metro journey manually when live lookup is unavailable | Is the unavailable banner honest? Are labels and optional fields usable? | Journey added and labelled manual, not live |

Optional: ask the person to turn on a screen reader and complete task 4. Record what is announced, not just whether it works visually.

## Questions after the tasks

Ask open questions first: “What was the most confusing moment?”, “What did you expect the main button to do?”, “Was there a point where you had too many choices?” Then ask them to rate ease from 1 (very hard) to 5 (very easy) for finding the next step, understanding what changed, and recovering a draft.

## Recording and reporting

Record only what was observed. Distinguish “could not find” from “did not like”. Do not convert comments into percentages with a sample this small. Report each issue with the task number, what happened, the likely cause and a proposed change. Separate blocking issues (task cannot be completed) from friction (completed with hesitation).

Do not claim that the product reduces anxiety, improves executive function, treats ADHD or provides medical benefit. Those claims require research that this guide does not provide.
