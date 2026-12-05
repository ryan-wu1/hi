"""CanopyQuest API (Flask + SQLite). Run: python backend/app.py, then open http://localhost:5000"""
import base64, os, re
from datetime import date, timedelta
from flask import Flask, g, jsonify, request, send_file, abort

import db as dbm
import impact
import badges as badge_rules
import cv as cvscan
from export import build_xlsx

HERE = os.path.dirname(os.path.abspath(__file__))
FRONTEND = os.path.join(os.path.dirname(HERE), "frontend")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PROFILE_FIELDS = ["name", "email", "phone", "status", "school", "bio", "zone_id", "avatar"]
MAX_AVATAR = 400_000  # characters of data URL


def create_app(db_path=None, today=None):
    app = Flask(__name__, static_folder=FRONTEND, static_url_path="")
    app.config["DB"] = db_path or os.environ.get("CANOPY_DB", os.path.join(HERE, "canopy.db"))
    app.config["TODAY"] = today
    app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024
    dbm.init(app.config["DB"])
    ZONES = impact.load_zones()
    ZONE_IDS = {f["properties"]["id"] for f in ZONES["features"]}
    ZONE_NAMES = {f["properties"]["id"]: f["properties"]["name"] for f in ZONES["features"]}

    def today_():
        t = app.config["TODAY"]
        return t if t else date.today()

    def con():
        if "con" not in g:
            g.con = dbm.connect(app.config["DB"])
        return g.con

    @app.teardown_appcontext
    def close(_):
        c = g.pop("con", None)
        if c:
            c.close()

    def bad(msg, code=400):
        return jsonify({"error": msg}), code

    def get_user(uid):
        u = con().execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
        if not u:
            abort(404)
        return u

    def week_start():
        return (today_() - timedelta(days=6)).isoformat()

    # ---------- stats ----------
    def user_stats(uid):
        rows = con().execute("SELECT * FROM actions WHERE user_id=? ORDER BY day, id", (uid,)).fetchall()
        t = today_()
        total = sum(r["co2e_avoided_kg"] for r in rows)
        cf_days = [date.fromisoformat(r["day"]) for r in rows if r["car_free"]]
        s = {
            "total_kg": round(total, 3),
            "streak": impact.streak(cf_days, t),
            "transit_trips": sum(1 for r in rows if r["mode"] in impact.TRANSIT),
            "car_free_count": sum(1 for r in rows if r["car_free"]),
            "actions": len(rows),
        }
        lk = impact.F["level_kg"]
        s["level"] = impact.level(total)
        s["level_progress"] = round((total % lk) / lk, 3)
        s["next_level_kg"] = round(lk - (total % lk), 2)
        week = []
        for i in range(6, -1, -1):
            d = (t - timedelta(days=i)).isoformat()
            week.append({"day": d, "kg": round(sum(r["co2e_avoided_kg"] for r in rows if r["day"] == d), 3)})
        s["week"] = week
        s["week_kg"] = round(sum(w["kg"] for w in week), 3)
        have = {r["badge"]: r["unlocked_at"] for r in con().execute("SELECT * FROM badges WHERE user_id=?", (uid,))}
        s["badges"] = [{"id": b, "name": n, "desc": d, "icon": i, "unlocked": b in have, "unlocked_at": have.get(b)}
                       for b, n, d, i in badge_rules.BADGES]
        s["recent"] = [dict(r) | {"label": impact.MODES[r["mode"]][0]} for r in reversed(rows[-8:])]
        return s

    def award(uid, s):
        have = {r["badge"] for r in con().execute("SELECT badge FROM badges WHERE user_id=?", (uid,))}
        new = badge_rules.earned(s) - have
        for b in new:
            con().execute("INSERT INTO badges VALUES (?,?,?)", (uid, b, today_().isoformat()))
        con().commit()
        return [ {"id": b, "name": n, "desc": d, "icon": i} for b, n, d, i in badge_rules.BADGES if b in new]

    def zone_rows():
        ws = week_start()
        agg = {r["zone_id"]: r for r in con().execute(
            "SELECT zone_id, SUM(co2e_avoided_kg) kg, COUNT(*) n, SUM(car_free) cf FROM actions WHERE day>=? AND day<=? GROUP BY zone_id",
            (ws, today_().isoformat()))}
        residents = {r["zone_id"]: r["n"] for r in con().execute("SELECT zone_id, COUNT(*) n FROM users GROUP BY zone_id")}
        out = []
        for f in ZONES["features"]:
            p = f["properties"]
            a = agg.get(p["id"])
            kg = round(a["kg"], 3) if a else 0.0
            area = impact.polygon_area_m2(f["geometry"]["coordinates"][0])
            out.append(dict(p, kg_7d=kg, actions_7d=a["n"] if a else 0, car_free_7d=a["cf"] if a else 0,
                            green_index=impact.green_index(kg), residents=residents.get(p["id"], 0),
                            area_km2=round(area / 1e6, 2), trees=impact.zone_tree_estimate(p["canopy_pct"], area)))
        return out

    def behind_line(zid, zones):
        ranked = sorted(zones, key=lambda z: -z["kg_7d"])
        me = next(z for z in zones if z["id"] == zid)
        leader = ranked[0]
        if leader["id"] == zid:
            second = ranked[1] if len(ranked) > 1 else None
            lead = round(me["kg_7d"] - (second["kg_7d"] if second else 0), 1)
            return f"Zone {zid} leads this week, {lead} kg CO2e ahead of Zone {second['id']}." if second else f"Zone {zid} leads."
        gap = round(leader["kg_7d"] - me["kg_7d"], 1)
        return f"Zone {zid} is {gap} kg CO2e behind Zone {leader['id']} this week."

    # ---------- routes ----------
    @app.get("/")
    def index():
        return send_file(os.path.join(FRONTEND, "index.html"))

    @app.get("/api/health")
    def health():
        return jsonify({"ok": True, "today": today_().isoformat(), "ocr": cvscan.ocr_available()})

    @app.get("/api/factors")
    def factors():
        return jsonify({"factors": impact.FACTOR_ROWS, "car_kg_per_km": round(impact.car_kg_per_km(), 4),
                        "modes": {k: v[0] for k, v in impact.MODES.items()}})

    @app.get("/api/users")
    def users():
        rows = con().execute("SELECT id,name,avatar,status,zone_id,is_sample FROM users ORDER BY id").fetchall()
        return jsonify([dict(r) for r in rows])

    def clean_profile(body, partial):
        out = {}
        for k in PROFILE_FIELDS:
            if k not in body:
                continue
            v = body[k]
            if k == "zone_id":
                try:
                    v = int(v)
                except (TypeError, ValueError):
                    raise ValueError("zone must be a number")
                if v not in ZONE_IDS:
                    raise ValueError("unknown zone")
            else:
                v = str(v or "").strip()
                limit = MAX_AVATAR if k == "avatar" else (600 if k == "bio" else 160)
                if len(v) > limit:
                    raise ValueError(f"{k} is too long")
                if k == "email" and v and not EMAIL_RE.match(v):
                    raise ValueError("email looks wrong")
                if k == "phone" and v and not re.fullmatch(r"[0-9+()\-. ]{7,20}", v):
                    raise ValueError("phone looks wrong")
                if k == "avatar" and v and not re.match(r"^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$", v):
                    raise ValueError("picture must be a PNG, JPEG or WebP image")
            out[k] = v
        if not partial and not out.get("name"):
            raise ValueError("name is required")
        if "name" in out and not out["name"]:
            raise ValueError("name is required")
        return out

    @app.post("/api/users")
    def create_user():
        try:
            p = clean_profile(request.get_json(force=True) or {}, partial=False)
        except ValueError as e:
            return bad(str(e))
        p.setdefault("zone_id", 1)
        cols = ",".join(p)
        cur = con().execute(f"INSERT INTO users ({cols}) VALUES ({','.join('?' * len(p))})", list(p.values()))
        con().commit()
        return jsonify(profile_json(cur.lastrowid)), 201

    def profile_json(uid):
        u = dict(get_user(uid))
        fr = con().execute("SELECT u.id,u.name,u.avatar,u.status,u.zone_id FROM friends f JOIN users u ON u.id=f.friend_id WHERE f.user_id=? ORDER BY u.name", (uid,)).fetchall()
        friends = []
        for f in fr:
            st = user_stats(f["id"])
            friends.append(dict(f) | {"streak": st["streak"], "week_kg": st["week_kg"], "level": st["level"],
                                      "badges": sum(b["unlocked"] for b in st["badges"])})
        u["friends"] = friends
        u["zone_name"] = ZONE_NAMES.get(u["zone_id"])
        return u

    @app.get("/api/users/<int:uid>")
    def get_profile(uid):
        return jsonify(profile_json(uid))

    @app.put("/api/users/<int:uid>")
    def update_profile(uid):
        get_user(uid)
        try:
            p = clean_profile(request.get_json(force=True) or {}, partial=True)
        except ValueError as e:
            return bad(str(e))
        if p:
            con().execute(f"UPDATE users SET {','.join(k + '=?' for k in p)} WHERE id=?", list(p.values()) + [uid])
            con().commit()
        return jsonify(profile_json(uid))

    @app.post("/api/users/<int:uid>/friends")
    def add_friend(uid):
        get_user(uid)
        try:
            fid = int((request.get_json(force=True) or {}).get("friend_id"))
        except (TypeError, ValueError):
            return bad("friend_id is required")
        get_user(fid)
        if fid == uid:
            return bad("you cannot add yourself")
        con().execute("INSERT OR IGNORE INTO friends VALUES (?,?)", (uid, fid))
        con().execute("INSERT OR IGNORE INTO friends VALUES (?,?)", (fid, uid))
        con().commit()
        return jsonify(profile_json(uid))

    @app.delete("/api/users/<int:uid>/friends/<int:fid>")
    def remove_friend(uid, fid):
        con().execute("DELETE FROM friends WHERE (user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?)", (uid, fid, fid, uid))
        con().commit()
        return jsonify(profile_json(uid))

    @app.post("/api/log")
    def log_action():
        body = request.get_json(force=True) or {}
        try:
            uid = int(body.get("user_id"))
        except (TypeError, ValueError):
            return bad("user_id is required")
        u = get_user(uid)
        try:
            imp = impact.action_impact(body.get("mode"), body.get("km"))
        except ValueError as e:
            return bad(str(e))
        day = today_().isoformat()
        source = body.get("source") if body.get("source") in ("tap", "scan") else "tap"
        zbefore = next(z for z in zone_rows() if z["id"] == u["zone_id"])["green_index"]
        cur = con().execute("INSERT INTO actions (user_id,zone_id,mode,km,co2e_avoided_kg,car_free,source,day) VALUES (?,?,?,?,?,?,?,?)",
                            (uid, u["zone_id"], imp["mode"], imp["km"], imp["co2e_avoided_kg"], int(imp["car_free"]), source, day))
        con().commit()
        s = user_stats(uid)
        new = award(uid, s)
        s = user_stats(uid)
        zafter = next(z for z in zone_rows() if z["id"] == u["zone_id"])["green_index"]
        return jsonify({"action_id": cur.lastrowid, "impact": imp, "label": impact.MODES[imp["mode"]][0],
                        "new_badges": new, "stats": s, "zone": {"id": u["zone_id"], "before": zbefore, "after": zafter}}), 201

    @app.delete("/api/actions/<int:aid>")
    def undo(aid):
        r = con().execute("SELECT * FROM actions WHERE id=?", (aid,)).fetchone()
        if not r:
            abort(404)
        con().execute("DELETE FROM actions WHERE id=?", (aid,))
        con().commit()
        return jsonify({"ok": True, "stats": user_stats(r["user_id"])})

    @app.get("/api/stats/<int:uid>")
    def stats(uid):
        get_user(uid)
        return jsonify(user_stats(uid))

    @app.get("/api/zones")
    def zones():
        rows = {z["id"]: z for z in zone_rows()}
        feats = [dict(f, properties=rows[f["properties"]["id"]]) for f in ZONES["features"]]
        return jsonify({"type": "FeatureCollection", "features": feats, "shoreline": ZONES.get("shoreline", [])})

    @app.get("/api/leaderboard")
    def leaderboard():
        ws = week_start()
        users_ = [dict(r) for r in con().execute(
            "SELECT u.id,u.name,u.avatar,u.zone_id,u.is_sample, COALESCE(SUM(CASE WHEN a.day>=? THEN a.co2e_avoided_kg END),0) week_kg,"
            " COALESCE(SUM(a.co2e_avoided_kg),0) total_kg FROM users u LEFT JOIN actions a ON a.user_id=u.id GROUP BY u.id ORDER BY week_kg DESC", (ws,))]
        for u in users_:
            u["week_kg"], u["total_kg"] = round(u["week_kg"], 2), round(u["total_kg"], 2)
        zs = sorted(zone_rows(), key=lambda z: -z["kg_7d"])
        uid = request.args.get("user_id", type=int)
        headline = None
        if uid:
            headline = behind_line(get_user(uid)["zone_id"], zs)
        return jsonify({"users": users_, "zones": [{k: z[k] for k in ("id", "name", "kg_7d", "green_index", "actions_7d")} for z in zs],
                        "headline": headline})

    @app.get("/api/challenge/<int:uid>")
    def challenge(uid):
        u = get_user(uid)
        zs = zone_rows()
        me = next(z for z in zs if z["id"] == u["zone_id"])
        target = int(impact.F["challenge_target_actions"])
        return jsonify({"zone_id": me["id"], "zone_name": me["name"], "car_free_7d": me["car_free_7d"], "target": target,
                        "progress": round(min(me["car_free_7d"] / target, 1), 3), "kg_7d": me["kg_7d"],
                        "line": behind_line(me["id"], zs)})

    @app.get("/api/whatif")
    def whatif():
        pct = request.args.get("pct", default=20, type=float)
        ws = week_start()
        r = con().execute("SELECT COALESCE(SUM(co2e_avoided_kg),0) t, COALESCE(SUM(CASE WHEN mode='bus' THEN co2e_avoided_kg END),0) b,"
                          " SUM(mode='bus') n FROM actions WHERE day>=?", (ws,)).fetchone()
        out = impact.what_if(r["b"], r["t"], pct)
        out["bus_trips_7d"] = r["n"] or 0
        return jsonify(out)

    @app.post("/api/scan")
    def scan():
        data = None
        if "image" in request.files:
            data = request.files["image"].read()
        else:
            body = request.get_json(silent=True) or {}
            img = body.get("image", "")
            if "," in img:
                img = img.split(",", 1)[1]
            try:
                data = base64.b64decode(img, validate=True) if img else None
            except ValueError:
                return bad("image is not valid base64")
        if not data:
            return bad("no image")
        try:
            res = cvscan.scan(data)
        except ValueError as e:
            return bad(str(e))
        finally:
            data = None  # the image is never stored
        return jsonify(res)

    @app.get("/api/export.xlsx")
    def export():
        return send_file(build_xlsx(con()), as_attachment=True, download_name="canopyquest_logs.xlsx",
                         mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    return app


if __name__ == "__main__":
    create_app().run(host="127.0.0.1", port=int(os.environ.get("PORT", 5000)), debug=False)
