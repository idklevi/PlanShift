# Accessibility and Cognitive Load Report

**Method:** automated axe scans, keyboard-only checks, 320/390/768/1280 layout checks, 200% text zoom, source inspection, and review of the calm/One-Step features. No manual screen-reader session or participant study was possible.

## 1. Automated WCAG scan

AxeBuilder ran WCAG 2.0/2.1/2.2 A/AA tags on the train Today screen and the recovery options screen. Both returned **zero serious or critical violations**. The existing E2E suite also scans main screens and reports zero serious violations.

This is a useful baseline, not a conformance claim. Axe cannot detect focus-order confusion, misleading announcements, cognitive overload, reading-order problems or whether a screen reader user can complete a journey.

## 2. Keyboard and focus

QA-017 passed. The “Plan a journey” button is reachable and activates with Enter. The From station code field accepts typed text (`ers` becomes `ERS`), and Tab moves to To station code. The app moves focus to main on route change, traps focus in dialogs and closes them with Escape according to the implementation and existing tests.

Not tested: a complete keyboard-only booking/journey flow, Shift+Tab order across every screen, screen-reader announcements after async saves, and keyboard behavior of the recovery approval flow.

## 3. Reflow and text zoom

The normal 320 px layout passes QA-013 with no horizontal overflow. Existing E2E covers 320, 390, 430, 768 and 1280 px at default text size.

At **200% text zoom**, the journey form fails:

| Viewport | Overflow |
|---:|---:|
| 320 px | 76 px |
| 390 px | 14 px |
| 768 px | 76 px |

The repeated `.field` blocks are 372 px wide at a 390 px viewport, starting at x=32. Their right edge reaches 404 px. This is a WCAG 1.4.4 (resize text) and 1.4.10 (reflow) defect. The fix is not to hide overflow; it is to let the grid tracks and fields shrink (`minmax(0, 1fr)` or `minmax(min(100%, 16rem), 1fr)`, `min-width: 0`, fluid padding).

![200% text zoom overflow at 390 px](screenshots/qa-018-text-zoom-200.png)

## 4. Cognitive accessibility features

PlanShift has several genuine strengths:

| Feature | What it does | Assessment |
|---|---|---|
| One-Step | Focus mode shows one current step at a time | PASS by inspection; no participant study |
| Calm mode | Reduces visual intensity and information | PASS by inspection; not a clinical intervention |
| Plain language | Short labels and explicit “what happened?” prompts | Generally clear; “outside the day you are planning” is vague |
| Single visible check-in | Today shows one highest-priority prompt | PASS QA-006; reduces decision load |
| Protected commitments | Dinner/fixed events are not silently moved | PASS QA-005 |
| Honest uncertainty | Unknown durations/returns stay unknown | Good safety posture |
| Malayalam text | Titles persist without corruption | PASS QA-016; UI is English-only |

No neurodivergent participant testing, cognitive walkthrough with a disabled user, reading-level analysis or anxiety/fatigue study was conducted. The calm and One-Step features are promising but unvalidated.

## 5. Color, contrast and motion

The app supports color intensity and reduce-motion settings. Axe did not flag serious contrast failures on the scanned screens. A manual forced-colors/high-contrast check, 200% zoom on every screen and a vestibular/motion review were not performed. No claim of full WCAG conformance is made.

## 6. Verdict

**CONDITIONAL GO for a demo, not a public accessibility sign-off.** Automated serious/critical violations are zero, keyboard basics work, normal mobile reflow works and Malayalam text is safe. The 200% zoom defect, lack of screen-reader testing and lack of participant research block a public accessibility claim. Fix D-011 and commission a manual WCAG 2.2 AA audit before launch.
