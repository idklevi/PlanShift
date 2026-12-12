# PlanShift 2.4 licence and attribution inventory

## Application code

PlanShift source is released under the MIT License in `LICENSE`, copyright 2026 Neeraj. The source archive includes that file.

## National railway identity index

The index is generated from DataMeet's `datameet/railways` dataset at commit `e0c538a1e41ae5eace454d2818902e1065608e16`. DataMeet publishes the dataset under CC0 1.0: `https://creativecommons.org/publicdomain/zero/1.0/`.

PlanShift records the source, commit, retrieval date and licence in `docs/national-railway-index.md`, `docs/national-railway-index-report.md` and the index metadata. CC0 does not require attribution, but the provenance is retained for auditability.

The dataset is historical 2016 identity and route evidence. It contains no current fares, availability, live status or booking data.

## Loko

Loko is accessed through its public API at `https://lokox.devh.in`. Its documented terms allow client-side, user-initiated requests and prohibit bulk downloads, scraping, server-side automation, background polling and unrestricted proxying. PlanShift follows those limits. Loko's API documentation is `https://loko.devh.in/docs`.

The repository does not redistribute Loko responses as a database. Sanitized QA evidence contains a small number of service numbers and normalized fields for audit.

## RailRadar

RailRadar is an independent aggregator and is not affiliated with Indian Railways, CRIS or IRCTC. PlanShift includes an adapter but no credential and no redistributed RailRadar data. Operators must review RailRadar's current terms before enabling it.

## Kochi transit data

Kochi Metro and Kochi Water Metro schedules are official published timetable snapshots. PlanShift displays “Contains data provided by Kochi Metro Rail Limited” and does not imply endorsement. Source URLs, retrieval dates, service dates and staleness labels are recorded in `docs/transit-sources.md` and the journey provenance.

## Dependencies

The production dependency tree uses MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, MPL-2.0, CC0-1.0, CC-BY-4.0 and BlueOak-1.0.0 licences. The lockfile is included in the source archive. No dependency is relicensed by PlanShift.

## Maps and other providers

OpenStreetMap is not called. NTES and IRCTC are linked as official references only. No booking, payment, PNR or seat-availability integration is included.
