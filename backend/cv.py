"""Webcam scan: read a transit pass, PRESTO receipt or refill receipt.

OpenCV cleans the frame, Tesseract reads the text, a keyword parser maps it to
an action. The image is only held in memory and never written to disk; only the
parsed fields go back to the browser, and nothing is logged until the user confirms.
"""
import re
import numpy as np

try:
    import cv2
except ImportError:  # pragma: no cover
    cv2 = None
try:
    import pytesseract
except ImportError:  # pragma: no cover
    pytesseract = None

TRANSIT_WORDS = {"go_train": ["go train", "go transit", "union station", "oakville go", "bronte go", "metrolinx"],
                 "bus": ["oakville transit", "miway", "presto", "bus", "route", "transfer"]}
BUS_OPERATORS = ["oakville transit", "miway"]  # a named bus operator beats a GO mention
REFILL_WORDS = ["refill", "bulk", "zero waste", "zero-waste", "reusable", "bring your own"]

DATE_RE = re.compile(r"\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b|\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d)\b")
AMOUNT_RE = re.compile(r"\$\s?(\d{1,4}[.,]\d{2})")
KM_RE = re.compile(r"(\d{1,3}(?:[.,]\d)?)\s?km\b", re.I)


def ocr_available():
    if cv2 is None or pytesseract is None:
        return False
    try:
        pytesseract.get_tesseract_version()
        return True
    except Exception:
        return False


def preprocess(img_bytes):
    arr = np.frombuffer(img_bytes, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("could not read the image")
    h, w = img.shape[:2]
    if max(h, w) < 1400:  # upscale small webcam frames so Tesseract sees bigger letters
        s = 1400 / max(h, w)
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    gray = cv2.GaussianBlur(gray, (3, 3), 0)
    thresh = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15)
    return gray, thresh


def read_text(img_bytes):
    gray, thresh = preprocess(img_bytes)
    texts = [pytesseract.image_to_string(im, config="--psm 6") for im in (thresh, gray)]
    # keep the reading that finds more keywords; fall back to the longer text
    return max(texts, key=lambda t: (score(t), len(t)))


def score(text):
    t = text.lower()
    return sum(w in t for ws in TRANSIT_WORDS.values() for w in ws) + sum(w in t for w in REFILL_WORDS)


def parse(text):
    t = " ".join(text.lower().split())
    mode, hits = None, []
    refill_hits = [w for w in REFILL_WORDS if w in t]
    go_hits = [w for w in TRANSIT_WORDS["go_train"] if w in t]
    bus_hits = [w for w in TRANSIT_WORDS["bus"] if w in t]
    if re.search(r"\bgo\b", t) and not go_hits and not bus_hits:
        go_hits = ["go"]
    if refill_hits and len(refill_hits) >= len(go_hits) + len(bus_hits):
        mode, hits = "refill", refill_hits
    elif go_hits and not any(w in t for w in BUS_OPERATORS):
        mode, hits = "go_train", go_hits + bus_hits
    elif bus_hits:
        mode, hits = "bus", bus_hits
    d = DATE_RE.search(text)
    day = None
    if d:
        g = d.groups()
        y, m, dd = (g[0], g[1], g[2]) if g[0] else (g[5], g[4], g[3])
        try:
            if 1 <= int(m) <= 12 and 1 <= int(dd) <= 31:
                day = f"{int(y):04d}-{int(m):02d}-{int(dd):02d}"
        except ValueError:
            day = None
    a = AMOUNT_RE.search(text)
    k = KM_RE.search(text)
    return {"mode": mode, "keywords": hits, "date": day,
            "amount": float(a.group(1).replace(",", ".")) if a else None,
            "km": float(k.group(1).replace(",", ".")) if k else None,
            "confidence": "high" if len(hits) >= 2 else ("low" if hits else "none")}


def scan(img_bytes):
    if not ocr_available():
        return {"ok": False, "error": "OCR is not installed (needs opencv-python and Tesseract). Use the manual confirm form."}
    text = read_text(img_bytes)
    out = parse(text)
    out.update({"ok": True, "text": text.strip()[:600]})
    return out
