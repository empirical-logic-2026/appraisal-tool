"""End-to-end API workflow on a blank cycle, plus permission checks.
Run: python tests/test_api_workflow.py
"""
import io
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["DATABASE_URL"] = "sqlite:///./test_api.db"
os.environ["DATA_DIR"] = "./test_data"

import openpyxl  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import seed  # noqa: E402

seed.seed(quiet=True)
from app.main import app  # noqa: E402

c = TestClient(app)


def login(code):
    r = c.post("/api/auth/login", json={"login": code, "password": "demo"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


def ok(r, code=200):
    assert r.status_code == code, f"{r.status_code}: {r.text}"
    return r.json()


def test_full_cycle():
    hr, _ = login("E002")
    ok(c.post("/api/hr/reset", headers=hr, json={"mode": "blank"}))
    r = c.post("/api/hr/phases/h1/open", headers=hr)
    assert r.status_code == 409  # goal setting must open first
    ok(c.post("/api/hr/phases/goal/open", headers=hr))

    emp, emp_user = login("E010")       # Rohan Gupta, reports to Neha Joshi (E007)
    mgr, mgr_user = login("E007")
    eid = emp_user["id"]
    meta = ok(c.get("/api/meta", headers=emp))
    kpi = {k["code"]: k for k in meta["kpis"]}

    goals = {"goals": [
        {"title": "Drive business growth", "weight": 60, "kras": [
            {"text": "Achieve the individual sales target", "share": 100, "kpi_id": kpi["K01"]["id"], "h1_target": 6, "fy_target": 13}]},
        {"title": "Grow patient volumes", "weight": 30, "kras": [
            {"text": "Convert inpatient admissions", "share": 100, "kpi_id": kpi["K06"]["id"], "h1_target": 900, "fy_target": 1900}]},
    ]}
    d = ok(c.put(f"/api/sheets/{eid}/goals", headers=emp, json=goals))
    assert d["status"]["goal"] == "Draft" and d["total_weight"] == 90
    r = c.post(f"/api/sheets/{eid}/goals/submit", headers=emp)
    assert r.status_code == 422 and "90%" in r.json()["detail"]["message"]
    goals["goals"][1]["weight"] = 40
    ok(c.put(f"/api/sheets/{eid}/goals", headers=emp, json=goals))
    d = ok(c.post(f"/api/sheets/{eid}/goals/submit", headers=emp))
    assert d["status"]["goal"] == "Pending approval"
    assert ok(c.get("/api/notifications", headers=mgr))["approvals"] == 1

    # someone other than the approver cannot decide
    other, _ = login("E006")
    assert c.post(f"/api/sheets/{eid}/decide/goal", headers=other, json={"action": "approve"}).status_code == 403
    assert c.post(f"/api/sheets/{eid}/decide/goal", headers=mgr, json={"action": "discuss"}).status_code == 422
    d = ok(c.post(f"/api/sheets/{eid}/decide/goal", headers=mgr, json={"action": "discuss", "comment": "Raise sales target to 7"}))
    assert d["status"]["goal"] == "Discussion requested"
    goals["goals"][0]["kras"][0]["h1_target"] = 7
    ok(c.put(f"/api/sheets/{eid}/goals", headers=emp, json=goals))
    ok(c.post(f"/api/sheets/{eid}/goals/submit", headers=emp))
    d = ok(c.post(f"/api/sheets/{eid}/decide/goal", headers=mgr, json={"action": "approve", "comment": "Good"}))
    assert d["status"]["goal"] == "Approved"
    assert [h["action"] for h in d["history"]] == ["Submitted", "Discussion requested", "Submitted", "Approved"]

    # half-year review
    r = c.put(f"/api/sheets/{eid}/review/h1", headers=emp, json={})
    assert r.status_code == 409  # not open yet
    ok(c.post("/api/hr/phases/h1/open", headers=hr))
    d = ok(c.get(f"/api/sheets/{eid}", headers=emp))
    kras = [k for g in d["goals"] for k in g["kras"]]
    qs = meta["questions"]
    body = {
        "actuals": [{"kra_id": kras[0]["id"], "value": 8.4}, {"kra_id": kras[1]["id"], "value": 450}],
        "potential": [{"slot": i + 1, "question_id": qs[i]["id"], "answer": "A concrete example with a testimonial from my manager.",
                       "self_rating": 4, "weight": 20} for i in range(5)],
    }
    d = ok(c.put(f"/api/sheets/{eid}/review/h1", headers=emp, json=body))
    # 60 × min(8.4/7, 1.5) + 40 × 450/900 = 60 × 1.2 + 20 = 92
    assert d["scores"]["h1"]["value"] == 92 and d["scores"]["h1"]["rating"] == 3, d["scores"]
    assert d["potential"]["h1"]["self_rating"] == 4

    files = {"file": ("appreciation.pdf", io.BytesIO(b"%PDF-1.4 test"), "application/pdf")}
    d = ok(c.post(f"/api/sheets/{eid}/review/h1/evidence?slot=1", headers=emp, files=files))
    ev = d["potential"]["h1"]["answers"][0]["evidence"][0]
    assert ev["filename"] == "appreciation.pdf" and ev["downloadable"]
    bad = {"file": ("run.exe", io.BytesIO(b"MZ"), "application/octet-stream")}
    assert c.post(f"/api/sheets/{eid}/review/h1/evidence?slot=1", headers=emp, files=bad).status_code == 422
    assert c.get(f"/api/evidence/{ev['id']}", headers=mgr).content == b"%PDF-1.4 test"

    ok(c.post(f"/api/sheets/{eid}/review/h1/submit", headers=emp))
    d = ok(c.post(f"/api/sheets/{eid}/decide/h1", headers=mgr, json={
        "action": "approve", "mgr_ratings": [{"slot": 1, "rating": 3}, {"slot": 2, "rating": 3}, {"slot": 3, "rating": 3}]}))
    assert d["status"]["h1"] == "Approved"
    assert d["potential"]["h1"]["mgr_rating"] == 3  # 3,3,3,4,4 × 20% = 3.4 → 3

    # employee sees manager rating only after approval
    d = ok(c.get(f"/api/sheets/{eid}", headers=emp))
    assert d["potential"]["h1"]["mgr_rating"] == 3

    # permissions
    assert c.get(f"/api/sheets/{mgr_user['id']}", headers=emp).status_code == 403   # can't see your manager
    ok(c.get(f"/api/sheets/{eid}", headers=other))                                  # skip-level manager can
    assert c.get("/api/talent", headers=mgr).status_code == 403
    assert c.get("/api/org", headers=mgr).status_code == 403
    assert c.get("/api/hr/overview", headers=mgr).status_code == 403
    inbox = ok(c.get("/api/inbox", headers=emp))
    assert any("approved" in m["subject"] for m in inbox)


def test_sample_views():
    hr, _ = login("E002")
    ok(c.post("/api/hr/reset", headers=hr, json={"mode": "sample"}))
    ceo, _ = login("E001")
    o = ok(c.get("/api/org?phase=annual", headers=ceo))
    assert o["ceo_score"] == 103 and o["employees"] == 23
    t = ok(c.get("/api/talent", headers=ceo))
    assert t["totals"]["placed"] == 23
    board, _ = login("BOARD")
    tm = ok(c.get("/api/team", headers=board))
    assert tm["total"] == 23 and tm["direct_count"] == 1

    # Export: money columns only for CEO/CHRO
    hr_exec, _ = login("E021")
    wb = openpyxl.load_workbook(io.BytesIO(c.get("/api/export/scorecard", headers=hr_exec).content))
    assert "Bonus (₹ L)" not in [x.value for x in wb.active[1]]
    wb = openpyxl.load_workbook(io.BytesIO(c.get("/api/export/scorecard", headers=ceo).content))
    assert "Bonus (₹ L)" in [x.value for x in wb.active[1]]
    assert c.get("/api/export/scorecard", headers=login("E010")[0]).status_code == 403


def test_settings():
    hr, _ = login("E002")
    ok(c.post("/api/hr/reset", headers=hr, json={"mode": "sample"}))
    chro, _ = login("E002")
    hr_exec, _ = login("E021")
    s = ok(c.get("/api/settings", headers=hr_exec))
    assert s["can_edit"] is False
    assert c.get("/api/settings", headers=login("E007")[0]).status_code == 403

    body = {"cap": s["rules"]["cap"], "bonus_min": s["rules"]["bonus_min"],
            "levels": [{"code": l["code"], "target_bonus": l["target_bonus"]} for l in s["levels"]],
            "grid": [dict(g) for g in s["grid"]], "questions": [{"id": q["id"], "text": q["text"]} for q in s["questions"]]}
    assert c.put("/api/settings", headers=hr_exec, json=body).status_code == 403
    for g in body["grid"]:
        if (g["perf"], g["pot"]) == (5, 5):
            g["increment"] = 0.20
    out = ok(c.put("/api/settings", headers=chro, json=body))
    assert out["message"] == "Saved 1 change."
    divya = next(r for r in ok(c.get("/api/talent", headers=chro))["rows"] if r["code"] == "E018")  # Thought Leader, CTC 12
    assert divya["box"] == "Thought Leader" and abs(divya["increment_amt"] - 2.4) < 1e-9
    hist = ok(c.get("/api/settings/history", headers=chro))
    assert hist[0]["action"] == "RULES_CHANGED" and "5-5" in hist[0]["detail"]
    body["cap"] = 3
    assert c.put("/api/settings", headers=chro, json=body).status_code == 422  # cap out of range

    bad = {"file": ("model.xlsx", io.BytesIO(b"not a workbook"), "application/octet-stream")}
    assert c.post("/api/settings/import", headers=chro, files=bad).status_code == 422
    assert ok(c.get("/api/talent", headers=chro))["totals"]["placed"] == 23  # live data untouched
    with open(seed.WORKBOOK, "rb") as f:
        good = {"file": ("Sunrise_PMS_Model.xlsx", f.read(), "application/octet-stream")}
    assert "Loaded 23 employees" in ok(c.post("/api/settings/import", headers=chro, files=good))["message"]


def test_reload_is_atomic():
    """Requests made while sample data is reloading must never see missing tables (was a 500)."""
    import threading
    hr, _ = login("E002")
    emp, _ = login("E010")
    statuses, stop = [], threading.Event()

    def hammer():
        client = TestClient(app)
        while not stop.is_set():
            for path in ("/api/meta", "/api/inbox", "/api/notifications"):
                statuses.append(client.get(path, headers=emp).status_code)

    t = threading.Thread(target=hammer)
    t.start()
    for _ in range(3):
        ok(c.post("/api/hr/reset", headers=hr, json={"mode": "sample"}))
    stop.set()
    t.join()
    bad = [s for s in statuses if s != 200]
    assert statuses and not bad, f"{len(bad)} failed of {len(statuses)}: {sorted(set(bad))}"
    print(f"Reload under load: {len(statuses)} concurrent requests, all 200.")


if __name__ == "__main__":
    test_full_cycle()
    test_sample_views()
    test_settings()
    test_reload_is_atomic()
    print("ALL OK")
