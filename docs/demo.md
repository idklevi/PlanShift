# 90-second demo script

Setup before the clock starts: open the preview on a phone-sized window, add the **Lecture overrun** sample day once, and return to Today. Have a second tab already on the same day for the stale-check moment (optional). AI needs the private demo code; keep it in the form before starting if you want the AI beat.

| Time | On screen | Say / do |
| --- | --- | --- |
| 0:00–0:10 | Today with the sample day, "Synthetic sample day" banner | "This is PlanShift. It's not a to-do list — it's what happens after the day breaks. Everything here works offline; the sample is clearly marked synthetic." |
| 0:10–0:20 | Timeline: Breakfast completed, Lecture in progress, Lunch protected, Assignment, Walk, Meeting | "Breakfast is done. The lecture is running. Lunch and the meeting are protected. The assignment is flexible, due at 3:30." |
| 0:20–0:32 | Tap **Something changed** → choose **I am running late** → pick Assignment → 25 minutes | "The lecture ran over. I only report what changed: 25 minutes late on the assignment. Nothing moves yet." |
| 0:32–0:45 | Review: three strategies, headline, "What changes", "Kept as it is", unresolved | "PlanShift calculates deterministic options locally — Familiar, Protect what matters, Lighter day. Here's what changes, what stays, and why. Completed and protected work is untouched." |
| 0:45–0:55 | Accept → Today banner "Plan updated" → tap Undo | "I approve one. It's a new revision. Undo restores the old plan as another revision — history is never deleted." |
| 0:55–1:05 | History: v1 Created, v2 Recovery, v3 Undo | "Every accepted change is auditable. I can restore any version after a confirmation." |
| 1:05–1:15 | Airplane mode / DevTools offline → reload | "Now offline. The service worker has the app shell and my day. I can still edit, report a change, calculate and accept — no network." |
| 1:15–1:25 | Settings → Export backup; History → Export .ics | "My data is mine: a JSON backup and a real .ics with stable IDs and UTC times." |
| 1:25–1:30 | AI consent sheet (optional) | "AI is optional, consent-gated, and only prefills the form — the scheduler and the safety checks stay local." |

## Recovery beats if something fails

- If AI is slow or unavailable, skip the AI beat: manual recovery is the product, and the app says so.
- If the offline reload shows the browser's offline page, the service worker was not yet controlling the page; reload once online, wait for the "ready offline" state, then repeat.
- If the sample day already exists, use **Clear this day** (confirmation shown) or add a custom activity instead; never overwrite without confirmation.

## Judge questions to be ready for

- *"What if the plan is impossible?"* Show the **Impossible constraints** sample: explicit conflict, no invented schedule, record-only option.
- *"Does it call an LLM to schedule?"* No. The planner is deterministic TypeScript; AI only interprets text, and every field is reviewable.
- *"Where is my data?"* IndexedDB on the device; no account; export/import for portability.
- *"Can it move my fixed meeting?"* No — fixed and locked work is preserved or shown as a conflict; only explicit edits change it.
