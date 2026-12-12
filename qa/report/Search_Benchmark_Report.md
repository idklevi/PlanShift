# Search Benchmark Report

**Benchmark file:** `Search_Benchmark.csv`  
**Cases:** 237  
**Executable cases:** 0  
**Result:** all `NOT IMPLEMENTED`

## 1. Why the benchmark cannot produce accuracy numbers

PlanShift’s Journey Planner exposes “From station code” and “To station code”, a boarding date and a provider-gated “Search trains” button. It has no train-name field, no train-number field, no station autocomplete and no free-text search box. A benchmark query cannot be submitted, so there is no result set to rank.

Reporting “0% accuracy” would be misleading: the system does not return wrong answers because it does not accept the question. The correct status is **NOT IMPLEMENTED** and the correct metric value is **not measurable**. The same applies to typo tolerance, alias recognition, Malayalam/Manglish support, ambiguous-query handling, wrong-direction rate and empty-result frequency.

## 2. Case distribution

| Query class | Cases | Status | What was attempted |
|---|---:|---|---|
| Train name or number | 121 | NOT IMPLEMENTED | Exact number, “Train 12602”, partial number, full/partial name, station-prefixed name, aliases, typos, Manglish, Malayalam, natural language. |
| Search normalization | 12 | NOT IMPLEMENTED | Case, whitespace, punctuation, “train”, “express”, “SF”, number formatting. |
| Malayalam train names | 10 | NOT IMPLEMENTED | Malayalam script names and mixed script/number queries. |
| Manglish natural language | 12 | NOT IMPLEMENTED | Romanized Malayalam phrases such as “ente train”, “kollam ilekku”, “train evide”. |
| English natural language | 13 | NOT IMPLEMENTED | “train to Kottayam”, “next train to Ernakulam”, “Chennai mail status”. |
| Station alias | 59 | NOT IMPLEMENTED | Calicut/Kozhikode, Kochi/Ernakulam/Cochin, Trivandrum/Thiruvananthapuram, Mangalore/Mangaluru, Quilon/Kollam, etc. |
| Multilingual station | 10 | NOT IMPLEMENTED | Malayalam station names and mixed-script variants. |
| **Total** | **237** | **237 NOT IMPLEMENTED** | |

## 3. Required metrics

| Metric | Result | Reason |
|---|---|---|
| Exact-match accuracy | Not measurable | No query can be submitted. |
| Partial-name success rate | Not measurable | No train-name field. |
| Typo tolerance | Not measurable | No fuzzy matcher. |
| Alias recognition | Not measurable | No station/train dictionary. |
| Train-number resolution | Not measurable | No number lookup. |
| Malayalam support | Not implemented | No Malayalam matching or transliteration. |
| Manglish support | Not implemented | No Romanized Malayalam normalization. |
| Ambiguous-query handling | Not implemented | No disambiguation UI. |
| Wrong-direction selection rate | Not measurable | No ranking or direction filter exists. |
| Empty-result frequency | Not measurable | No empty state exists. |
| Station autocomplete | Not implemented | Free text is stored verbatim. |
| Median response time | Not recorded | No request is made. |

## 4. Representative probes and actual behavior

| Query | Expected relevant result | Actual |
|---|---|---|
| `12602` | Chennai Mail / Mangalore–Chennai Mail | No train-number field; cannot submit. |
| `Chennai Mail` | 12602/12623 family with direction choice | No train-name field; cannot submit. |
| `Chenai Mail` | Tolerant match to Chennai Mail | No fuzzy search; cannot submit. |
| `ചെന്നൈ മെയിൽ` | Malayalam match to Chennai Mail | No Malayalam search; cannot submit. |
| `Chennai mail train` | Natural-language resolution | No NL search; cannot submit. |
| `Calicut` | Canonical Kozhikode/CLT with disambiguation | Stored verbatim as “Calicut”; no canonical code. |
| `Kochi` | Ambiguous Ernakulam/Ernakulam Town/Vyttila choice | No lookup; free text accepted. |
| `Trivandrum` | Canonical Thiruvananthapuram/TVC | Stored verbatim; no alias resolution. |
| `Kollam ilekku train` | Manglish “train to Kollam” | No Manglish path; cannot submit. |
| `next train to Ernakulam` | Next departures with direction | No NL or departure ranking; cannot submit. |

## 5. Source-level explanation

`src/screens/JourneyPlanner.tsx:265–270` renders only `fromCode` and `toCode`, with a “Search trains” button disabled when `!configured`. There is no lookup call, no station dictionary, no train index and no ranking function. `src/integrations/transport.ts:226` calls the capabilities endpoint, but the deployed host returns SPA HTML for it.

The manual fallback accepts arbitrary text. In QA-015, “Calicut” was saved as the `from.name` with no code and no canonicalization. That is acceptable as an explicitly unverified manual record, but it is not search.

## 6. What a credible implementation needs

A real search layer needs a server-side or bundled index with normalized train numbers, names, station codes, station names, aliases and transliterations; typo-tolerant matching; direction and date context; deterministic ranking; an explicit ambiguity picker; a no-result state with suggestions; and cached/offline labeling. It must not ship a hard-coded timetable as if it were live.

Until that exists, all 237 cases remain `NOT IMPLEMENTED`. This is the largest single gap in the product and the reason the search release verdict is **NO-GO**.
