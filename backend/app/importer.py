"""Load an organisation from the client's Excel model (same layout as Sunrise_PMS_Model.xlsx).

Reads only input cells (never formula results), so the app recomputes every score itself.
Workflow history and inbox messages are synthesised from the status columns so the demo
looks like a cycle in progress.
"""
from datetime import date, datetime, timedelta

import openpyxl
from sqlalchemy.orm import Session

from .auth import NO_PASSWORD, hash_password
from .models import (
    AopKpi, Cycle, Department, Entity, Evidence, Goal, GridBox, History, Kra, Level, Message, Organization,
    PotentialAnswer, Question, Sheet, St, User,
)
from .scoring import DEFAULT_RULES

PHASE_DATES = {  # opened / submitted / decided, as in the client's wireframe sample
    "goal": ("2025-04-05", "2025-04-18", "2025-04-24"),
    "h1": ("2025-10-03", "2025-10-10", "2025-10-17"),
    "annual": ("2026-04-04", "2026-04-12", "2026-04-20"),
}
PHASE_NAME = {"goal": "Goal setting", "h1": "Half-year review", "annual": "Annual review"}

# Discussions recorded in the client's sample (wireframe seed)
SAMPLE_DISCUSSIONS = {
    ("E013", "annual"): ("2026-04-19", "Billing accuracy actual looks lower than the MIS report. Let's reconcile before you resubmit."),
}
SAMPLE_GOAL_ROUNDTRIP = {"E007": ("2025-04-20", "Raise the tie-ups target to 22 to match the Pune plan.", "2025-04-21", "Target revised to 22.")}


def _rows(ws, first=5):
    for r in ws.iter_rows(min_row=first, values_only=True):
        if r and r[0] not in (None, ""):
            yield r


def _d(s: str) -> datetime:
    return datetime.fromisoformat(s).replace(hour=10)


def _first(name: str) -> str:
    return name.replace("Dr. ", "").split(" ")[0]


def phase_open_mail(phase: str, emp: User, mgr_name: str, opened: date) -> tuple[str, str]:
    due = opened + timedelta(days=14)
    f = _first(emp.name)
    if phase == "goal":
        return ("Goal setting for FY 2025-26 is open",
                f"Dear {f},\n\nGoal setting for FY 2025-26 is now open.\n\n"
                "1. Open My goals.\n2. Create up to 6 goals. Each goal can have up to 2 KRAs, and each KRA is measured "
                "by exactly one KPI from the Annual Operating Plan (AOP).\n3. Give every goal a weight. Weights must add up "
                f"to exactly 100%.\n4. Submit to {mgr_name} for approval by {due:%d %b %Y}.\n\nRegards,\nHR Team")
    if phase == "h1":
        return ("Half-year review is open – actuals as on 30 Sep",
                f"Dear {f},\n\nThe half-year review is now open.\n\n1. Enter your KPI actuals as on 30 Sep (cumulative KPIs "
                "such as revenue: Apr–Sep total; as-on-date KPIs such as net debt: the 30 Sep figure).\n2. Pick 5 of the 10 "
                "potential questions, answer each with an example and testimonial, attach evidence, rate yourself 1–5 and "
                f"set weights totalling 100%.\n3. Submit to {mgr_name} by {due:%d %b %Y}.\n\nRegards,\nHR Team")
    return ("Annual review is open – actuals as on 31 Mar",
            f"Dear {f},\n\nThe annual review is now open.\n\n1. Enter full-year KPI actuals as on 31 Mar. Your half-year "
            "values stay locked for reference.\n2. Complete the potential questionnaire for the year (5 questions, evidence, "
            f"self-rating, weights).\n3. Submit to {mgr_name} by {due:%d %b %Y}.\n\nRegards,\nHR Team")


def import_workbook(db: Session, path: str, org_name: str, org_code: str, email_domain: str,
                    password: str | None = "demo") -> Organization:
    wb = openpyxl.load_workbook(path, data_only=False)
    # demo mode: one shared demo password; production: nobody can sign in until HR sends an invite
    pw = hash_password(password) if password else NO_PASSWORD

    # rules -----------------------------------------------------------------
    rules = dict(DEFAULT_RULES)
    rr = wb["Rating_Rules"]
    rules["cap"] = float(rr["B4"].value)
    rules["bonus_min"] = float(rr["B5"].value)
    rules["bands"] = [[float(r[0]), str(r[2]), int(r[3])] for r in rr.iter_rows(min_row=9, max_row=13, values_only=True)]
    org = Organization(name=org_name, code=org_code, rules=rules)
    db.add(org)
    db.flush()

    # levels ----------------------------------------------------------------
    levels = {}
    for code, name, rank, bonus, *_ in _rows(wb["Level_Master"]):
        lv = Level(org_id=org.id, code=code, name=name, rank=int(rank), target_bonus=float(bonus))
        db.add(lv)
        levels[name] = lv

    # employees -------------------------------------------------------------
    em_rows = list(_rows(wb["Employee_Master"]))
    depts, entities, users = {}, {}, {}
    board = User(org_id=org.id, code="BOARD", kind="BOARD", name="Board of Directors",
                 email=f"board@{email_domain}", password_hash=pw, designation="Approves the CEO")
    db.add(board)
    for eid, name, gender, doj, level, _lc, desig, dept, dcode, mgr, _mn, entity, ctc in em_rows:
        if dcode not in depts:
            depts[dcode] = Department(org_id=org.id, code=dcode, name=dept)
            db.add(depts[dcode])
        if entity not in entities:
            entities[entity] = Entity(org_id=org.id, name=entity)
            db.add(entities[entity])
        users[eid] = User(org_id=org.id, code=eid, name=name, gender=gender or "",
                          joined_on=doj.date() if isinstance(doj, datetime) else doj,
                          email=f"{eid.lower()}@{email_domain}", password_hash=pw, designation=desig,
                          level=levels[level], department=depts[dcode], entity=entities[entity],
                          ctc=float(ctc), is_hr=(dcode == "HRM"))
        db.add(users[eid])
    db.flush()
    for row in em_rows:
        eid, mgr = row[0], row[9]
        users[eid].manager_id = board.id if mgr == "BOARD" else users[mgr].id
    # CEO (reports to the Board) and the head of HR who reports to the CEO see talent & rewards
    ceo = next(u for code, u in users.items() if next(r for r in em_rows if r[0] == code)[9] == "BOARD")
    ceo.can_view_talent = True
    for u in users.values():
        if u.is_hr and u.manager_id == ceo.id:
            u.can_view_talent = True

    # cycle, AOP, questions, grid ------------------------------------------
    phases = {p: {"on": True, "date": d[0], "due": str(date.fromisoformat(d[0]) + timedelta(days=14))}
              for p, d in PHASE_DATES.items()}
    cycle = Cycle(org_id=org.id, name="FY 2025-26", phases=phases)
    db.add(cycle)
    db.flush()

    kpis = {}
    for code, name, unit, pillar, mtype, better, h1t, fyt, owner, *_ in _rows(wb["AOP_KPI_Library"]):
        kpis[code] = AopKpi(org_id=org.id, cycle_id=cycle.id, code=code, name=name, unit=unit, pillar=pillar,
                            metric_type=mtype, direction=better, h1_target=float(h1t), fy_target=float(fyt),
                            owner_id=users[owner].id if owner in users else None)
        db.add(kpis[code])

    questions = {}
    for num, text in _rows(wb["Question_Bank"]):
        questions[int(num)] = Question(org_id=org.id, number=int(num), text=text)
        db.add(questions[int(num)])

    for r in wb["Grid_Matrix"].iter_rows(min_row=5, max_row=29, max_col=5, values_only=True):
        _key, perf, pot, name, inc = r
        db.add(GridBox(org_id=org.id, perf=int(perf), pot=int(pot), name=name, increment=float(inc)))
    db.flush()

    # sheets & statuses -----------------------------------------------------
    # Employee_Scorecard column A is a formula pointing at Employee_Master, so rows line up by position
    status_by_emp = {}
    sc = wb["Employee_Scorecard"]
    for i, row in enumerate(em_rows):
        r = 5 + i
        status_by_emp[row[0]] = (sc[f"G{r}"].value, sc[f"H{r}"].value, sc[f"I{r}"].value)

    sheets = {}
    for eid, u in users.items():
        g, h, a = status_by_emp.get(eid, (St.NOT_STARTED,) * 3)
        sheets[eid] = Sheet(org_id=org.id, cycle_id=cycle.id, employee=u, goal_status=g or St.NOT_STARTED,
                            h1_status=h or St.NOT_STARTED, annual_status=a or St.NOT_STARTED)
        db.add(sheets[eid])
    db.flush()

    # goals & KRAs (one Excel row per KRA) ----------------------------------
    goal_objs = {}
    for r in _rows(wb["Goal_Sheet"]):
        eid, gnum, gtitle, gweight, knum, ktext, share, kcode = r[0], r[3], r[4], r[5], r[6], r[7], r[8], r[9]
        h1t, h1a, fyt, fya = r[16], r[17], r[20], r[21]
        key = (eid, int(gnum))
        if key not in goal_objs:
            goal_objs[key] = Goal(order=int(gnum), title=gtitle, weight=round(float(gweight) * 100, 4))
            sheets[eid].goals.append(goal_objs[key])
        goal_objs[key].kras.append(Kra(order=int(knum), text=ktext, share=round(float(share) * 100, 4),
                                       kpi=kpis[kcode], h1_target=h1t, fy_target=fyt, h1_actual=h1a, fy_actual=fya))

    # potential -------------------------------------------------------------
    for r in _rows(wb["Potential"]):
        eid, _n, cyc, slot, qnum, _q, answer, files, self_r, mgr_r, weight, *_ = r
        pa = PotentialAnswer(phase="h1" if str(cyc).upper() == "H1" else "annual", slot=int(slot),
                             question=questions[int(qnum)], answer=answer or "", self_rating=self_r,
                             mgr_rating=mgr_r, weight=round(float(weight) * 100, 4))
        for f in [x.strip() for x in str(files or "").split(",") if x.strip()]:
            pa.evidence.append(Evidence(filename=f))
        sheets[eid].potential.append(pa)
    db.flush()

    # synthesised history & inbox -------------------------------------------
    for eid, sh in sheets.items():
        u = users[eid]
        approver = u.manager
        for phase in ("goal", "h1", "annual"):
            opened, submitted, decided = PHASE_DATES[phase]
            db.add(Message(org_id=org.id, to_id=u.id, sender="HR Team", read=phase != "annual",
                           subject=(m := phase_open_mail(phase, u, approver.name, date.fromisoformat(opened)))[0],
                           body=m[1], link="/goals" if phase == "goal" else f"/review/{phase}", created_at=_d(opened)))
            st = sh.status(phase)
            if st in (St.NOT_STARTED, St.DRAFT):
                continue
            if phase == "goal" and eid in SAMPLE_GOAL_ROUNDTRIP:
                d1, c1, d2, c2 = SAMPLE_GOAL_ROUNDTRIP[eid]
                db.add(History(org_id=org.id, sheet_id=sh.id, phase=phase, actor_id=u.id, action="Submitted", created_at=_d(submitted)))
                db.add(History(org_id=org.id, sheet_id=sh.id, phase=phase, actor_id=approver.id, action="Discussion requested", comment=c1, created_at=_d(d1)))
                db.add(History(org_id=org.id, sheet_id=sh.id, phase=phase, actor_id=u.id, action="Submitted", comment=c2, created_at=_d(d2)))
            else:
                db.add(History(org_id=org.id, sheet_id=sh.id, phase=phase, actor_id=u.id, action="Submitted", created_at=_d(submitted)))
            if st == St.APPROVED:
                db.add(History(org_id=org.id, sheet_id=sh.id, phase=phase, actor_id=approver.id, action="Approved",
                               comment="Goals aligned to AOP." if phase == "goal" else "", created_at=_d(decided)))
                if phase == "annual":
                    db.add(Message(org_id=org.id, to_id=u.id, sender="Workflow", subject="Your annual review was approved",
                                   body=f"{approver.name} approved your annual review.", link="/review/annual",
                                   read=True, created_at=_d(decided)))
            elif st == St.PENDING:
                db.add(Message(org_id=org.id, to_id=approver.id, sender="Workflow",
                               subject=f"{u.name} submitted the {PHASE_NAME[phase].lower()}",
                               body=f"{u.name} has submitted KPI actuals and the potential questionnaire. "
                                    "Open My team to approve or request a discussion.",
                               link=f"/team/{u.id}/{phase}", created_at=_d(submitted)))
            elif st == St.DISCUSSION:
                d, c = SAMPLE_DISCUSSIONS.get((eid, phase), (decided, "Let's discuss before you resubmit."))
                db.add(History(org_id=org.id, sheet_id=sh.id, phase=phase, actor_id=approver.id,
                               action="Discussion requested", comment=c, created_at=_d(d)))
                db.add(Message(org_id=org.id, to_id=u.id, sender="Workflow",
                               subject=f"{approver.name} requested a discussion on your {PHASE_NAME[phase].lower()}",
                               body=f"Comment: {c}\n\nUpdate your entries and resubmit.", link=f"/review/{phase}",
                               created_at=_d(d)))
    db.flush()
    return org
