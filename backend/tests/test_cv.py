import glob, os
import pytest
import cv

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def test_parser_keywords():
    assert cv.parse("Oakville Transit PRESTO fare $3.20 2026-12-05")["mode"] == "bus"
    assert cv.parse("GO Transit Oakville GO to Union Station 34 km")["mode"] == "go_train"
    p = cv.parse("Zero waste refill station, bulk soap. Total $6.40 05/12/2026")
    assert p["mode"] == "refill" and p["amount"] == 6.40 and p["date"] == "2026-12-05"
    assert cv.parse("grocery store milk eggs")["mode"] is None


@pytest.mark.skipif(not cv.ocr_available(), reason="Tesseract not installed")
def test_sample_receipts_parse(tmp_path):
    import make_sample_receipts as m
    m.OUT = str(tmp_path); m.main()
    files = sorted(glob.glob(str(tmp_path / "*.png")))
    expected = ["bus", "go_train", "refill", "bus", "refill"]
    got = [cv.scan(open(f, "rb").read())["mode"] for f in files]
    assert sum(g == e for g, e in zip(got, expected)) >= 4, got


def test_scan_endpoint_rejects_garbage(client):
    assert client.post("/api/scan", json={"image": "!!!"}).status_code == 400
    assert client.post("/api/scan", json={}).status_code == 400
