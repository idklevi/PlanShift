# PlanShift 2.5.1 — Accessibility and physical-device checklist

**Release:** 2.5.1-final (`67bf9f2`, bundle `assets/index-CD9WQgik.js`)  
**Date:** 13 December 2026

## 1. What was actually executed

| Check | Environment | Result |
|---|---|---|
| Automated axe scan of main screens | Chromium, Firefox, WebKit | No serious automated violations in the existing E2E accessibility test. |
| 320 px reflow on journey form | Chromium | Passed existing E2E check. |
| 1280 px wide layout without sideways scrolling | Chromium, Firefox, WebKit | Passed. |
| 200% text zoom / reflow | Chromium QA-018 and QA-023 | Passed; no horizontal overflow. |
| Keyboard focus reaches and operates journey form | Chromium QA-017 | Passed. |
| Mobile 390 × 844 viewport | Chromium, Firefox, WebKit | Passed all 23 E2E cases per browser. |
| Clean-profile first-time flow | Chromium | Standard, Calm and One-Step all completed; 11/12/13 taps and 2/2/3 navigation steps. |
| Primary journey creation | Chromium, Firefox, WebKit | Visible outside View full day in Standard, Calm, One-Step and Advanced; keyboard Enter opens it. |
| Passed-departure recovery | Chromium, Firefox, WebKit | Boarding, missed, waiting, delay and later actions visible at 09:59, 10:00, 10:01, 10:31 and 11:30; tested offline and after background resume. |
| Contextual recovery hierarchy | Chromium at 320 px and 390 px | Check-in begins directly below the date header, before creation and Undo; no horizontal overflow. |
| Consolidated date selection | Chromium at 320 px and 390 px | One date input inside the date strip; previous/next buttons remain 44px targets. |
| Compact Undo | Chromium at 390 px | 56px row; direct Undo button and 44px “What undo does” disclosure; safety text available on expansion. |
| In-flow notifications | Chromium at 390 px | Static row inside main, ending at y=131px; bottom navigation begins at y=764px. No overlap. |
| Equal factual responses | Chromium at 320 px and 390 px | Boarded, missed, waiting, delay and later all use the same secondary treatment. |
| Calm disclosure | Chromium at 320 px and 390 px | Short uncertainty wording visible; full explanation available under Full detail. |

These are automated or emulated checks. They are **not** a substitute for a person using a screen reader on a physical device.

## 2. What was not executed

| Check | Status | Reason |
|---|---|---|
| Android Chrome on a physical phone | NOT EXECUTED | No physical Android device was available in this environment. |
| Installed Android PWA | NOT EXECUTED | No physical device / install session. |
| iPhone Safari | NOT EXECUTED | No iPhone or macOS Safari device. |
| TalkBack | NOT EXECUTED | No Android device or human participant. |
| VoiceOver | NOT EXECUTED | No iPhone/iPad or macOS VoiceOver session. |
| Large system text on a device | NOT EXECUTED | Browser zoom is emulated; system font scaling is not. |
| Slow 3G / flaky network | NOT EXECUTED | No throttled physical network run. |
| Background / resume | NOT EXECUTED | No physical app lifecycle run. |
| Keyboard obstruction | NOT EXECUTED | No on-screen keyboard on a physical device. |
| Human moderated usability | NOT EXECUTED | No participants. No participant validation is claimed. |

## 3. Reproducible manual protocol

Use a clean browser profile or a fresh install. Record the build/bundle, device, OS, browser, screen reader and network.

### 3.1 Install and launch

1. Open `https://planshift-aswqea7c.manus.space` on Android Chrome.
2. Confirm the install prompt or browser menu offers **Install app / Add to Home screen**.
3. Launch the installed app and confirm the day screen loads without a blank screen.
4. Turn on airplane mode and relaunch. Confirm the app shell and saved local plan still load.

### 3.2 Create and recover

1. Add an activity at 12:00.
2. Confirm **Plan a journey** is visible on the main day screen without opening **View full day**.
3. Add a train with a partial name, e.g. “Chennai”, and choose the visible 12602 identity.
4. Enter boarding/destination and the simple arrival total of 10 minutes. Separately, test the **No transfer needed** checkbox and confirm it saves an explicit zero.
5. Set the clock after departure and reload. Confirm the journey question and all five actions are visible without navigating elsewhere.
6. Use **I missed it**, review the replacement, confirm **What changes**, approve, then Undo.
7. Confirm nothing changes before approval and the original journey returns after Undo.

### 3.3 TalkBack / VoiceOver

1. Enable TalkBack (Android) or VoiceOver (iPhone).
2. Swipe through the day screen. Every button must announce a meaningful name, role and state.
3. Confirm the journey form fields announce labels, units and whether they are optional.
4. Confirm the “I missed it”, “Find a way forward”, “Use this plan” and “Undo” actions are reachable and announced once.
5. In Standard, confirm the single total announces its label and “minutes”; in Advanced, confirm the exit, walking, road, accessibility and personal-buffer fields each announce their labels and units.
6. Confirm the review heading and “What changes” list are read in a logical order.
7. Confirm errors and status messages are announced without moving focus unexpectedly.

### 3.4 Large text and zoom

1. Set system font size to the largest setting.
2. Set browser text zoom to 200%.
3. Repeat the create-and-recover task at 320 px width.
4. Confirm no horizontal scrolling, clipped buttons or overlapping text.
5. Confirm the numeric fields remain usable and the on-screen keyboard does not cover the primary action.

### 3.5 Network and lifecycle

1. Throttle to Slow 3G.
2. Confirm the app remains usable for manual entry and saved plans while Loko is slow or unavailable.
3. Background the app during review, wait, then resume. Confirm the staged plan is still staged and not committed.
4. Kill the network during approval. Confirm no partial commit and a clear retry path.

## 4. Pass/fail recording template

| Item | Device | Result | Evidence |
|---|---|---|---|
| Install / launch | | | |
| Offline relaunch | | | |
| Activity + train + arrival total | | | |
| Primary Plan a journey visible | | | |
| Five journey actions after departure | | | |
| Missed / review / approve / Undo | | | |
| Screen-reader labels | | | |
| 200% text / 320 px | | | |
| Keyboard obstruction | | | |
| Background / resume | | | |
| Slow network | | | |

A release reviewer should treat any failure in install, approval atomicity, Undo or screen-reader reachability as a blocker. Cosmetic spacing issues are not blockers.
