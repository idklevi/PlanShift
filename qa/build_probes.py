#!/usr/bin/env python3
"""Build a non-fabricated Southern Railway probe register.

The 30 identities are public timetable identities used only to probe whether
PlanShift can resolve a train and direction. The 25 routes probe the station
pair form. No row claims a successful provider lookup.
"""
import csv
from pathlib import Path

OUT = Path(__file__).resolve().parent / "artifacts" / "southern-railway-probes.csv"
DATE = "2026-12-12 20:15 IST"

trains = [
    ("12625", "Kerala Express", "TVC", "NDLS"),
    ("12626", "Kerala Express", "NDLS", "TVC"),
    ("12623", "Chennai Mail", "MAS", "TVC"),
    ("12624", "Chennai Mail", "TVC", "MAS"),
    ("12695", "Chennai–Thiruvananthapuram Superfast", "MAS", "TVC"),
    ("12696", "Thiruvananthapuram–Chennai Superfast", "TVC", "MAS"),
    ("12431", "Thiruvananthapuram–Hazrat Nizamuddin Rajdhani", "TVC", "NZM"),
    ("12432", "Hazrat Nizamuddin–Thiruvananthapuram Rajdhani", "NZM", "TVC"),
    ("12617", "Mangala Lakshadweep Express", "ERS", "NZM"),
    ("12618", "Mangala Lakshadweep Express", "NZM", "ERS"),
    ("12201", "Kochuveli–Lokmanya Tilak Garib Rath", "KCVL", "LTT"),
    ("12202", "Lokmanya Tilak–Kochuveli Garib Rath", "LTT", "KCVL"),
    ("12081", "Kannur–Thiruvananthapuram Jan Shatabdi", "CAN", "TVC"),
    ("12082", "Thiruvananthapuram–Kannur Jan Shatabdi", "TVC", "CAN"),
    ("16347", "Mangalore Express", "TVC", "MAQ"),
    ("16348", "Mangalore Express", "MAQ", "TVC"),
    ("16603", "Maveli Express", "MAQ", "TVC"),
    ("16604", "Maveli Express", "TVC", "MAQ"),
    ("16605", "Ernad Express", "MAQ", "TVC"),
    ("16606", "Ernad Express", "TVC", "MAQ"),
    ("16649", "Parasuram Express", "MAQ", "CAPE"),
    ("16650", "Parasuram Express", "CAPE", "MAQ"),
    ("16301", "Venad Express", "SRR", "TVC"),
    ("16302", "Venad Express", "TVC", "SRR"),
    ("16307", "Alappuzha–Kannur Executive Express", "ALLP", "CAN"),
    ("16308", "Kannur–Alappuzha Executive Express", "CAN", "ALLP"),
    ("12601", "Chennai–Mangalore Mail", "MAS", "MAQ"),
    ("12602", "Mangalore–Chennai Mail", "MAQ", "MAS"),
    ("12685", "Chennai–Mangalore Superfast", "MAS", "MAQ"),
    ("12686", "Mangalore–Chennai Superfast", "MAQ", "MAS"),
]

routes = [
    ("TVC", "MAS"), ("MAS", "TVC"), ("TVC", "NDLS"), ("ERS", "NDLS"),
    ("ERS", "TVC"), ("TVC", "ERS"), ("ERS", "KTYM"), ("KTYM", "ERS"),
    ("ERS", "CLT"), ("CLT", "ERS"), ("CLT", "MAQ"), ("MAQ", "CLT"),
    ("CLT", "CAN"), ("CAN", "CLT"), ("TVC", "QLN"), ("QLN", "TVC"),
    ("ERS", "SRR"), ("SRR", "ERS"), ("TCR", "PGT"), ("PGT", "TCR"),
    ("TVC", "NCJ"), ("NCJ", "TVC"), ("MAS", "MAQ"), ("SBC", "ERS"),
    ("CAPE", "SBC"),
]

rows = []
for i, (number, name, frm, to) in enumerate(trains, 1):
    rows.append({
        "test_id": f"TR-{i:03d}",
        "case_class": "train_identity_and_direction",
        "input": f"{number} {name}",
        "from": frm,
        "to": to,
        "expected": "Resolve service number/name, direction, boarding date and scheduled times; reject wrong-direction match.",
        "status": "NOT IMPLEMENTED",
        "actual": "No train-name or train-number field exists. Only a station-code pair form is present, and its provider is disabled. Query cannot be submitted.",
        "root_cause": "src/screens/JourneyPlanner.tsx has only fromCode/toCode and provider-gated station-pair search; no train lookup endpoint is called.",
        "evidence": "qa/artifacts/search-capability.json; qa/artifacts/screenshots/qa-003-no-train-name-search.png",
        "tested_at_ist": DATE,
    })
for i, (frm, to) in enumerate(routes, 1):
    rows.append({
        "test_id": f"RT-{i:03d}",
        "case_class": "station_pair_route",
        "input": f"{frm} → {to}",
        "from": frm,
        "to": to,
        "expected": "Return direct trains for the service date with departure/arrival, direction and feasibility; no invented service.",
        "status": "BLOCKED",
        "actual": "Station-code fields accept the pair, but Search trains is disabled because no live transport provider is configured. Manual fallback records user-supplied data only.",
        "root_cause": "Static hosting has no /api/transport gateway; no RAILRADAR_API_KEY; live route returns SPA HTML.",
        "evidence": "qa/artifacts/api-fallback.json; qa/artifacts/search-capability.json",
        "tested_at_ist": DATE,
    })

OUT.parent.mkdir(parents=True, exist_ok=True)
with OUT.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
print(f"wrote {len(rows)} probes to {OUT}")
print(f"train identities: {len(trains)}, station routes: {len(routes)}")
