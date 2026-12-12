# PlanShift 2.1 demo guide and presentation script

A seven-minute demonstration for a phone-sized browser. Use a fresh browser profile so the introduction appears. The examples are synthetic and clearly labelled. The deployed static site does not have live RailRadar lookup; this script demonstrates manual entry and the transport recovery UI, not a live API call.

## Before the demo

1. Open <https://planshift-aswqea7c.manus.space>.
2. Use a 390 × 844 viewport or a phone.
3. Confirm **Try an example day** is visible. If a day is already loaded, choose **Try another example**.
4. Keep `docs/planshift-2.1.md` open for the capability matrix if questions arise.

## 0:00 — The problem

> Most planners assume the plan will hold. PlanShift is for the moment it does not. It watches the current moment, asks one useful question, and protects what matters. It never moves anything until you approve it.

Show Today. Point to the example banner: the clock is simulated, so the demo is repeatable.

## 0:40 — Proactive, not noisy

> The app checks on open, when you return to the tab, when the date changes, and when a plan or transport report changes. It shows at most one check-in.

Load **Lecture runs 45 minutes over**. Show the single check-in: “Still working on Lecture?”. Point out **Ask me later**, **I need more time** and **Stop for now**.

> A clock reaching 11:00 does not mark the lecture complete. It asks. Only my answer changes the plan.

## 1:30 — A train that is late

Load **Train delayed before boarding**.

Show:

- 12625, Ernakulam Junction → Kottayam;
- scheduled 16:30–18:30, expected 16:55;
- 25 minutes late;
- reservation confirmed, coach and seat;
- the source is labelled as example data, not a live report.

> The expected time is a report, not a guarantee. PlanShift has not moved dinner.

Point to **A connection needs checking**. Dinner is fixed and protected. PlanShift names it as at risk and leaves it in place.

## 2:30 — Manual check-in

Choose **I’m waiting**. Show that the check-in changes without rewriting the day.

Then choose **Show my other options**. Show **Find another train**.

> With a provider key, this searches real services for this date. Without one, the app says so and lets me record what happened. It will not invent a timetable.

Do not press “Search for alternatives” on the static deployment and claim it returned live data. If asked, say the gateway is implemented and fixture-tested, but no RailRadar key is configured here.

## 3:30 — Structured journey entry

Return to Today and choose **Plan a journey** from an empty day, or open the Journey Planner directly.

Choose **Metro**. Enter:

- Vyttila → Maharajas College;
- 09:00 → 09:30;
- reservation not required.

Point out the unavailable-live banner and the **Manual** provenance. Show optional service, platform, PNR, coach, seat and buffers.

> Every mode has an honest fallback. Metro, Water Metro and bus feeds are not verified here, so they are manual. The app does not pretend otherwise.

Add the journey. It becomes a normal activity with structured details, not a separate travel app.

## 4:30 — Recovery without invention

Open **Something changed** on a sample day. Show the guided choices, then choose **This is taking longer** and **I don’t know yet**.

> If I do not know the duration, PlanShift does not invent one. It explains what is still happening, what is at risk, and how to check later.

Go back, choose 45 minutes, and press **Find a way forward**. Show the single recommendation, **Stays unchanged**, **What changes**, and the fixed meeting still protected.

## 5:30 — Approval and undo

Press **Use this plan**. Show the completion card and **Undo**. Press Undo.

> Nothing was saved until I approved it, and the approval is reversible. Every change becomes a revision, not a silent edit.

## 6:10 — Calm and One-Step

Open **One step**. Show one card and one main action. Return to Today, turn on **Calm**, and show the reduced decoration.

> Accessibility is not a separate mode bolted on. The same engine has a quieter surface and a lower decision load.

## 6:40 — Close

> PlanShift 2.1 is a working offline-first PWA. The planner and validator are deterministic and local. The transport gateway is implemented with server-side credentials, normalization, rate limits, caching and safe errors. Live RailRadar data is not configured on this static deployment, so the app says that and keeps manual entry available. The next step is a provider key and a server-capable host, not a rewrite.

## If the demo fails

| Problem | Recovery |
| --- | --- |
| Introduction covers the page | Press **Skip introduction** |
| A previous example is open | Press **Leave this example**, then load the train example |
| No “Plan a journey” button on a loaded day | Use an empty day; the button is in the empty Today state |
| Live lookup banner appears | Expected on static hosting; continue with manual entry |
| The train example does not show a check-in | Confirm the example clock says 16:00 and reload the example |
| The browser is offline | The saved app shell and manual journey entry still work; provider lookup will not |

## Likely questions

**Is this connected to Indian Railways?**
No. The optional provider is RailRadar, an independent aggregator. The app links to NTES and IRCTC for official verification. It does not claim an IRCTC or CRIS integration.

**Does it book tickets?**
No. It records and recovers a journey; it does not reserve, pay or issue a ticket.

**Does it track my train automatically in the background?**
No. It refreshes while the app is open or resumed. Push notifications are not implemented.

**Can AI invent a train?**
No. AI may interpret text, but transport facts come only from a configured provider or manual entry, and every change still passes the deterministic validator.

**What happens to my data?**
It stays in IndexedDB on the device. Export a JSON backup for safety. There is no account or analytics.

**What is actually live?**
Nothing on the current static deployment. The gateway is implemented and tested with fixtures; it needs `RAILRADAR_API_KEY` and a server-capable host. Manual entry and official links are live.
