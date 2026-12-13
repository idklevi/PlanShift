# PlanShift PPT Generation Prompt

You are an award-winning presentation designer, product storyteller, and pitch coach. Create a polished, investor- and judge-ready 16:9 PowerPoint deck for **PlanShift**, a real deployed product, not a concept mockup.

The deck must feel like a premium product launch crossed with a hackathon-winning demo: clear, confident, visual, emotionally intelligent, and technically credible. The goal is to make judges understand the product in under one minute, believe it in three minutes, and remember it after the room clears.

## 1. Mission

Build a **15–17 slide deck** that answers, in this order:

1. What painful moment does PlanShift solve?
2. What is the product, in one sentence?
3. Who is it for, and why would they use it?
4. How does it work end to end?
5. What can it actually do today?
6. Why is this different from a calendar, reminder app, todo list, maps app, or AI chatbot?
7. How do we know it works?
8. Why is now the right time, and what is the winning vision?

The deck must not be a feature dump. Every slide must earn its place with one clear message, one strong visual, and a short line a judge could repeat.

## 2. Source of truth

Product: **PlanShift 2.5.1**

Live site: **https://planshift-aswqea7c.manus.space**

Category: **offline-first, disruption-first plan recovery PWA**

One-line description: **PlanShift is a recovery-first daily assistant that notices when the day changes, asks one contextual question, computes a safe alternative, and changes nothing until the user approves it.**

Tagline options, in order of preference:

- **When the day breaks, don’t just get notified. Get a way forward.**
- **The plan recovery layer for real life.**
- **Keep the day you actually have.**

Use the first tagline on the title slide. Use the others as section dividers or closing lines.

## 3. Audience and win condition

Primary audience: **hackathon judges, product leaders, investors, and potential pilot partners.**

Secondary audience: **students, daily commuters, caregivers, neurodivergent users, and anyone whose day is frequently disrupted by delays, overruns, unreliable resources, or overlapping fixed commitments.**

The deck must win on four dimensions:

- **Clarity:** a judge can explain the product after one slide.
- **Credibility:** every claim is tied to working software, a test, or an explicit limitation.
- **Differentiation:** PlanShift is not another planner; it is a recovery engine.
- **Desire:** the audience wants to try the train example immediately.

Do not write generic startup language. Do not use “revolutionary,” “game-changing,” “seamless,” or “leverage.” Use concrete language: “the train is late,” “the pickup cannot move,” “the plan is still valid,” “nothing changes until you approve.”

## 4. Non-negotiable factual guardrails

Follow these rules exactly. Credibility is part of the design.

- PlanShift is a **real deployed PWA** at the URL above, not an APK, WebView, or static mockup.
- The recovery engine is **deterministic and local**. AI is optional, off by default, consent-gated, and cannot bypass validation.
- The app is **approval-first**: nothing moves, completes, or is marked missed until the user answers or approves a reviewed plan.
- The clock alone never completes an activity, marks a train missed, or rewrites the day.
- Fixed and protected commitments are preserved unless the user explicitly changes them. If no valid plan exists, the app says so instead of forcing a change.
- The app supports **seven transport modes**: train, metro, water metro, bus, walk, road, and multimodal.
- The app supports **eleven disruption kinds**: missed, delay, cancelled, rescheduled, overrun, resource unavailable, new commitment, reduced capacity, location change, interrupted, and other.
- The recovery engine uses **three strategies**: Keep things familiar, Protect important commitments, and Make today lighter.
- The app has **four experience options**: Standard, Calm, One-Step, and Advanced. Calm reduces decoration and pressure; One-Step shows one activity and one main action; Advanced exposes scores and detailed search information.
- **Nine isolated example days** exist, including the two train examples. They use a simulated clock and are clearly labelled.
- The train example “Missed train, replacement preloaded” uses **12625 Kerala Express** and a synthetic preloaded **16629 Malabar Express** replacement. The data is labelled “Example timetable — not live” and “Synthetic demonstration data.” It is not a live provider claim.
- The train example “Train delayed before boarding” uses a reported 25-minute delay on **12625 Kerala Express**, a fixed 19:00 dinner, and a synthetic preloaded **16629 Malabar Express** replacement. If a live lookup returns no alternative, the app keeps the labelled preloaded replacement visible with an explicit notice.
- Live rail lookups are **user-initiated** through Loko where available. Do not describe the app as continuously tracking trains.
- The optional RailRadar gateway is implemented, but a RailRadar server key is **not configured** on the deployed static site. Do not claim live RailRadar data.
- Cached, dated, manual, synthetic, and live data must be described differently. Never present a timetable as live tracking or a guaranteed seat.
- Notifications are foreground reminders plus best-effort background check-ins where the browser supports them. Do not promise guaranteed alarms when the app is closed.
- Do not claim ticket booking, automatic travel-time estimation, cross-device sync, or push notifications as implemented.
- Do not claim human accessibility validation. Automated accessibility checks were run; physical-device and screen-reader validation remain pending.
- No account, analytics, or background upload. Plans, journeys, routines, and history live in the browser’s IndexedDB.
- Do not use fake customer logos, fake investor logos, fake press quotes, or invented market-size numbers.
- If a number is not supplied in this prompt, either omit it or label it as an assumption.

### 4.1 Preloaded example library

The app contains **nine isolated example days**. Every example uses its own simulated clock, is clearly labelled as synthetic, and runs through the real deterministic engine. Do not reduce the deck to the train example. Show that the same product handles travel, overlapping commitments, overruns, resource uncertainty, cancellation, and impossible conflicts.

Use these examples accurately:

| # | Example name | Scenario | What the user learns | Deck use |
|---|---|---|---|---|
| 1 | **Lecture runs 45 minutes over** | A 9:00 lecture is still going at 11:15. Lunch and a fixed meeting must stay. | The lecture ends at 11:45; lunch stays at 12:00. | Simple overrun recovery |
| 2 | **Lecture overrun moves two things** | A 45-minute lecture overrun pushes a flexible assignment and a walk; lunch and a 4:00 meeting stay fixed. | The assignment moves after lunch; fixed commitments stay put. | Knock-on effects and dependency handling |
| 3 | **Water is off until 2:00 PM** | Washing clothes needs water; hanging laundry depends on the wash; lunch is protected. | Wash starts after 2:00 PM, then laundry; lunch stays at 1:00 PM. | Resource-aware recovery |
| 4 | **Water is off, return time unknown** | Water is unavailable and nobody knows when it returns. | Washing stays unresolved; everything that does not need water can stay. PlanShift does not invent a return time. | Uncertainty handled honestly |
| 5 | **Appointment is cancelled** | A 2:00 PM appointment is cancelled; the free hour is allowed to stay free. | The hour becomes free; nothing else is rearranged. | Cancellation without busywork |
| 6 | **Two fixed commitments overlap** | A rescheduled appointment lands on top of a client meeting. | The overlap is shown explicitly; the user decides what to change or records it as it is. | Impossible conflict, no invented fix |
| 7 | **Prep runs over into school pickup** | A 3:00 PM presentation prep block runs 25 minutes over and collides with the 3:30 PM school pickup. | The pickup stays at 3:30; the flexible prep moves after it; dinner stays unchanged. | Protection of a hard family commitment |
| 8 | **Missed train, replacement preloaded** | The user misses the 12625 Kerala Express. A synthetic 16629 Malabar Express replacement is preloaded for 17:30–18:30; dinner is fixed at 19:00. | Review the replacement, keep dinner fixed, approve, and Undo. | Five-minute flagship demo |
| 9 | **Train delayed before boarding** | A reported 25-minute delay on 12625 Kerala Express makes the fixed 19:00 dinner connection tight. A synthetic 16629 Malabar Express replacement is preloaded for 16:45–18:20. | The check-in flags the connection and shows a labelled replacement; nothing moves until approval. | Delay, connection risk, and live-search fallback |

**Example rules for the deck:**

- Use at least **four different examples** across the main slides, not only the train.
- Put the train examples on the transport/demo slides.
- Put the school-pickup and lecture-overrun examples on the recovery-engine and “protect what matters” slides.
- Put the unknown-water example on the uncertainty slide or appendix.
- Put the impossible-overlap example on the “no invented fix” slide.
- Put the full nine-example matrix in the appendix, with a small “what it proves” line for each.
- Never imply that an example is the user’s real schedule. Use the app’s own labels: “Example day — not your real schedule,” “Synthetic demonstration data,” and “Example timetable — not live.”

## 5. Visual direction

Use the product’s existing **neo-brutalist, warm, optimistic design identity**:

- Background: warm cream or paper white, not pure white.
- Ink: near-black for text and 2–3 px borders.
- Primary accent: sunshine yellow.
- Secondary accents: coral red, sky blue, mint, and lavender, used sparingly.
- Cards: thick black borders, subtle offset shadows, 12–16 px rounded corners.
- Typography: a bold geometric sans for headlines, a clean sans for body, and a mono font for small labels, test counts, and technical details.
- Layout: generous whitespace, strong left alignment, one idea per slide, large numbers, simple diagrams.
- Imagery: use real app screenshots and clean device mockups. Avoid generic stock photos of people smiling at laptops.
- Motion: subtle only. The deck is static; use arrows, numbered steps, and before/after panels to imply movement.
- Tone: calm confidence. The product is for stressful moments; the deck should not feel stressful.

Recommended palette:

- Cream `#F7F1E5`
- Ink `#141414`
- Yellow `#F5C518`
- Coral `#E85D4A`
- Sky `#A9D6E5`
- Mint `#BFD8B8`
- Lavender `#C7B8EA`

Use the yellow as the “action” color, coral for risk or “before,” mint for “safe/after,” and sky for informational states.

## 6. Narrative arc

The deck should follow this emotional and logical arc:

1. **Recognition:** “My day breaks all the time.”
2. **Frustration:** “My calendar records the plan, but it cannot repair it.”
3. **Insight:** “The valuable moment is after the disruption, not during planning.”
4. **Relief:** “PlanShift asks one question and gives me a safe next step.”
5. **Trust:** “It protects what cannot move and explains what will change.”
6. **Proof:** “It works offline, across modes, with real tests.”
7. **Belief:** “This should be the recovery layer for every day.”

## 7. Slide-by-slide specification

Create the following slides. Keep body copy short enough to present; put detail in speaker notes.

### Slide 1 — Title

**Headline:** PlanShift

**Subheadline:** When the day breaks, don’t just get notified. Get a way forward.

**Eyebrow:** Offline-first disruption recovery PWA · TechX CogniCraft 2026

**Visual:** Large PlanShift mark or app icon, one phone mockup showing the Today screen, cream background, yellow accent bar. Include the live URL in small type.

**Speaker note:** PlanShift is not a calendar. It is the layer that helps after the calendar stops being true.

### Slide 2 — The problem

**Headline:** Real days do not stay on schedule.

**Body:** Three everyday failures:

- The train is delayed and the fixed dinner is now at risk.
- A lecture runs over and collides with school pickup.
- The water is off, and nobody knows when it returns.

**Kicker:** Calendars record the plan. Reminders tell you the plan is late. Neither one repairs the day.

**Visual:** Three small “before” cards with a red risk tag: DELAYED, OVERRUN, UNAVAILABLE. Use a timeline that visibly breaks.

### Slide 3 — The insight

**Headline:** The moment that matters is after something changes.

**Body:** Planning tools optimize the calm before the day. PlanShift optimizes the ten minutes after the day breaks.

**Three-step visual:**

1. Notice the right moment.
2. Ask one question.
3. Offer one safe way forward.

**Kicker:** Less cognitive load. Fewer bad decisions. Nothing changed without consent.

### Slide 4 — What PlanShift is

**Headline:** A recovery-first daily assistant.

**Body:** PlanShift notices a disruption, understands the constraints, computes alternatives, and presents a reviewable plan. The user stays in control.

**Four proof chips:**

- Offline-first
- Approval-first
- Deterministic
- Cognitively accessible

**Visual:** A simple loop: PLAN → NOTICE → ASK → RECOVER → REVIEW → APPROVE/UNDO.

### Slide 5 — Who it is for

**Headline:** Built for people whose days move.

**Four persona cards:**

- **Students and young professionals:** classes, commutes, deadlines, and overlapping commitments.
- **Parents and caregivers:** fixed pickups and appointments that cannot silently move.
- **Neurodivergent and cognitively overloaded users:** one question at a time, low-pressure modes, clear next actions.
- **Daily commuters in India:** trains, metro, water metro, buses, and the uncertainty that comes with them.

**Kicker:** The product is horizontal, but the first wedge is high-frequency, multi-commitment days with rail and fixed deadlines.

### Slide 6 — How it works

**Headline:** From disruption to a safe next step.

**Six-step horizontal workflow:**

1. **Plan:** Add fixed or flexible activities, durations, dependencies, resources, deadlines, and journeys.
2. **Notice:** The attention layer evaluates the current moment and surfaces at most one relevant check-in.
3. **Ask:** The user answers one contextual question: waiting, boarded, missed, delayed, still working, or something else.
4. **Recover:** The deterministic engine generates candidates using three strategies, then validates every candidate against hard constraints.
5. **Review:** The user sees what changes, what stays, what is unresolved, and why the recommendation was chosen.
6. **Approve or undo:** The plan is committed atomically only after approval. The original is preserved in history, and Undo restores it.

**Visual:** A bold six-step timeline with small icons. Put “Nothing changes before approval” in a yellow callout under step 6.

### Slide 7 — The user flow

**Headline:** One question. One review. One decision.

**Flow:**

Open Today → See the prioritized check-in → Answer → Review the recommended recovery → Approve → See “Plan updated” → Undo if needed.

**Proof line:** A first-time scripted flow completes the full journey in **11–13 taps** across Standard, Calm, and One-Step, with **three explicit decisions** and **zero repeated questions**.

**Visual:** A phone-frame sequence with four screens: check-in, recovery panel, review, confirmation. Use arrows, not a wall of text.

### Slide 8 — The daily experience

**Headline:** The right action, before the scroll.

**Feature blocks:**

- **Today dashboard:** compact date navigation, current or next activity, one primary action, coming up, full-day view.
- **One prioritized check-in:** transport problems outrank routine prompts; dismissed or answered questions do not repeat for the same plan revision.
- **Passed-departure intelligence:** after a scheduled departure, the app asks a direct question; time passing is not treated as proof that the user missed the train.
- **Undo without clutter:** a compact Undo row with a plain-language “What undo does” disclosure.
- **Creation stays discoverable:** Add activity and Plan a journey remain reachable on populated days.

**Visual:** Large Today screenshot at 390 px, with three annotated callouts: “one question,” “one primary action,” “Undo is still visible.”

### Slide 9 — The recovery engine

**Headline:** A planner that can explain itself.

**Left column — inputs:**

Eleven disruption types, fixed and flexible activities, priorities, dependencies, resources, deadlines, allowed windows, travel buffers, and downstream commitments.

**Middle column — computation:**

- Three strategies: Keep things familiar; Protect important commitments; Make today lighter.
- Candidate generation and scoring.
- Independent validation against completed work, locked or fixed items, overlaps, dependencies, resources, horizon, past moves, and arrival deadlines.
- At most three options, with one clear recommendation.

**Right column — output:**

What changes, what stays unchanged, what is still unknown, why this option was chosen, and what to do if no valid plan exists.

**Kicker:** If the day is impossible, PlanShift says it is impossible. It does not invent a fix.

**Visual:** Three-column “Inputs → Validator → Review” diagram. Put the validator in a thick black box like a safety gate.

### Slide 10 — Transport and rail recovery

**Headline:** A delayed train is not a generic reminder.

**Feature blocks:**

- Seven modes: train, metro, water metro, bus, walk, road, multimodal.
- Structured journeys: stations, legs, service number and name, reservation details, scheduled/expected/actual times, boarding and transfer buffers, service start date, overnight arrivals, and downstream links.
- Train identity search by number, name, alias, typo, Malayalam, and station/city route.
- Exact identity integrity: fuzzy matching cannot overwrite an explicitly selected train; no match is shown when a number is unknown.
- Rail recovery: live status where available, alternative search, feasibility checks, final-destination deadline, latest safe station arrival, and downstream connection warnings.
- Provenance-aware labels: manual, live, cached, dated timetable, official static, or synthetic.
- Demo safety net: the train examples use a clearly labelled preloaded 16629 Malabar Express replacement, so a demo never looks like a broken API.

**Kicker:** The app does not pretend a timetable is live tracking, a seat, or a guarantee.

**Visual:** Split screen. Left: train check-in with delay and dinner at risk. Right: preloaded replacement panel with “Example timetable — not live.” Use the real screenshot.

### Slide 11 — Advanced features

**Headline:** Depth when you want it. Calm when you don’t.

Create a 12-card feature map:

1. **Standard:** one clear recommendation.
2. **Calm:** less decoration, fewer counts, less pressure.
3. **One-Step:** one activity and one main action.
4. **Advanced:** scores, full search detail, and expert fields.
5. **Routines:** save a set of activities and apply it to another day.
6. **History:** inspect revisions, restore an earlier version, and keep an audit trail.
7. **Focus mode:** the next action without the whole day.
8. **Backup and restore:** JSON export/import with replace or merge.
9. **Calendar:** `.ics` export and bounded import.
10. **Reminders:** foreground notifications plus best-effort background check-ins where supported.
11. **Accessibility:** native controls, keyboard operation, focus management, 320 px reflow, text scaling, reduced motion, color intensity.
12. **Installable PWA:** full-screen, offline app shell, prompt-based updates.

**Kicker:** Same data and engine across every mode. No feature silo.

### Slide 12 — Why PlanShift is different

**Headline:** Recovery, not reminders.

Use a four-column comparison table:

| Tool | What it does | What it misses |
|---|---|---|
| Calendar | Records the plan | Cannot repair a broken day |
| Reminder app | Notifies you | Does not compute an alternative |
| Todo list | Tracks tasks | Ignores time, travel, and dependencies |
| AI chatbot | Gives advice | Cannot guarantee constraints, approval, or offline behavior |
| **PlanShift** | **Notices, computes, explains, and asks for approval** | **Built for the moment after the plan breaks** |

**Kicker:** The moat is not a chat box. It is the combination of a deterministic constraint solver, transport context, approval-first UX, and local-first trust.

### Slide 13 — Effectiveness and evidence

**Headline:** Tested like a product, not a pitch.

Use large metric cards:

- **214/214** unit and integration tests passing.
- **23/23** Playwright end-to-end tests in Chromium, Firefox, and WebKit.
- **0** serious or critical axe accessibility violations on tested screens.
- **320 px** reflow verified; check-in visible without scrolling on populated days.
- **11–13 taps** and **3 explicit decisions** in the first-time flow.
- **28/28** railway acceptance matrix cases; **13/13** ambiguous train-selection cases with zero wrong silent selections.
- **3/3** live Loko release-gate workflows passed where configured.

**Important caption:** These are automated and scripted results. No human accessibility study or physical-device validation is claimed.

**Visual:** Big numbers on cream cards, with a small “what this means” line under each. Do not turn this into a spreadsheet.

### Slide 14 — Trust, privacy, and architecture

**Headline:** Local-first by default. Honest by design.

**Four trust pillars:**

- **Your data stays local:** IndexedDB, no account, no analytics, no background upload.
- **AI is optional:** off by default, consent-gated, bounded, and never allowed to bypass validation.
- **Every change is reviewable:** atomic commit after approval, revision history, Undo, and restore.
- **Provider keys stay server-side:** optional gateway with validation, caching, rate limits, and safe errors.

**Architecture strip:** React 19 · strict TypeScript · Vite 7 · Dexie/IndexedDB · Zod 4 · Luxon · Workbox PWA · Vitest · Playwright.

**Visual:** Simple three-layer diagram: “Local plan + deterministic engine” → “Optional provider gateway” → “User-approved revision.” Keep it clean; do not show a server rack.

### Slide 15 — Nine ways a day can break

**Headline:** Nine scenarios. One recovery engine.

Create a 3×3 grid of compact example cards. Each card gets a category label, the example name, a one-line outcome, and a tiny icon. Use coral for the disruption, yellow for the decision, and mint for the safe outcome.

| Travel | Time and commitments | Resources and uncertainty |
|---|---|---|
| **Missed train, replacement preloaded** — review 16629, keep the 19:00 dinner | **Lecture runs 45 minutes over** — lecture ends 11:45, lunch stays | **Water is off until 2:00 PM** — wash after 2, lunch protected |
| **Train delayed before boarding** — 25-minute delay, dinner connection flagged | **Prep runs over into school pickup** — pickup stays 3:30, prep moves | **Water is off, return time unknown** — washing stays unresolved |
| **Appointment is cancelled** — free hour stays free | **Lecture overrun moves two things** — assignment moves, meeting stays | **Two fixed commitments overlap** — explicit conflict, user decides |

**Kicker:** The same deterministic engine handles overruns, delays, cancellations, resource shortages, unknown return times, protected commitments, and impossible conflicts.

**Visual:** The grid should feel like a product “scenario library,” not a table. Add a small footer: “All examples are synthetic, isolated, and use a simulated clock.”

### Slide 16 — Live demo

**Headline:** See the recovery, not a slide about it.

**Live URL:** https://planshift-aswqea7c.manus.space

**Five-minute flagship path:**

1. Open **Try an example day**.
2. Choose **Missed train, replacement preloaded** or **Train delayed before boarding**.
3. Load the day.
4. Open the recovery question and select the 12625 train.
5. Show the preloaded 16629 replacement, the fixed 19:00 dinner, and the “Example timetable — not live” label.
6. Choose **Review this replacement**.
7. Show what changes, what stays, and what is unresolved.
8. Choose **Use this plan**.
9. Show **Plan updated** and press **Undo**.

**Visual:** Three real screenshots in a row: check-in → review → updated plan. Add a yellow sticker: “Synthetic demo data. No live API claim.”

**Alternative demo tracks, if time is short:**

- **3-minute overlap:** Open **Prep runs over into school pickup**. Show the 3:30 pickup staying fixed, the flexible prep moving after it, and dinner unchanged. This proves “protect what matters” without transport complexity.
- **2-minute impossible conflict:** Open **Two fixed commitments overlap**. Show the explicit overlap rows and the “Edit …” actions. The app says the day is double-booked instead of inventing a fix.
- **2-minute uncertainty:** Open **Water is off, return time unknown**. Show that washing remains unresolved while everything that does not need water stays. This proves the app does not invent a return time.

**Demo rule:** If the live provider is unavailable, switch to the preloaded train example or the overlap example. Never improvise a fake live result. The deck should present the fallback as a deliberate, labelled demo mode.

### Slide 17 — Vision and close

**Headline:** Every plan should have a safe way forward.

**Body:** PlanShift starts with the most universal product truth: plans fail. The long-term opportunity is to become the recovery layer between calendars, transit, commitments, and real life.

**Roadmap, clearly labelled as future work:**

- More live transport feeds and cities.
- Pilot studies with students, commuters, and caregivers.
- Physical-device and screen-reader validation.
- Better travel-time estimation and deeper calendar integration.
- Optional native reminders where the platform allows them.

**Close:**

**PlanShift. When the day breaks, get a way forward.**

**Call to action:** Try the live demo. Break the train example. Then try to break the plan.

## 8. Copy bank

Use these lines where they fit. Do not use all of them.

- “The calendar records the plan. PlanShift repairs the day.”
- “One question, one recommendation, one approval.”
- “Nothing changes until you say so.”
- “The clock is not proof. The user decides.”
- “A delayed train is not a generic reminder.”
- “If the day is impossible, say it is impossible.”
- “Unknown stays unknown. PlanShift does not invent a time.”
- “Offline-first, not cloud-first.”
- “Built for the moment after the plan breaks.”
- “Recovery is the missing layer in every planning tool.”

## 9. Production requirements

- Format: 16:9 widescreen, editable PowerPoint `.pptx`.
- Slide count: 15–17 main slides. Add an appendix only if it improves credibility.
- Text density: no more than 6 bullets per slide; no paragraph longer than 35 words on a slide. Put detail in speaker notes.
- Typography: consistent headline hierarchy; minimum 24 pt body text where possible.
- Contrast: meet WCAG AA for all text.
- Visuals: use real app screenshots, product UI, and simple diagrams. Do not use generic stock photography.
- Footer on every content slide: **PlanShift · Recovery-first daily assistant · 2026** and the slide number.
- Include a short speaker-note script for each slide, written in natural spoken English.
- Include an appendix slide with the full feature inventory, a second appendix with the full nine-example matrix, and a third appendix with honest limitations and sources.
- Export a PDF preview in addition to the editable `.pptx`.

## 10. Final quality check

Before delivering, verify:

- A judge can explain PlanShift after slide 4.
- The deck contains the problem, product, audience, workflow, user flow, features, differentiation, proof, trust, demo, and vision.
- The deck shows at least four different preloaded scenarios across the main slides and includes all nine examples in the appendix.
- The train, school-pickup, lecture-overrun, unknown-water, cancellation, and impossible-conflict examples are described with their real constraints and outcomes.
- No slide claims live RailRadar data, guaranteed notifications, ticket booking, or human accessibility validation.
- The synthetic train replacement is always labelled synthetic.
- The deck does not confuse “scheduled,” “expected,” “actual,” “cached,” “dated timetable,” and “live” data.
- The visual system matches the app: warm cream, black borders, yellow action color, bold type, generous whitespace.
- The deck ends with a clear, memorable call to action, not a generic “Thank you.”
