"""Build data/zones.geojson: six rough Oakville zones.

The shapes are approximations drawn from four reference lines (lake shore,
QEW, Dundas St, Hwy 407) and a few north-south splits. They are for a demo
map, not survey boundaries. Each zone gets the canopy % of its dominant land
use from the Town of Oakville 2006 UFORE study (data/zone_land_use.csv).
Run: python data/prepare.py
"""
import csv, json, os

HERE = os.path.dirname(os.path.abspath(__file__))

# (lon, lat) polylines, west to east
SHORE = [(-79.785, 43.360), (-79.720, 43.385), (-79.690, 43.415), (-79.665, 43.438), (-79.625, 43.470)]
QEW   = [(-79.785, 43.405), (-79.690, 43.455), (-79.625, 43.492)]
DUNDAS= [(-79.785, 43.445), (-79.690, 43.494), (-79.625, 43.530)]
H407  = [(-79.785, 43.480), (-79.690, 43.528), (-79.625, 43.560)]

def y_at(line, x):
    for (x1, y1), (x2, y2) in zip(line, line[1:]):
        if x1 <= x <= x2:
            return y1 + (y2 - y1) * (x - x1) / (x2 - x1)
    raise ValueError(x)

def band(lower, upper, x0, x1, steps=8):
    xs = [x0 + (x1 - x0) * i / steps for i in range(steps + 1)]
    ring = [(x, y_at(lower, x)) for x in xs] + [(x, y_at(upper, x)) for x in reversed(xs)]
    ring.append(ring[0])
    return [[round(x, 5), round(y, 5)] for x, y in ring]

ZONES = [
    # id, name, lower, upper, west, east, dominant land use
    (1, "Bronte",                    SHORE, QEW,    -79.785, -79.715, "Residential Medium + High Density"),
    (2, "Old Oakville & Eastlake",   SHORE, QEW,    -79.715, -79.625, "Residential Low Density"),
    (3, "Glen Abbey",                QEW,   DUNDAS, -79.785, -79.705, "Residential Low Density"),
    (4, "Uptown Core & River Oaks",  QEW,   DUNDAS, -79.705, -79.665, "Commercial"),
    (5, "Iroquois Ridge",            QEW,   DUNDAS, -79.665, -79.625, "Residential Medium + High Density"),
    (6, "North Oakville",            DUNDAS, H407,  -79.785, -79.625, "Employment + Industrial"),
]

def main():
    canopy = {r["land_use"]: float(r["canopy_pct"]) for r in csv.DictReader(open(os.path.join(HERE, "zone_land_use.csv")))}
    feats = []
    for zid, name, lo, hi, w, e, lu in ZONES:
        feats.append({"type": "Feature",
                      "properties": {"id": zid, "name": name, "land_use": lu, "canopy_pct": canopy[lu]},
                      "geometry": {"type": "Polygon", "coordinates": [band(lo, hi, w, e)]}})
    json.dump({"type": "FeatureCollection", "features": feats, "shoreline": [list(p) for p in SHORE]}, open(os.path.join(HERE, "zones.geojson"), "w"), indent=1)
    print("wrote", len(feats), "zones")

if __name__ == "__main__":
    main()
