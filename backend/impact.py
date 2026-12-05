"""CanopyQuest impact engine.

Every number comes from data/factors.csv; none are typed into this file.
Same input -> same output. All results are estimates.
"""
import csv, json, math, os
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")

MODES = {
    # mode: (label, factor key, is_trip, counts_as_transit)
    "bus":      ("Bus", "bus_kg_co2e_per_km", True, True),
    "go_train": ("GO Train", "go_train_kg_co2e_per_km", True, True),
    "bike":     ("Bike", "bike_kg_co2e_per_km", True, False),
    "walk":     ("Walk", "walk_kg_co2e_per_km", True, False),
    "errand":   ("Car-free errand", "errand_kg_co2e_per_km", True, False),
    "refill":   ("Refill", None, False, False),
    "car":      ("Car", None, True, False),
}
CAR_FREE = {"bus", "go_train", "bike", "walk", "errand", "refill"}
TRANSIT = {"bus", "go_train"}


def load_factors(path=None):
    path = path or os.path.join(DATA, "factors.csv")
    with open(path, newline="") as f:
        rows = list(csv.DictReader(f))
    return {r["key"]: float(r["value"]) for r in rows}, rows


F, FACTOR_ROWS = load_factors()


def car_kg_per_km(f=F):
    # NRCan: litres per 100 km x 2.29 kg CO2 per litre
    return f["car_litres_per_100km"] / 100.0 * f["gasoline_kg_co2_per_litre"]


def action_impact(mode, km=None, f=F):
    """kg CO2e avoided versus driving the same distance."""
    if mode not in MODES:
        raise ValueError(f"unknown mode: {mode}")
    if mode == "refill":
        return {"mode": mode, "km": 0.0, "co2e_avoided_kg": round(f["refill_kg_co2e_avoided"], 3),
                "car_kg": None, "this_kg": None, "car_free": True, "estimated": True}
    if km is None or km == "":
        km = f["default_errand_km"] if mode == "errand" else None
    if km is None:
        raise ValueError("distance (km) is required")
    km = float(km)
    if not math.isfinite(km) or km <= 0 or km > 500:
        raise ValueError("distance must be between 0 and 500 km")
    car = km * car_kg_per_km(f)
    this = car if mode == "car" else km * f[MODES[mode][1]]
    return {"mode": mode, "km": round(km, 2), "co2e_avoided_kg": round(max(car - this, 0.0), 3),
            "car_kg": round(car, 3), "this_kg": round(this, 3), "car_free": mode in CAR_FREE, "estimated": True}


def level(total_kg, f=F):
    return int(total_kg // f["level_kg"]) + 1


def streak(days, today):
    """Consecutive car-free days ending today, or yesterday if today has none yet."""
    s = set(days)
    d = today if today in s else today - timedelta(days=1)
    n = 0
    while d in s:
        n += 1
        d -= timedelta(days=1)
    return n


def green_index(kg_7d, f=F):
    """0-100: zone kg CO2e avoided in 7 days against the target."""
    return round(100 * min(kg_7d / f["green_index_target_kg"], 1.0), 1)


def polygon_area_m2(ring):
    """Approximate area of a lon/lat ring (equirectangular projection)."""
    lat0 = math.radians(sum(p[1] for p in ring) / len(ring))
    kx, ky = 111320 * math.cos(lat0), 110540
    pts = [(x * kx, y * ky) for x, y in ring]
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(pts, pts[1:]))) / 2


def zone_tree_estimate(canopy_pct, area_m2, f=F):
    """Cooling (deg C vs no canopy) and rain intercepted by the zone's canopy. Estimates."""
    cooling = canopy_pct / 10.0 * f["cooling_c_per_10pct_canopy"]
    canopy_m2 = area_m2 * canopy_pct / 100.0
    litres = canopy_m2 * f["rain_l_per_m2_canopy"]
    return {"cooling_c": round(cooling, 2), "canopy_m2": round(canopy_m2), "rain_litres": round(litres), "estimated": True}


def what_if(bus_trips_kg_7d, total_kg_7d, pct):
    """Weekly total if pct% more bus trips were taken (each new trip like the average logged one)."""
    pct = max(0.0, min(float(pct), 100.0))
    after = total_kg_7d + bus_trips_kg_7d * pct / 100.0
    return {"pct": pct, "before_kg": round(total_kg_7d, 2), "after_kg": round(after, 2),
            "gain_kg": round(after - total_kg_7d, 2), "estimated": True}


def load_zones():
    with open(os.path.join(DATA, "zones.geojson")) as f:
        return json.load(f)
