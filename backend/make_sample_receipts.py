"""Make 5 printable SAMPLE receipts for testing the webcam scan.

Writes PNGs and one PDF (print it, hold each to the webcam) to sample_receipts/.
These are fictional test receipts with made-up merchants, not real documents.
Run: python backend/make_sample_receipts.py
"""
import os
from datetime import date
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "sample_receipts")
D = date.today().isoformat()

RECEIPTS = [
    ("1_bus_presto.png", ["SAMPLE RECEIPT - TEST ONLY", "Oakville Transit", "PRESTO card fare", f"Date: {D}", "Route 14 Lakeshore West", "Trip: 6 km", "Fare paid: $3.20", "Transfer valid 2 hours"]),
    ("2_go_train.png", ["SAMPLE RECEIPT - TEST ONLY", "GO Transit", "Oakville GO to Union Station", f"Date: {D}", "Distance: 34 km", "PRESTO fare: $7.05", "Thank you for riding"]),
    ("3_refill_shop.png", ["SAMPLE RECEIPT - TEST ONLY", "Green Jar Refill Co. (fictional)", "Zero waste refill station", f"Date: {D}", "Bulk dish soap refill 1 L", "Bring your own container", "Total: $6.40"]),
    ("4_bus_pass.png", ["SAMPLE PASS - TEST ONLY", "OAKVILLE TRANSIT", "Student monthly pass", "PRESTO", f"Valid: {D}", "Route 5 Dundas", "Trip: 4 km"]),
    ("5_bulk_store.png", ["SAMPLE RECEIPT - TEST ONLY", "Bulk Barn style store (fictional)", "REFILL - reusable bottle", f"Date: {D}", "Water refill", "Total: $0.00"]),
]


def font(size):
    for p in ["/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", "/Library/Fonts/Courier New Bold.ttf", "C:/Windows/Fonts/courbd.ttf"]:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default(size)


def main():
    os.makedirs(OUT, exist_ok=True)
    pages = []
    for name, lines in RECEIPTS:
        img = Image.new("RGB", (900, 120 + 70 * len(lines)), "white")
        d = ImageDraw.Draw(img)
        d.rectangle([10, 10, img.width - 10, img.height - 10], outline="black", width=3)
        for i, line in enumerate(lines):
            d.text((50, 50 + 70 * i), line, fill="black", font=font(44 if i == 1 else 36))
        img.save(os.path.join(OUT, name))
        pages.append(img)
    pages[0].save(os.path.join(OUT, "sample_receipts.pdf"), save_all=True, append_images=pages[1:])
    print("wrote", len(pages), "receipts to", OUT)


if __name__ == "__main__":
    main()
