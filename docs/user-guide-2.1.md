# PlanShift 2.1 user guide

PlanShift is a day planner that helps when the day changes. It works offline, keeps everything on your device, and never changes your schedule until you approve it.

## Start a day

Open the site and choose **Start planning**. You can add activities yourself or load a clearly labelled example day. Examples use their own simulated clock and are isolated from real days.

Each activity can be fixed (a lecture, meeting or train) or flexible (an assignment or errand). Fixed and protected commitments are never moved automatically.

## What Today shows

Today keeps one immediate issue first, then the current or next activity, then what is coming up. **View full day** shows everything. Secondary controls stay out of the way until needed.

When something needs your attention, at most one **Quick check-in** appears. It asks one question, such as “Still working on Lecture?”. You can answer, **Ask me later** or dismiss it. PlanShift does not ask the same question repeatedly for the same version of the plan.

The clock alone never completes or misses an activity. If an activity is overdue, PlanShift asks; you decide.

## Add a journey

Choose **Plan a journey** from Today. Pick a mode:

- Train
- Metro
- Water Metro
- Bus
- Walk
- Road
- Multimodal

Fill in the boarding stop, destination, scheduled departure and arrival, and whether a reservation is needed. The optional fields record service number, platform, PNR, coach, seat and buffers. You can link other activities that depend on the arrival.

If live lookup is not available, the form says so and remains fully usable. A manual journey is marked **Manual**; it is never described as live or verified.

For an overnight journey, choose the correct **Arrival day** instead of forcing the arrival onto the same day.

## Answer a train check-in

For a train, PlanShift shows the scheduled time, any expected time, the delay, reservation details and where the information came from. It distinguishes:

- scheduled data (a timetable);
- expected data (a current report);
- actual data (what happened);
- cached data (saved earlier, not live).

A report of a delay does not move your dinner, meeting or connection. If a fixed activity starts before the expected arrival, a **connection needs checking** warning names it. Nothing downstream moves until you approve a recovery plan.

Check-in choices include:

- **I’m waiting**
- **I’m on board**
- **I missed it**
- **Show my other options**
- **Ask me later**

## Recover from a missed or delayed train

Choose **I missed it** or **Show my other options**. Recovery can search real alternatives through the configured provider. Only services returned for that date and requested segment are shown. PlanShift does not invent a train, time, platform or reservation.

When you choose a replacement:

1. the original journey is marked missed;
2. the replacement becomes a fixed, locked travel activity;
3. the change is saved as a new revision;
4. **Undo** remains available.

If no provider is configured, you can record what happened manually. The app will not pretend it searched.

## Protect a downstream commitment

Link an activity that depends on the journey, or add a fixed activity after the expected arrival. When the arrival is late, PlanShift names the activity at risk. It may suggest changing the flexible part of the day, but a fixed or protected commitment stays fixed. If no valid plan exists, the app says so instead of forcing a change.

## One-Step, Calm and Advanced

- **One-Step** shows one activity and one main action.
- **Calm** removes decoration and progress pressure.
- **Advanced** shows scores and full search detail.
- **Reduced check-ins** lowers prompt frequency without changing the schedule.

All modes use the same plan and can be switched at any time.

## Offline use

After the first visit, the app shell and saved days work offline. You can add or edit manual journeys offline. A provider result may be unavailable or cached; cached results are labelled. Manual reports are saved locally and remain editable.

When the connection returns, refresh live status if the provider is configured. A stale result is never presented as live.

## Privacy

Plans, journeys, check-ins and history are stored in your browser's IndexedDB. There is no account, analytics or background upload. AI is off by default and requires consent for each request. Never enter a PNR or other sensitive detail unless you are comfortable storing it on this device.

Export a JSON backup from Settings before clearing browser data or moving to another device.

## If something goes wrong

- **The live lookup is unavailable**: enter the journey manually; the rest of the app still works.
- **The provider returns no alternative**: keep the original, record a manual change, or try a different date or station pair.
- **A cached result looks old**: refresh when online; do not treat the cached time as live.
- **A saved day is missing**: check that you are on the same browser profile, then restore a JSON backup.
- **The plan cannot be made valid**: PlanShift keeps the old plan and explains the conflict. Nothing is forced.

## Kochi Metro, Water Metro and background check-ins (2.3)

Open **Plan a journey** and choose the Kochi transit panel. Select a boarding and destination station, then set the earliest time you can travel. Metro results show an official-frequency window because KMRL does not publish exact per-trip times for the current timetable; they are not live vehicle positions. Water Metro results show published departure times and are labelled static. Attribution and feed dates are shown with the results. Bus and KSRTC journeys remain manual because no current licensed feed is configured.

In **Settings → Reminders**, you can request best-effort background check-ins. This asks for notification permission and only registers if your browser supports periodic background sync. The browser decides when it runs. If it is unsupported, denied or refused, PlanShift says so and stays foreground-only. Only upcoming activity titles and times are saved for this feature. Calendar export remains the dependable alert option.

Train-name and number search accepts Malayalam, Manglish, typos and station aliases. When you type a five-digit train number that is not in the available data, PlanShift shows no match instead of choosing a similar train.
