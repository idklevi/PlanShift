# PlanShift 2.4 national railway identity index

PlanShift can search 8,990 station identities and 5,208 train identities without a provider key. The index is generated from DataMeet's Indian Railways dataset at pinned commit `e0c538a1e41ae5eace454d2818902e1065608e16`, published under CC0 1.0.

The dataset is a historical snapshot gathered in 2016. It is identity and route evidence, not a current timetable. PlanShift labels it accordingly and uses Loko or a configured provider for dated operation.

## Build and provenance

The reproducible builder is `scripts/build-railway-index.mjs`, run with `npm run railway:build-index`. It pins the source commit, retrieves the station and schedule tables, de-duplicates station codes and train numbers, joins route stops, validates endpoints and writes a versioned gzip artifact.

| Field | Value |
| --- | --- |
| Source | `https://github.com/datameet/railways` |
| Commit | `e0c538a1e41ae5eace454d2818902e1065608e16` |
| Licence | CC0 1.0 |
| Retrieved | 2026-12-12T17:49:11.627Z |
| Stations | 8,990 |
| Trains | 5,208 |
| Schedule rows | 417,080 |
| Train route stops | 417,079 |
| Stations with coordinates | 8,697 |
| Compressed artifact | `public/data/railway-index.v1.json.gz` |
| Compressed size | 3,977,860 bytes |
| SHA-256 | `a4ce6356d5e9ddfce08f726d06924874bc6f4e9da64dddd420079132064e1556` |

The quality report is `qa/artifacts/planshift-2.4/railway-index-quality.json`. It records 293 stations without coordinates, 4,397 with state, 4,458 with zone, zero duplicate station codes, zero duplicate train numbers and zero route endpoints missing from the station index.

## Loading behavior

The browser fetches the gzip artifact only after a person opens nationwide search. It decompresses with `DecompressionStream`, checks `meta.version` and `meta.semantics.currentOperation === false`, then caches the parsed index in IndexedDB. If IndexedDB is unavailable, search still works for the current session.

The artifact is not in the main JavaScript bundle and is not in the Workbox precache. `qa/artifacts/planshift-2.4/national-index-ui.json` records zero index requests before the user opens nationwide search and successful station/train lookups afterward. The main bundle remains about 950 kB raw and 279 kB gzip.

## Search behavior

Station search normalizes case, punctuation and whitespace, then scores exact code/name matches above prefix matches and substring matches. Train search uses number, name and type. Results are capped in the UI. The national index is a fallback identity source; it does not assert that a train runs on a selected date.

## Limitations

The source was gathered in 2016. It can contain historical, seasonal or special services. It has no fares, seat availability, platform allocations, live delays or booking state. It must never be used to claim current operation. Current operation requires a dated Loko response or a configured provider.

The dataset is CC0, so attribution is not legally required. PlanShift still records the source and licence for auditability.
