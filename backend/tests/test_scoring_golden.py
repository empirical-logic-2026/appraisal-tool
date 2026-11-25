"""Golden test: the app's scoring engine must reproduce the client's Excel model exactly.

Imports Sunrise_PMS_Model.xlsx, recomputes every employee in Python, and compares against
the values Excel itself calculated (cached in the workbook's Employee_Scorecard sheet).
Run: python tests/test_scoring_golden.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["DATABASE_URL"] = "sqlite:///./test_golden.db"

import openpyxl  # noqa: E402

import seed  # noqa: E402
from app.db import SessionLocal  # noqa: E402
from app.models import GridBox, Organization, Sheet  # noqa: E402
from app.scoring import answers_for, final_score, potential_rating, rating_for, talent  # noqa: E402


def excel_expected():
    wb = openpyxl.load_workbook(seed.WORKBOOK, data_only=True)
    ws = wb["Employee_Scorecard"]
    head = [c.value for c in ws[4]]
    col = {h: i for i, h in enumerate(head)}
    out = {}
    for r in ws.iter_rows(min_row=5, values_only=True):
        if not r[0] or not str(r[0]).startswith("E"):  # skip the totals row
            continue
        out[r[0]] = {
            "h1": r[col["H1 score"]], "fy": r[col["FY score"]], "perf": r[col["Performance rating"]],
            "pot_h1": r[col["H1 potential"]], "pot": r[col["Annual potential"]], "box": r[col["Grid box"]],
            "inc": r[col["Increment %"]], "inc_amt": r[col["Increment (₹ L)"]], "bonus": r[col["Bonus (₹ L)"]],
        }
    return out


def test_matches_excel():
    seed.seed(quiet=True)
    db = SessionLocal()
    org = db.query(Organization).one()
    grid = {(b.perf, b.pot): b for b in db.query(GridBox).filter_by(org_id=org.id)}
    expected = excel_expected()
    mismatches = []
    checked = 0
    for sh in db.query(Sheet).all():
        code = sh.employee.code
        if code not in expected:
            continue
        e = expected[code]
        t = talent(sh, grid, org.rules)
        got = {
            "h1": final_score(sh, "h1", org.rules), "fy": final_score(sh, "annual", org.rules),
            "perf": rating_for(final_score(sh, "annual", org.rules), org.rules),
            "pot_h1": potential_rating(answers_for(sh, "h1"), "mgr"), "pot": t["pot"], "box": t.get("box"),
            "inc": t.get("increment_pct"), "inc_amt": t.get("increment_amt"), "bonus": t.get("bonus"),
        }
        for k, v in e.items():
            g = got[k]
            same = abs((g or 0) - (v or 0)) < 1e-6 if isinstance(v, (int, float)) else g == v
            if not same:
                mismatches.append(f"{code} {k}: excel={v} app={g}")
        checked += 1
    db.close()
    assert checked == len(expected), f"checked {checked} of {len(expected)}"
    assert not mismatches, "\n".join(mismatches)
    print(f"All {checked} employees match the Excel model on 9 measures each.")


if __name__ == "__main__":
    test_matches_excel()
