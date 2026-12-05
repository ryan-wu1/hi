"""Excel export of every log and the factors sheet (openpyxl)."""
import io
from openpyxl import Workbook
from openpyxl.styles import Font
from impact import FACTOR_ROWS, MODES


def build_xlsx(con):
    wb = Workbook()
    ws = wb.active
    ws.title = "Logs"
    ws.append(["id", "day", "user", "zone_id", "mode", "km", "co2e_avoided_kg (estimated)", "car_free", "source"])
    for r in con.execute("SELECT a.*, u.name FROM actions a JOIN users u ON u.id=a.user_id ORDER BY a.day, a.id"):
        ws.append([r["id"], r["day"], r["name"], r["zone_id"], MODES[r["mode"]][0], r["km"], r["co2e_avoided_kg"],
                   "yes" if r["car_free"] else "no", r["source"]])
    fs = wb.create_sheet("Factors")
    cols = ["key", "value", "unit", "label", "source", "url"]
    fs.append(cols)
    for r in FACTOR_ROWS:
        fs.append([float(r[c]) if c == "value" else r[c] for c in cols])
    for sh in (ws, fs):
        for c in sh[1]:
            c.font = Font(bold=True)
        for col in sh.columns:
            sh.column_dimensions[col[0].column_letter].width = min(60, max(10, max(len(str(c.value or "")) for c in col) + 2))
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf
