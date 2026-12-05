# 🌳 CanopyQuest

An eco-habit tracker for Oakville students. Log a bus, GO Train, bike or walk trip, a refill or a car-free errand, and watch your CO2e avoided, car-free streak and your zone's Green Index climb on the map.

**Hackathon: HTR 2026 (city sustainability).** All 17 organizer tasks are built. Sample users are labelled demo data; every CO2e figure is an estimate from a cited (or clearly labelled) factor.

## Run it (5 minutes)

1. Install **Python 3.11+** and **Tesseract** (free OCR engine, needed only for the webcam scan):
   - Windows: installer from https://github.com/UB-Mannheim/tesseract/wiki (tick "add to PATH")
   - macOS: `brew install tesseract` · Ubuntu: `sudo apt install tesseract-ocr`
2. Start it: `./run.sh` (macOS/Linux) or double-click `run.bat` (Windows).
   By hand: `python -m venv .venv`, activate it, `pip install -r requirements.txt`, `python backend/seed.py`, `python backend/app.py`.
3. Open **http://localhost:5000**.

Reset the demo any time with `python backend/seed.py`. Run tests with `python -m pytest backend/tests`.

## What's in the app

| Screen | What it does |
|---|---|
| **Top bar** | Live clock and date, user switcher (with picture), tabs |
| **Dashboard & quick controls** | One-tap logging (distance chips 1/3/6/10 km + 7 habits), webcam scan with confirm step, kg CO2e avoided, car-free streak, level (one per 5 kg), 7-day bar chart, badges, zone challenge, recent actions with undo |
| **Neighbourhood** | Leaflet map of 6 Oakville zones coloured by Green Index (your zone outlined), zone card (canopy %, cooling °C, rain caught), weekly car-free challenge, team board (zones / people), what-if slider, 3D zone view with a bus and a bike rack |
| **Profile** | Switch or create users, picture upload, name, status, email, phone, school, home zone, about; friends list with their streaks; badge collection; Excel download; sources table |

Badges: First Step, On a Roll (3-day streak), Car-Free Week (5-day streak), Transit Regular (5 bus/GO trips), 5 kg Club.

## How it works

```
frontend/ (HTML + CSS + vanilla JS, Leaflet, Three.js; vendored, no build step)
   │  fetch JSON
backend/app.py (Flask)  ──  impact.py (reads data/factors.csv only)
   │                        badges.py, cv.py (OpenCV + Tesseract), export.py (openpyxl)
backend/canopy.db (SQLite)
```

| File | Purpose |
|---|---|
| `data/factors.csv` | Every coefficient, each with a source or "team estimate" |
| `data/prepare.py` → `data/zones.geojson` | Six approximate zone shapes + canopy % by land use |
| `backend/impact.py` | Deterministic impact engine, streaks, levels, Green Index, tree estimate, what-if |
| `backend/app.py` | API: `/api/log`, `/api/stats/<id>`, `/api/leaderboard`, `/api/zones`, `/api/challenge/<id>`, `/api/whatif`, `/api/scan`, `/api/export.xlsx`, `/api/users` (+ friends) |
| `backend/cv.py` | Grayscale → adaptive threshold → Tesseract → keyword parser (PRESTO, Oakville Transit, GO, refill, bulk, zero waste) + date/amount/km regex |
| `backend/seed.py` | 3 sample users, 30 actions; Alex ends on a 4-day bus streak |
| `backend/make_sample_receipts.py` | 5 printable test receipts (`sample_receipts/`) |
| `docs/pitch.md` | Pitch, 90-second demo script, Q&A cheat sheet, sources slide |

## Formulas (all labelled "estimated" in the app)

- Car baseline per km = `car_litres_per_100km / 100 × gasoline_kg_co2_per_litre` = 8.6/100 × 2.29 = 0.197 kg
- CO2e avoided = km × (car per km − mode per km), never below 0. Refill = fixed factor.
- Green Index (0–100) = zone kg avoided in the last 7 days ÷ 20 kg target, capped at 100
- Zone cooling = canopy % ÷ 10 × 0.3 °C · Rain caught = zone area × canopy % × 66 L per m² of canopy

## Still estimated or open

- Local bus factor (0.10 kg per passenger-km) and refill factor (0.08 kg) are **team estimates**.
- GO Train uses intercity passenger rail (RAC 2024) as the closest cited factor.
- Zone shapes are rough; zone canopy % comes from Oakville's 2006 tree study by land use.
- The rain figure is from a US study, not Oakville.
- The bike rack is built in code; drop the team's CAD export at `frontend/models/bike_rack.glb` to replace it.
- The street-map background tiles need internet; everything else runs offline on localhost.
