#!/usr/bin/env python3
"""Build requirements traceability and provider capability matrices."""
import csv
from pathlib import Path

ART = Path(__file__).resolve().parent / "artifacts"

reqs = [
 ("R-01","Deployed site identity and bundle match the reviewed commit","QA brief","QA-001","PASS","deployment.json","None","Release smoke"),
 ("R-02","Resolve 30 real train identities by number and name","QA brief §rail","TR-001..TR-030","NOT IMPLEMENTED","southern-railway-probes.csv","No train search","Search gate"),
 ("R-03","Return direct services for 25 Southern Railway station pairs","QA brief §rail","RT-001..RT-025","BLOCKED","southern-railway-probes.csv; api-fallback.json","No gateway/key","Live rail gate"),
 ("R-04","Partial, typo, alias and multilingual train/station matching","QA brief §search","SRCH-001..SRCH-237","NOT IMPLEMENTED","search-benchmark.csv","Search absent","Search gate"),
 ("R-05","Autocomplete and ambiguity handling for stations","QA brief §search","QA-015; SRCH station rows","NOT IMPLEMENTED","station-alias.json","Free text only","Search gate"),
 ("R-06","Direction ranking and wrong-direction prevention","QA brief §search","TR-001..TR-030","NOT IMPLEMENTED","southern-railway-probes.csv","No ranking exists","Search gate"),
 ("R-07","Manual train/metro/bus journey entry persists with provenance","2.1 scope","QA-004; QA-015; E2E-015","PARTIAL","early-journey-rejection.json; station-alias.json","No canonical station","Demo gate"),
 ("R-08","Early and overnight journeys are handled with clear horizon guidance","QA brief §scheduling","QA-004","PARTIAL","early-journey-rejection.json","Generic submit-time error","Usability gate"),
 ("R-09","Recovery changes require explicit approval before plan mutation","QA brief §recovery","QA-009","FAIL","preapproval-mutation.json","Pre-approval writes","Recovery gate"),
 ("R-10","A delay warning does not silently move protected downstream activities","QA brief §recovery","QA-005","PASS","screenshots/qa-005-waiting-no-move.png","Deterministic example only","Recovery gate"),
 ("R-11","Snooze hides the current check-in without losing the plan","QA brief §attention","QA-006","PASS","live-qa-run.txt","None","Demo gate"),
 ("R-12","Live running status, delay, platform and cancellation data are verified","QA brief §provider","QA-007; QA-008; gateway tests","BLOCKED","api-fallback.json; security-headers.json","No key/backend","Live rail gate"),
 ("R-13","Kochi Metro, Water Metro, KSRTC and bus feeds are integrated","QA brief §Kochi","Inspection","NOT IMPLEMENTED","controls.json; docs/limitations.md","Manual only","Multimodal gate"),
 ("R-14","Automated WCAG 2.2 A/AA serious/critical violations are zero","2.1 scope","QA-010; E2E-014","PARTIAL","accessibility.json","No manual audit","Accessibility gate"),
 ("R-15","No horizontal reflow at 320 px and at 200% text zoom","WCAG 1.4.10/1.4.4","QA-013; QA-018","FAIL","text-zoom.json","14 px at 390, 76 px at 320/768","Accessibility gate"),
 ("R-16","PWA manifest, service worker and offline shell work","2.1 scope","QA-014; E2E-007; E2E-017","PASS","live-qa-run.txt","No background sync","Offline gate"),
 ("R-17","Security headers and privacy posture are production-appropriate","QA brief §security","QA-011; QA-021","PARTIAL","security-headers.json","Four headers absent","Security gate"),
 ("R-18","First load is usable on a mobile connection","QA brief §performance","QA-012","PARTIAL","performance.json","Single 253 KB gzip JS chunk","Performance gate"),
 ("R-19","Plans remain local and the privacy statement is reachable","2.1 scope","QA-021","PASS","live-qa-run.txt","No independent privacy review","Privacy gate"),
 ("R-20","Every public route is listed in the route manifest","QA brief §routing","QA-002; QA-019; QA-020","FAIL","route-manifest.json","Two routes omitted","Release gate"),
 ("R-21","Schema migration, backup and stale-write handling are tested","2.1 scope","UT repository tests","PARTIAL","vitest-run.txt","No multi-tab live sync","Data gate"),
 ("R-22","Cross-browser and physical-device behavior is verified","QA brief §platform","None","NOT TESTED","docs/limitations.md","Chromium only","Public release gate"),
 ("R-23","Neurodivergent and disabled participants evaluate cognitive accessibility","QA brief §accessibility","None","NOT TESTED","docs/limitations.md","Automated checks only","Public release gate"),
 ("R-24","Background tracking and push alerts work while the app is closed","QA brief §reliability","Inspection","NOT IMPLEMENTED","docs/limitations.md","Client-only check-ins","Reliability gate"),
 ("R-25","Fare, seat, PNR and ticket status are authoritative","QA brief §rail","None","NOT IMPLEMENTED","docs/limitations.md","PNR stored, never queried","Ticketing gate"),
]
with (ART / "requirements-traceability.csv").open("w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["requirement_id","requirement","source","test_ids","status","evidence","gap","release_gate"])
    w.writerows(reqs)

providers = [
 ("RailRadar","Independent rail API aggregator","Trains between, schedule, live status, delay, station board, train/station lookup, journey plan, exceptions, seats, fare, PNR","Adapter implemented; gateway not deployed; no key","MISSING","Fixture-only (17 gateway tests); no live call","Free 500/month; Developer ₹999 + 18% GST for 30,000/month","Not IRCTC/CRIS/Indian Railways; reservation data non-authoritative; resale prohibited"),
 ("NTES / Indian Railways","Official enquiry website","Live running status, delay, platform, train schedule","Link only","NOT APPLICABLE","Manual link documented","Free public site; no confirmed unrestricted API","No official developer API confirmed; do not scrape or claim integration"),
 ("IRCTC","Official ticketing","Booking, PNR, seat availability, fare","Link only","NOT APPLICABLE","Manual link documented","Account/booking flow; no API key","PlanShift does not book, pay or query PNR"),
 ("Kochi Metro","Metro operator","GTFS open data advertised; feeder timetable","Not integrated","NOT REQUESTED","No feed retrieved or parsed","Licence/freshness to verify","Manual structured entry only"),
 ("Kochi Water Metro","Water transport operator","Routes and schedules published on website","Not integrated","NOT REQUESTED","No feed retrieved","Licence/freshness to verify","Manual structured entry only"),
 ("KSRTC Swift","Kerala state bus","Long-distance bus schedules/booking","Not integrated","NOT REQUESTED","No feed retrieved","Terms to verify","Manual structured entry only"),
 ("Private city buses / Chalo","Private/aggregator","City bus routes and live vehicles","Not integrated","NOT REQUESTED","No feed retrieved","Community data may be stale","Do not claim live bus data"),
 ("OpenStreetMap / maps","Mapping","Travel-time and walking estimation","Not integrated","NOT APPLICABLE","No map calls","ODbL attribution required","No automatic travel-time estimation; unknown transitions not claimed feasible"),
]
with (ART / "provider-capability-matrix.csv").open("w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["provider","type","documented_capability","integration_status","credential_status","tested","cost_or_licence","limitation"])
    w.writerows(providers)
print(f"wrote {len(reqs)} requirements and {len(providers)} provider rows")
