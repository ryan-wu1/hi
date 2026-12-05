from datetime import date, timedelta
import pytest
import impact
from impact import F


def test_car_baseline_from_factors():
    assert impact.car_kg_per_km() == pytest.approx(F["car_litres_per_100km"] / 100 * F["gasoline_kg_co2_per_litre"])


def test_bus_trip_is_deterministic():
    a, b = impact.action_impact("bus", 6), impact.action_impact("bus", 6)
    assert a == b
    assert a["co2e_avoided_kg"] == pytest.approx(round(6 * (impact.car_kg_per_km() - F["bus_kg_co2e_per_km"]), 3))


def test_bike_and_walk_avoid_full_car_emissions():
    for m in ("bike", "walk"):
        r = impact.action_impact(m, 3)
        assert r["co2e_avoided_kg"] == pytest.approx(round(3 * impact.car_kg_per_km(), 3))


def test_car_avoids_nothing_and_is_not_car_free():
    r = impact.action_impact("car", 10)
    assert r["co2e_avoided_kg"] == 0 and r["car_free"] is False


def test_refill_uses_fixed_factor():
    assert impact.action_impact("refill")["co2e_avoided_kg"] == F["refill_kg_co2e_avoided"]


def test_errand_default_distance():
    assert impact.action_impact("errand")["km"] == F["default_errand_km"]


@pytest.mark.parametrize("km", [0, -2, 501, "abc", None, float("nan")])
def test_bad_distance_rejected(km):
    with pytest.raises((ValueError, TypeError)):
        impact.action_impact("bus", km)


def test_unknown_mode_rejected():
    with pytest.raises(ValueError):
        impact.action_impact("rocket", 3)


def test_streak_counts_from_yesterday_if_today_empty():
    t = date(2026, 12, 5)
    days = [t - timedelta(days=i) for i in (1, 2, 3, 4, 6)]
    assert impact.streak(days, t) == 4
    assert impact.streak(days + [t], t) == 5
    assert impact.streak([t - timedelta(days=2)], t) == 0


def test_green_index_caps_at_100():
    assert impact.green_index(0) == 0
    assert impact.green_index(F["green_index_target_kg"] / 2) == 50
    assert impact.green_index(999) == 100


def test_level():
    assert impact.level(0) == 1 and impact.level(F["level_kg"]) == 2


def test_zone_tree_estimate():
    r = impact.zone_tree_estimate(30, 1_000_000)
    assert r["cooling_c"] == pytest.approx(3 * F["cooling_c_per_10pct_canopy"])
    assert r["rain_litres"] == round(300_000 * F["rain_l_per_m2_canopy"])


def test_what_if_scales_bus_share():
    r = impact.what_if(2.0, 10.0, 50)
    assert r["after_kg"] == 11.0 and r["gain_kg"] == 1.0
    assert impact.what_if(2.0, 10.0, 500)["pct"] == 100


def test_every_factor_has_a_source_or_label():
    for r in impact.FACTOR_ROWS:
        assert r["source"].strip() and r["label"].strip(), r["key"]
