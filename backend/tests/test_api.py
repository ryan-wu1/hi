import io
from openpyxl import load_workbook


def test_log_and_stats(client):
    r = client.post("/api/log", json={"user_id": 1, "mode": "bus", "km": 6})
    assert r.status_code == 201
    j = r.get_json()
    assert j["stats"]["total_kg"] == j["impact"]["co2e_avoided_kg"]
    assert j["stats"]["streak"] == 1
    assert [b["id"] for b in j["new_badges"]] == ["first_step"]
    assert client.get("/api/stats/1").get_json()["week"][-1]["kg"] == j["impact"]["co2e_avoided_kg"]


def test_log_validation(client):
    assert client.post("/api/log", json={"user_id": 1, "mode": "bus", "km": -1}).status_code == 400
    assert client.post("/api/log", json={"user_id": 1, "mode": "jet", "km": 1}).status_code == 400
    assert client.post("/api/log", json={"user_id": 99, "mode": "bus", "km": 1}).status_code == 404


def test_zone_colour_changes_after_log(client):
    before = {f["properties"]["id"]: f["properties"]["green_index"] for f in client.get("/api/zones").get_json()["features"]}
    r = client.post("/api/log", json={"user_id": 1, "mode": "bike", "km": 10}).get_json()
    after = {f["properties"]["id"]: f["properties"]["green_index"] for f in client.get("/api/zones").get_json()["features"]}
    assert after[3] > before[3] and r["zone"]["after"] > r["zone"]["before"]


def test_undo(client):
    j = client.post("/api/log", json={"user_id": 1, "mode": "walk", "km": 2}).get_json()
    assert client.delete(f"/api/actions/{j['action_id']}").get_json()["stats"]["total_kg"] == 0


def test_profile_update_and_validation(client):
    r = client.put("/api/users/1", json={"email": "a@b.co", "phone": "905-555-0100", "status": "On the bus", "zone_id": 2})
    assert r.status_code == 200 and r.get_json()["zone_name"]
    assert client.put("/api/users/1", json={"email": "nope"}).status_code == 400
    assert client.put("/api/users/1", json={"avatar": "javascript:alert(1)"}).status_code == 400
    assert client.put("/api/users/1", json={"zone_id": 42}).status_code == 400
    assert client.put("/api/users/1", json={"name": ""}).status_code == 400


def test_friends(client):
    j = client.post("/api/users/1/friends", json={"friend_id": 2}).get_json()
    assert [f["id"] for f in j["friends"]] == [2]
    assert [f["id"] for f in client.get("/api/users/2").get_json()["friends"]] == [1]
    assert client.post("/api/users/1/friends", json={"friend_id": 1}).status_code == 400
    assert client.delete("/api/users/1/friends/2").get_json()["friends"] == []


def test_export_opens_as_xlsx(client):
    client.post("/api/log", json={"user_id": 1, "mode": "bus", "km": 6})
    wb = load_workbook(io.BytesIO(client.get("/api/export.xlsx").data))
    assert wb.sheetnames == ["Logs", "Factors"] and wb["Logs"].max_row == 2


def test_seeded_demo_story(seeded):
    s = seeded.get("/api/stats/1").get_json()
    assert s["streak"] == 4
    lb = seeded.get("/api/leaderboard?user_id=1").get_json()
    assert lb["headline"].startswith("Zone 3 is") and "behind Zone 1" in lb["headline"]
    j = seeded.post("/api/log", json={"user_id": 1, "mode": "bus", "km": 6}).get_json()
    assert j["stats"]["streak"] == 5
    assert "car_free_week" in [b["id"] for b in j["new_badges"]]
    assert j["zone"]["after"] > j["zone"]["before"]


def test_all_five_badges_reachable(seeded):
    seeded.post("/api/log", json={"user_id": 1, "mode": "bus", "km": 6})
    seeded.post("/api/log", json={"user_id": 1, "mode": "go_train", "km": 30})
    assert all(b["unlocked"] for b in seeded.get("/api/stats/1").get_json()["badges"])


def test_challenge_and_whatif(seeded):
    c = seeded.get("/api/challenge/1").get_json()
    assert 0 <= c["progress"] <= 1 and c["target"] == 25
    w0, w50 = seeded.get("/api/whatif?pct=0").get_json(), seeded.get("/api/whatif?pct=50").get_json()
    assert w0["after_kg"] == w0["before_kg"] and w50["after_kg"] > w50["before_kg"]
