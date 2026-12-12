# PlanShift 2.4 release readiness

The 2.4 implementation is ready for a public demonstration of local planning, recovery, official Kochi static transit, keyless Loko search and historical national identity search. It is not ready for claims of guaranteed live railway monitoring, current national timetables, bus integration or certified accessibility.

## Verdicts

| Area | Verdict | Basis | Remaining gap |
| --- | --- | --- | --- |
| Core implementation | READY | 171 Vitest, 20 Chromium E2E, 40 cross-browser E2E, 27 local QA, typecheck and build pass | None observed in executed suites |
| Live railway transport | CONDITIONAL | Loko dated search works browser-direct; RailRadar adapter preserved | No RailRadar key; live-status UI not exposed |
| Provider breadth | CONDITIONAL | Loko plus official Kochi static schedules plus RailRadar adapter | No current bus feed; RailRadar unconfigured |
| Accessibility | CONDITIONAL | Axe serious/critical zero; 200% zoom at 320/390/768 passes; keyboard paths tested | No human screen-reader, participant or physical-device session |
| National identity | READY WITH LABEL | 8,990 stations and 5,208 trains; CC0 provenance; lazy load verified | Data is historical 2016, not current operation |
| Benchmark integrity | READY | Frozen 237-query benchmark, 30 holdouts, strict denominators, measured UI silent selection | Identity metrics do not equal national timetable coverage |
| Offline/PWA | READY | Offline shell, service worker and revision tests pass | Physical installation and guaranteed background alarms unverified |
| Security/privacy | READY | CSP, frame denial, nosniff, referrer, permissions and local-only data | No independent penetration test |

## Public-release conditions

Publish as a demonstration of the tested capabilities, with the provider and identity labels visible. Do not state that PlanShift has live Indian Railways coverage, current nationwide timetables, KSRTC feeds, booking or guaranteed alerts. If the product is offered to travellers as a primary disruption tool, complete the human accessibility protocol and configure a provider with a supported live-status agreement first.

## What the 2.4 work changed

The release removes the hard dependency on RailRadar for basic discovery by adding a legitimate keyless browser provider. It adds a national historical identity index with documented provenance. It connects natural-language interpretation and multimodal assessment to production workflows. It fixes reverse metro calculations, omitted-buffer handling and transit provenance. It replaces the permissive benchmark with frozen labels and an actual UI silent-selection measurement.

## What remains external

The missing `RAILRADAR_API_KEY` is an operator action, not a code defect. The absence of a licensed current KSRTC/private-bus feed is a data-source blocker. Human accessibility and physical-device testing need people and hardware that were not available. Guaranteed closed-app alerts need a push scheduler and an explicit service agreement.
