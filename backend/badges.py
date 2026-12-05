"""Five badges. Rules read the user's stats; thresholds come from factors.csv where they are numbers."""
from impact import F

BADGES = [
    ("first_step", "First Step", "Log your first car-free action", "🌱"),
    ("on_a_roll", "On a Roll", "3-day car-free streak", "🔥"),
    ("car_free_week", "Car-Free Week", "5-day car-free streak", "🏆"),
    ("transit_regular", "Transit Regular", "5 bus or GO trips", "🚌"),
    ("five_kg_club", "5 kg Club", "Avoid 5 kg CO2e", "🌳"),
]


def earned(s):
    """s: dict with car_free_count, streak, transit_trips, total_kg"""
    out = set()
    if s["car_free_count"] >= 1: out.add("first_step")
    if s["streak"] >= 3: out.add("on_a_roll")
    if s["streak"] >= 5: out.add("car_free_week")
    if s["transit_trips"] >= F["transit_regular_trips"]: out.add("transit_regular")
    if s["total_kg"] >= F["level_kg"]: out.add("five_kg_club")
    return out
