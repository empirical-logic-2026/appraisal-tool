"""Joiners, invites, passwords, lockout, leavers. Run: python tests/test_accounts.py"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["DATABASE_URL"] = "sqlite:///./test_accounts.db"
os.environ["DATA_DIR"] = "./test_data"

from fastapi.testclient import TestClient  # noqa: E402

import seed  # noqa: E402

seed.seed(quiet=True)
from app.main import app  # noqa: E402

c = TestClient(app)
GOOD = "Wardround2026"


def login(code, pw="demo"):
    return c.post("/api/auth/login", json={"login": code, "password": pw})


def h(code, pw="demo"):
    r = login(code, pw)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def ok(r, code=200):
    assert r.status_code == code, f"{r.status_code}: {r.text}"
    return r.json()


def new_person(hr, **kw):
    opts = ok(c.get("/api/people", headers=hr))["options"]
    lata = next(m for m in opts["managers"] if m["code"] == "E017")
    body = {"code": "E024", "name": "Asha Thomas", "email": "asha.thomas@sunrise.demo", "designation": "Staff Nurse",
            "department_code": "NUR", "level_code": "L1", "manager_id": lata["id"], "entity": opts["entities"][0], "ctc": 4.2}
    body.update(kw)
    return c.post("/api/people", headers=hr, json=body)


def test_joiner_invite_and_password():
    chro = h("E002")
    assert c.get("/api/people", headers=h("E010")).status_code == 403
    out = ok(new_person(chro))
    link = out["link"]["path"].split("/activate/")[1]
    assert out["link"]["purpose"] == "invite" and out["person"]["status"] == "Invited" and out["person"]["ctc"] == 4.2

    r = login("E024", "anything")
    assert r.status_code == 403 and "invite link" in r.json()["detail"]          # not activated yet
    info = ok(c.get(f"/api/auth/link/{link}"))
    assert info["name"] == "Asha Thomas" and info["purpose"] == "invite"
    bad = c.post("/api/auth/set-password", json={"token": link, "password": "asha12345"})
    errs = bad.json()["detail"]["errors"]
    assert bad.status_code == 422 and any("10 characters" in e for e in errs) and any("name" in e for e in errs)
    ok(c.post("/api/auth/set-password", json={"token": link, "password": GOOD}))
    assert c.post("/api/auth/set-password", json={"token": link, "password": GOOD + "x"}).status_code == 410  # one-time
    asha = h("E024", GOOD)
    me = ok(c.get("/api/me", headers=asha))
    assert me["manager"]["code"] == "E017" and me["my_status"]["goal"] == "Not started"   # joined the cycle
    subjects = [m["subject"] for m in ok(c.get("/api/inbox", headers=asha))]
    assert "Welcome to Sunrise Hospitals Performance" in subjects and any("Goal setting" in s for s in subjects)
    lata_inbox = [m["subject"] for m in ok(c.get("/api/inbox", headers=h("E017")))]
    assert "Asha Thomas joined your team" in lata_inbox
    dup = new_person(chro, email="other@sunrise.demo")
    assert dup.status_code == 422 and "already belongs" in dup.json()["detail"]["message"]


def test_only_chro_sets_pay():
    hr_exec = h("E021")
    out = ok(new_person(hr_exec, code="E025", email="e025@sunrise.demo", ctc=99))
    assert out["person"]["ctc"] is None                                  # HR exec can't see pay
    rows = ok(c.get("/api/people", headers=h("E002")))["rows"]
    assert next(r for r in rows if r["code"] == "E025")["ctc"] == 0      # and couldn't set it


def test_change_password_ends_other_sessions():
    old = h("E024", GOOD)
    assert c.post("/api/auth/change-password", headers=old, json={"current": "wrong", "new": "Bedside2026x"}).status_code == 422
    out = ok(c.post("/api/auth/change-password", headers=old, json={"current": GOOD, "new": "Bedside2026x"}))
    assert c.get("/api/me", headers=old).status_code == 401                # old session ended
    assert c.get("/api/me", headers={"Authorization": f"Bearer {out['token']}"}).status_code == 200
    h("E024", "Bedside2026x")


def test_forgot_and_lockout():
    a = ok(c.post("/api/auth/forgot", json={"login": "E024"}))["message"]
    b = ok(c.post("/api/auth/forgot", json={"login": "NOBODY"}))["message"]
    assert a == b                                                         # doesn't reveal who exists
    hr_inbox = ok(c.get("/api/inbox", headers=h("E021")))
    assert any("E024" in m["subject"] and "reset" in m["subject"] for m in hr_inbox)

    for _ in range(4):
        assert login("E024", "wrong").status_code == 401
    assert login("E024", "wrong").status_code == 423                      # 5th failure locks
    assert login("E024", "Bedside2026x").status_code == 423               # even the right password, while locked
    chro = h("E002")
    pid = next(r["id"] for r in ok(c.get("/api/people", headers=chro))["rows"] if r["code"] == "E024")
    link = ok(c.post(f"/api/people/{pid}/link", headers=chro))["link"]
    assert link["purpose"] == "reset"
    ok(c.post("/api/auth/set-password", json={"token": link["path"].split("/activate/")[1], "password": "Morningshift7"}))
    h("E024", "Morningshift7")


def test_movers_and_leavers():
    chro = h("E002")
    rows = ok(c.get("/api/people", headers=chro))["rows"]
    pid = {r["code"]: r["id"] for r in rows}
    lata = next(r for r in rows if r["code"] == "E017")
    # Lata can't report to her own report (Asha)
    body = {"code": "E017", "name": lata["name"], "email": lata["email"], "designation": lata["designation"],
            "department_code": "NUR", "level_code": "L4", "manager_id": pid["E024"], "entity": lata["entity"]}
    r = c.put(f"/api/people/{pid['E017']}", headers=chro, json=body)
    assert r.status_code == 422 and "reports to" in r.json()["detail"]["message"]
    # a manager with a team can't be deactivated
    r = c.post(f"/api/people/{pid['E017']}/deactivate", headers=chro)
    assert r.status_code == 409 and "Move them" in r.json()["detail"]
    assert c.post(f"/api/people/{pid['E002']}/deactivate", headers=chro).status_code == 409   # not yourself
    session = h("E024", "Morningshift7")
    ok(c.post(f"/api/people/{pid['E024']}/deactivate", headers=chro))
    assert c.get("/api/me", headers=session).status_code == 401            # ended immediately
    r = login("E024", "Morningshift7")
    assert r.status_code == 403 and "deactivated" in r.json()["detail"]
    assert "E024" not in [u["code"] for g in ok(c.get("/api/auth/demo-users"))["groups"] for u in g["users"]]
    ok(c.post(f"/api/people/{pid['E024']}/reactivate", headers=chro))
    h("E024", "Morningshift7")


def test_production_mode_has_no_passwords():
    from app.db import SessionLocal
    from app.importer import import_workbook
    from app.models import Base
    from app.db import engine
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    s = SessionLocal()
    import_workbook(s, seed.WORKBOOK, org_name="Sunrise", org_code="SUN", email_domain="sunrise.demo", password=None)
    s.commit()
    s.close()
    r = login("E001", "demo")
    assert r.status_code == 403 and "invite" in r.json()["detail"]


if __name__ == "__main__":
    for t in (test_joiner_invite_and_password, test_only_chro_sets_pay, test_change_password_ends_other_sessions,
              test_forgot_and_lockout, test_movers_and_leavers, test_production_mode_has_no_passwords):
        t()
        print("ok ", t.__name__)
    print("ALL OK")
