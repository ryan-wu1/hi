"""Load demo data: 3 SAMPLE users and 30 actions over the last 2 weeks.

Every action goes through the real /api/log endpoint with the date set to that
day, so streaks, badges and zone totals come out exactly as in live use.
Alex (the demo user) ends on a 4-day bus streak: logging today makes it 5 and
unlocks Car-Free Week. Run: python backend/seed.py
"""
import os, sys
from datetime import date, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from app import create_app, HERE

USERS = [
    dict(name="Alex Chen (sample)", email="alex.sample@example.com", phone="555-0101", zone_id=3,
         school="Sample Secondary School", status="Bus to school every day this week 🚌", bio="Demo user. Sample data."),
    dict(name="Priya Singh (sample)", email="priya.sample@example.com", phone="555-0102", zone_id=1,
         school="Sample Secondary School", status="Biking to the lake after class", bio="Sample data."),
    dict(name="Sam Okafor (sample)", email="sam.sample@example.com", phone="555-0103", zone_id=5,
         school="Sample Secondary School", status="Heading to the refill shop", bio="Sample data."),
]
FRIENDS = [(1, 2), (1, 3)]
# (user index, days ago, mode, km)
ACTIONS = [
    (1, 13, "bike", 3), (1, 11, "walk", 1.5), (1, 9, "bus", 6), (1, 8, "refill", None), (1, 6, "walk", 2),
    (1, 4, "bus", 6), (1, 3, "bus", 6), (1, 2, "bus", 6), (1, 1, "bus", 6),
    (2, 12, "bus", 8), (2, 10, "refill", None), (2, 9, "walk", 1.5), (2, 8, "refill", None), (2, 7, "bus", 5),
    (2, 6, "go_train", 25), (2, 5, "bike", 4), (2, 3, "walk", 2), (2, 2, "bike", 5), (2, 1, "bike", 3),
    (3, 13, "bus", 4), (3, 12, "walk", 1), (3, 10, "bike", 6), (3, 7, "refill", None), (3, 6, "go_train", 20),
    (3, 5, "bus", 10), (3, 4, "errand", 2), (3, 3, "refill", None), (3, 2, "car", 12), (3, 1, "walk", 1.2),
    (3, 12, "errand", 1),
]


def main(db_path=None, today=None):
    db_path = db_path or os.environ.get("CANOPY_DB", os.path.join(HERE, "canopy.db"))
    if os.path.exists(db_path):
        os.remove(db_path)
    today = today or date.today()
    app = create_app(db_path)
    c = app.test_client()
    for u in USERS:
        c.post("/api/users", json=dict(u))
    import sqlite3
    con = sqlite3.connect(db_path)
    con.execute("UPDATE users SET is_sample=1")
    con.commit(); con.close()
    for a, b in FRIENDS:
        c.post(f"/api/users/{a}/friends", json={"friend_id": b})
    for uid, ago, mode, km in sorted(ACTIONS, key=lambda x: -x[1]):
        app.config["TODAY"] = today - timedelta(days=ago)
        r = c.post("/api/log", json={"user_id": uid, "mode": mode, "km": km})
        assert r.status_code == 201, r.get_json()
    print(f"Seeded {len(USERS)} sample users and {len(ACTIONS)} actions into {db_path}")


if __name__ == "__main__":
    main()
