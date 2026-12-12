# Release Readiness

**Audit date:** 12 December 2026, 20:12–20:24 IST  
**Commit:** `ebd147f`  
**Quality score:** 52/100 (Grade D)

## Verdict matrix

| Release | Verdict | Conditions / evidence |
|---|---|---|
| Hackathon demo or owner walkthrough | **CONDITIONAL GO** | Use manual entry and deterministic examples. Say “manual/example”, never “live train search”. Keep the owner-only deployment. |
| Controlled beta with real travellers | **NO-GO** | D-001, D-002, D-003 and D-011 are open. A beta would expose users to unsafe recovery writes and no train search. |
| Public release | **NO-GO** | Search absent, live provider absent, recovery approval unsafe, security headers incomplete, no cross-browser/device or participant evidence. |
| Railway recovery reliability | **NO-GO / INSUFFICIENT EVIDENCE** | Only fixture-tested gateway; no live delay/cancellation/platform data; no background monitoring. |
| Search usability | **NO-GO** | 237/237 benchmark cases NOT IMPLEMENTED; 30/30 train identities NOT IMPLEMENTED. |
| Kochi multimodal | **NOT IMPLEMENTED** | No GTFS/Water Metro/bus feed; manual entry only. |
| Cognitive accessibility | **CONDITIONAL GO** | Axe zero serious/critical, keyboard basics and Malayalam pass; 200% zoom fails; no participant study. |
| Offline reliability | **CONDITIONAL GO** | PWA/offline shell and manual offline entry pass; no live data or background sync. |
| Security/privacy | **CONDITIONAL GO for private demo; NO-GO for public** | HSTS/nosniff/local-only storage pass; CSP/frame/referrer/permissions missing; no penetration test. |

## Why the demo can proceed conditionally

The demo can show a real, tryable product: a day plan, a manual train, a delay warning that protects dinner, a snooze, an offline reload and a Malayalam title. Those flows passed. The app is honest when live data is unavailable. That is a credible hackathon story if the presenter labels the boundaries.

The demo must not claim:

- that live RailRadar or IRCTC data works;
- that 12625 is currently delayed;
- that train search resolves names or numbers;
- that Kochi Metro/Water Metro/bus data is live;
- that the app books, checks PNR or guarantees a seat;
- that a recovery alternative is safe to apply before approval.

## Hard blockers for public release

1. **D-002** pre-approval mutation — a correctness and trust failure.
2. **D-001** no train search — the core discovery path is absent.
3. **D-003** no deployed gateway/provider — no live rail evidence.
4. **D-011** 200% text zoom overflow — an accessibility failure on the core form.
5. **D-006** missing CSP/frame/referrer/permissions headers — public security hardening.
6. **D-005** route manifest gaps — discoverability.
7. **No cross-browser/device, screen-reader, participant or load evidence** — release assurance gap.

## Exit criteria for a public GO

All Phase 0 and Phase 1 items in the remediation roadmap must pass. A live provider contract test must run against the deployed gateway with a real key. The 237-case benchmark must produce actual accuracy, typo, alias, Malayalam, Manglish, direction and latency numbers. The 30 train identities and 25 routes must be executable and pass their acceptance thresholds. A manual WCAG 2.2 AA audit and a cross-browser/device matrix must be attached. Only then should the verdict move from NO-GO.

The current evidence supports a **52/100, demo-conditional** product, not a public transport assistant.
