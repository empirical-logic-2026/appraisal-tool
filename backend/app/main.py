import io
import os
import re
import uuid
from datetime import date, timedelta
from pathlib import Path

from fastapi import Depends, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from .auth import check_login, create_token, current_user, require_hr, require_talent
from .db import Base, SessionLocal, engine, get_db
from .importer import import_workbook, phase_open_mail
from .models import (
    AopKpi, AuditLog, Cycle, Department, Evidence, Goal, GridBox, History, Kra, Level, Message, Organization, PotentialAnswer,
    Question, Sheet, St, User,
)
from .scoring import answers_for, final_score, kra_achievement, potential_rating, rating_for, round_half_up, talent
from .accounts import router as accounts_router
from .services import (
    PHASE_NAME, PILLARS, active_cycle, all_sheets, audit, avg, distribution, employees, get_sheet, kpi_dict,
    notify, reports_map, require_view, scores_by_employee, sheet_detail, subtree, touch, user_brief, validate_goals,
    validate_review,
)

Base.metadata.create_all(engine)

DEMO_MODE = os.getenv("DEMO_MODE", "1") == "1"
DATA_DIR = Path(os.getenv("DATA_DIR", Path(__file__).resolve().parents[1] / "data"))
UPLOAD_DIR = DATA_DIR / "uploads"
WORKBOOK = os.getenv("PMS_WORKBOOK", str(Path(__file__).resolve().parents[2] / "Sunrise_PMS_Model.xlsx"))
ALLOWED_EXT = {".pdf", ".png", ".jpg", ".jpeg", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt"}
MAX_UPLOAD = 10 * 1024 * 1024
PHASE_ORDER = ["goal", "h1", "annual"]

app = FastAPI(title="Hospital Performance Management API", version="0.3.0")
app.include_router(accounts_router)


def org_of(db: Session, user: User) -> Organization:
    return db.get(Organization, user.org_id)


def check_phase(phase: str, allowed=("goal", "h1", "annual")) -> str:
    if phase not in allowed:
        raise HTTPException(404, "Unknown phase")
    return phase


def load_employee(db: Session, viewer: User, employee_id: int) -> User:
    emp = db.get(User, employee_id)
    if emp is None or emp.org_id != viewer.org_id or emp.kind != "EMPLOYEE":
        raise HTTPException(404, "Employee not found")
    require_view(db, viewer, emp)
    return emp


def detail(db: Session, viewer: User, emp: User) -> dict:
    org = org_of(db, viewer)
    cycle = active_cycle(db, viewer.org_id)
    sheets = all_sheets(db, viewer.org_id, cycle.id)
    scores = scores_by_employee(sheets, org.rules)
    by_id = {s.employee_id: s for s in sheets}
    sheet = by_id.get(emp.id) or get_sheet(db, cycle, emp.id)
    same_dept = [s.employee_id for s in sheets if s.employee.department_id == emp.department_id]
    dept_avg = {p: avg(scores[i][p] for i in same_dept) for p in ("h1", "annual")}
    org_avg = {p: avg(v[p] for v in scores.values()) for p in ("h1", "annual")}
    # what each KPI's owner reported, so approvers can sanity-check self-entered actuals
    owner_refs = {}
    for s in sheets:
        for g in s.goals:
            for k in g.kras:
                if k.kpi and k.kpi.owner_id == s.employee_id:
                    owner_refs[k.kpi_id] = {"owner": s.employee.name, "h1_target": k.h1_target, "fy_target": k.fy_target,
                                            "h1_actual": k.h1_actual, "fy_actual": k.fy_actual}
    return sheet_detail(db, sheet, viewer, cycle, org, dept_avg, org_avg, owner_refs)


# ================================================================== auth & meta
class LoginIn(BaseModel):
    login: str
    password: str


@app.post("/api/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    key = body.login.strip()
    user = db.scalar(select(User).where(or_(func.lower(User.email) == key.lower(), func.upper(User.code) == key.upper())))
    user = check_login(db, user, body.password)
    return {"token": create_token(user), "user": me_payload(db, user)}


def me_payload(db: Session, user: User) -> dict:
    org = org_of(db, user)
    has_team = db.scalar(select(func.count()).select_from(User).where(User.manager_id == user.id)) > 0
    cycle = db.scalar(select(Cycle).where(Cycle.org_id == user.org_id, Cycle.active.is_(True)))
    sheet = db.scalar(select(Sheet).where(Sheet.cycle_id == cycle.id, Sheet.employee_id == user.id)) if cycle else None
    return {
        **user_brief(user), "email": user.email,
        "org": {"name": org.name, "code": org.code},
        "manager": user_brief(user.manager),
        "is_board": user.kind == "BOARD", "is_hr": user.is_hr, "can_view_talent": user.can_view_talent,
        "has_team": has_team,
        # the signed-in person's own status per stage, for nav hints and the "next step" card
        "my_status": {p: sheet.status(p) for p in PHASE_ORDER} if sheet else None,
    }


@app.get("/api/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return me_payload(db, user)


@app.get("/api/auth/demo-users")
def demo_users(db: Session = Depends(get_db)):
    """Login picker for the presentation. Disabled when DEMO_MODE=0."""
    if not DEMO_MODE:
        return {"enabled": False}
    org = db.scalar(select(Organization).order_by(Organization.id))
    if org is None:
        return {"enabled": True, "groups": [], "quick": []}
    people = [u for u in employees(db, org.id) if u.is_active]
    groups = {}
    for u in people:
        groups.setdefault(u.department.name, []).append({"code": u.code, "name": u.name, "designation": u.designation})
    by_code = {u.code: u for u in people}
    quick = [("E001", "CEO"), ("E002", "CHRO + HR"), ("E005", "CBO (manager)"), ("E007", "Manager"),
             ("E010", "Executive"), ("BOARD", "Board")]
    return {
        "enabled": True, "org": org.name, "password": "demo",
        "groups": [{"department": d, "users": us} for d, us in groups.items()],
        "quick": [{"code": c, "label": l, "name": by_code[c].name if c in by_code else "Board of Directors"}
                  for c, l in quick if c in by_code or c == "BOARD"],
    }


@app.get("/api/meta")
def meta(user: User = Depends(current_user), db: Session = Depends(get_db)):
    org = org_of(db, user)
    cycle = active_cycle(db, user.org_id)
    kpis = db.scalars(select(AopKpi).where(AopKpi.cycle_id == cycle.id).order_by(AopKpi.code)).all()
    qs = db.scalars(select(Question).where(Question.org_id == org.id).order_by(Question.number)).all()
    depts = db.scalars(select(Department).where(Department.org_id == org.id).order_by(Department.name)).all()
    return {
        "cycle": {"name": cycle.name, "phases": cycle.phases},
        "rules": org.rules,
        "pillars": PILLARS,
        "kpis": [kpi_dict(k) for k in kpis],
        "questions": [{"id": q.id, "number": q.number, "text": q.text} for q in qs],
        "departments": [{"code": d.code, "name": d.name} for d in depts],
    }


@app.get("/api/notifications")
def notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    unread = db.scalar(select(func.count()).select_from(Message).where(Message.to_id == user.id, Message.read.is_(False)))
    cycle = active_cycle(db, user.org_id)
    reports = db.scalars(select(Sheet).join(User, Sheet.employee_id == User.id)
                         .where(Sheet.cycle_id == cycle.id, User.manager_id == user.id)).all()
    pending = sum(1 for s in reports for p in PHASE_ORDER if s.status(p) == St.PENDING)
    return {"unread": unread, "approvals": pending}


# ================================================================== goal sheet
@app.get("/api/sheets/{employee_id}")
def get_sheet_route(employee_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return detail(db, user, load_employee(db, user, employee_id))


class KraIn(BaseModel):
    text: str = ""
    share: float = 100
    kpi_id: int | None = None
    h1_target: float | None = None
    fy_target: float | None = None


class GoalIn(BaseModel):
    title: str = ""
    weight: float = 0
    kras: list[KraIn] = []


class GoalsIn(BaseModel):
    goals: list[GoalIn]


def own_sheet(db: Session, user: User, employee_id: int, phase: str) -> tuple[Sheet, dict]:
    if user.id != employee_id:
        raise HTTPException(403, "You can only edit your own goal sheet")
    cycle = active_cycle(db, user.org_id)
    sheet = get_sheet(db, cycle, employee_id)
    phases = cycle.phases or {}
    if not phases.get(phase, {}).get("on"):
        raise HTTPException(409, f"HR hasn't opened the {PHASE_NAME[phase].lower()} yet")
    if phase != "goal" and sheet.goal_status != St.APPROVED:
        raise HTTPException(409, "Your goals need approval before you can enter actuals")
    if sheet.status(phase) not in St.EDITABLE:
        raise HTTPException(409, f"Your {PHASE_NAME[phase].lower()} is {sheet.status(phase).lower()} and can't be edited")
    return sheet, org_of(db, user).rules


@app.put("/api/sheets/{employee_id}/goals")
def save_goals(employee_id: int, body: GoalsIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    sheet, rules = own_sheet(db, user, employee_id, "goal")
    if len(body.goals) > rules["max_goals"]:
        raise HTTPException(422, {"message": f"You can have at most {rules['max_goals']} goals."})
    kpi_ids = {k.id for k in db.scalars(select(AopKpi).where(AopKpi.cycle_id == sheet.cycle_id)).all()}
    sheet.goals.clear()
    db.flush()
    for gi, g in enumerate(body.goals, 1):
        if len(g.kras) > rules["max_kras"]:
            raise HTTPException(422, {"message": f"Goal {gi}: at most {rules['max_kras']} KRAs."})
        goal = Goal(order=gi, title=g.title.strip(), weight=max(0.0, g.weight))
        for ki, k in enumerate(g.kras, 1):
            if k.kpi_id is not None and k.kpi_id not in kpi_ids:
                raise HTTPException(422, {"message": f"Goal {gi}, KRA {ki}: KPI must come from the AOP list."})
            goal.kras.append(Kra(order=ki, text=k.text.strip(), share=k.share if len(g.kras) > 1 else 100,
                                 kpi_id=k.kpi_id, h1_target=k.h1_target, fy_target=k.fy_target))
        sheet.goals.append(goal)
    touch(sheet, "goal")
    db.commit()
    return detail(db, user, user)


@app.post("/api/sheets/{employee_id}/goals/submit")
def submit_goals(employee_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    sheet, rules = own_sheet(db, user, employee_id, "goal")
    db.refresh(sheet)
    errors = validate_goals(sheet, rules)
    if errors:
        raise HTTPException(422, {"message": errors[0], "errors": errors})
    sheet.goal_status = St.PENDING
    db.add(History(org_id=user.org_id, sheet_id=sheet.id, phase="goal", actor_id=user.id, action="Submitted"))
    notify(db, user.manager, "Workflow", f"{user.name} submitted goals for approval",
           f"{user.name} has submitted {len(sheet.goals)} goals for FY 2025-26. Open My team to approve or request a discussion.",
           f"/team/{user.id}/goal")
    audit(db, user, user.org_id, "sheet", sheet.id, "GOALS_SUBMITTED", f"{len(sheet.goals)} goals")
    db.commit()
    return detail(db, user, user)


class PotentialIn(BaseModel):
    slot: int = Field(ge=1, le=5)
    question_id: int | None = None
    answer: str = ""
    self_rating: int | None = Field(None, ge=1, le=5)
    weight: float = 20


class ActualIn(BaseModel):
    kra_id: int
    value: float | None = None


class ReviewIn(BaseModel):
    actuals: list[ActualIn] = []
    potential: list[PotentialIn] = []


def ensure_slots(sheet: Sheet, phase: str) -> dict[int, PotentialAnswer]:
    have = {x.slot: x for x in answers_for(sheet, phase)}
    for slot in range(1, 6):
        if slot not in have:
            have[slot] = PotentialAnswer(phase=phase, slot=slot, weight=20)
            sheet.potential.append(have[slot])
    return have


@app.put("/api/sheets/{employee_id}/review/{phase}")
def save_review(employee_id: int, phase: str, body: ReviewIn, user: User = Depends(current_user),
                db: Session = Depends(get_db)):
    check_phase(phase, ("h1", "annual"))
    sheet, _ = own_sheet(db, user, employee_id, phase)
    field = "h1_actual" if phase == "h1" else "fy_actual"
    kras = {k.id: k for g in sheet.goals for k in g.kras}
    for a in body.actuals:
        if a.kra_id not in kras:
            raise HTTPException(422, {"message": "Unknown KRA"})
        setattr(kras[a.kra_id], field, a.value)
    qids = {q.id for q in db.scalars(select(Question).where(Question.org_id == user.org_id)).all()}
    slots = ensure_slots(sheet, phase)
    for p in body.potential:
        if p.question_id is not None and p.question_id not in qids:
            raise HTTPException(422, {"message": "Unknown question"})
        x = slots[p.slot]
        x.question_id, x.answer, x.self_rating, x.weight = p.question_id, p.answer, p.self_rating, max(0.0, p.weight)
    touch(sheet, phase)
    db.commit()
    return detail(db, user, user)


@app.post("/api/sheets/{employee_id}/review/{phase}/submit")
def submit_review(employee_id: int, phase: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    check_phase(phase, ("h1", "annual"))
    sheet, rules = own_sheet(db, user, employee_id, phase)
    db.refresh(sheet)
    errors = validate_review(sheet, phase)
    if errors:
        raise HTTPException(422, {"message": errors[0], "errors": errors})
    for x in answers_for(sheet, phase):
        x.mgr_rating = None
    sheet.set_status(phase, St.PENDING)
    db.add(History(org_id=user.org_id, sheet_id=sheet.id, phase=phase, actor_id=user.id, action="Submitted"))
    score = final_score(sheet, phase, rules)
    notify(db, user.manager, "Workflow", f"{user.name} submitted the {PHASE_NAME[phase].lower()}",
           f"{user.name} has submitted KPI actuals ({score}% weighted achievement) and the potential questionnaire. "
           "Open My team to approve or request a discussion.", f"/team/{user.id}/{phase}")
    audit(db, user, user.org_id, "sheet", sheet.id, f"{phase.upper()}_SUBMITTED", f"score {score}%")
    db.commit()
    return detail(db, user, user)


# ------------------------------------------------------------------ evidence
def safe_name(name: str) -> str:
    base = Path(name).name
    return re.sub(r"[^A-Za-z0-9._ -]", "_", base)[:120] or "file"


@app.post("/api/sheets/{employee_id}/review/{phase}/evidence")
async def upload_evidence(employee_id: int, phase: str, slot: int = Query(ge=1, le=5), file: UploadFile = File(...),
                          user: User = Depends(current_user), db: Session = Depends(get_db)):
    check_phase(phase, ("h1", "annual"))
    sheet, _ = own_sheet(db, user, employee_id, phase)
    name = safe_name(file.filename or "file")
    if Path(name).suffix.lower() not in ALLOWED_EXT:
        raise HTTPException(422, {"message": f"File type not allowed. Use: {', '.join(sorted(ALLOWED_EXT))}"})
    data = await file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(422, {"message": "Files must be 10 MB or smaller."})
    folder = UPLOAD_DIR / str(user.org_id) / str(sheet.id)
    folder.mkdir(parents=True, exist_ok=True)
    stored = folder / f"{uuid.uuid4().hex}{Path(name).suffix.lower()}"
    stored.write_bytes(data)
    answer = ensure_slots(sheet, phase)[slot]
    answer.evidence.append(Evidence(filename=name, stored_path=str(stored), size=len(data)))
    touch(sheet, phase)
    audit(db, user, user.org_id, "evidence", None, "UPLOADED", name)
    db.commit()
    return detail(db, user, user)


def load_evidence(db: Session, user: User, evidence_id: int) -> tuple[Evidence, Sheet]:
    ev = db.get(Evidence, evidence_id)
    if ev is None:
        raise HTTPException(404, "File not found")
    ans = db.get(PotentialAnswer, ev.answer_id)
    sheet = db.get(Sheet, ans.sheet_id)
    if sheet.org_id != user.org_id:
        raise HTTPException(404, "File not found")
    require_view(db, user, sheet.employee)
    return ev, sheet


@app.get("/api/evidence/{evidence_id}")
def download_evidence(evidence_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ev, _ = load_evidence(db, user, evidence_id)
    if not ev.stored_path or not Path(ev.stored_path).is_file():
        raise HTTPException(404, "This sample file has no stored copy")
    return FileResponse(ev.stored_path, filename=ev.filename)


@app.delete("/api/evidence/{evidence_id}")
def delete_evidence(evidence_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ev, sheet = load_evidence(db, user, evidence_id)
    phase = db.get(PotentialAnswer, ev.answer_id).phase
    own_sheet(db, user, sheet.employee_id, phase)
    if ev.stored_path:
        Path(ev.stored_path).unlink(missing_ok=True)
    db.delete(ev)
    db.commit()
    return detail(db, user, user)


# ------------------------------------------------------------------ manager decision
class RatingIn(BaseModel):
    slot: int = Field(ge=1, le=5)
    rating: int | None = Field(None, ge=1, le=5)


class DecisionIn(BaseModel):
    action: str = Field(pattern="^(approve|discuss)$")
    comment: str = ""
    mgr_ratings: list[RatingIn] = []


@app.post("/api/sheets/{employee_id}/decide/{phase}")
def decide(employee_id: int, phase: str, body: DecisionIn, user: User = Depends(current_user),
           db: Session = Depends(get_db)):
    check_phase(phase)
    emp = load_employee(db, user, employee_id)
    if emp.manager_id != user.id:
        raise HTTPException(403, "Only the approver can decide")
    cycle = active_cycle(db, user.org_id)
    sheet = get_sheet(db, cycle, emp.id)
    if sheet.status(phase) != St.PENDING:
        raise HTTPException(409, f"This is no longer waiting for your approval (it is now “{sheet.status(phase)}”). "
                                 "It may have been decided in another window. Refresh the page to see the latest status.")
    what = "goals" if phase == "goal" else PHASE_NAME[phase].lower()
    if body.action == "discuss":
        if not body.comment.strip():
            raise HTTPException(422, {"message": "Add a comment so the employee knows what to discuss."})
        sheet.set_status(phase, St.DISCUSSION)
        db.add(History(org_id=user.org_id, sheet_id=sheet.id, phase=phase, actor_id=user.id,
                       action="Discussion requested", comment=body.comment.strip()))
        notify(db, emp, "Workflow", f"{user.name} requested a discussion on your {what}",
               f"Comment: {body.comment.strip()}\n\nYour {what} {'are' if phase == 'goal' else 'is'} open for editing again. "
               "Update and resubmit.", "/goals" if phase == "goal" else f"/review/{phase}")
    else:
        if phase != "goal":
            given = {r.slot: r.rating for r in body.mgr_ratings}
            for x in answers_for(sheet, phase):
                if x.slot in given and given[x.slot] is not None:
                    x.mgr_rating = given[x.slot]
                elif x.mgr_rating is None:
                    x.mgr_rating = x.self_rating
        sheet.set_status(phase, St.APPROVED)
        db.add(History(org_id=user.org_id, sheet_id=sheet.id, phase=phase, actor_id=user.id, action="Approved",
                       comment=body.comment.strip()))
        notify(db, emp, "Workflow", f"Your {what} {'were' if phase == 'goal' else 'was'} approved",
               f"{user.name} approved your {what}." + (f"\n\nComment: {body.comment.strip()}" if body.comment.strip() else ""),
               "/goals" if phase == "goal" else f"/review/{phase}")
    audit(db, user, user.org_id, "sheet", sheet.id, f"{phase.upper()}_{body.action.upper()}", body.comment.strip())
    db.commit()
    return detail(db, user, emp)


# ================================================================== team
@app.get("/api/team")
def team(phase: str = "annual", user: User = Depends(current_user), db: Session = Depends(get_db)):
    check_phase(phase, ("h1", "annual"))
    org = org_of(db, user)
    cycle = active_cycle(db, user.org_id)
    people = employees(db, user.org_id)
    rmap = reports_map(people + ([user] if user.kind == "BOARD" else []))
    direct = rmap.get(user.id, [])
    everyone = subtree(user.id, rmap)
    sheets = {s.employee_id: s for s in all_sheets(db, user.org_id, cycle.id)}
    scores = scores_by_employee(list(sheets.values()), org.rules)
    names = {u.id: u.name for u in people}
    members = []
    for e in everyone:
        sh = sheets.get(e.id)
        s = scores.get(e.id, {})
        members.append({**user_brief(e), "direct": e.manager_id == user.id, "via": names.get(e.manager_id),
                        "status": {p: sh.status(p) for p in PHASE_ORDER} if sh else {},
                        "h1": s.get("h1"), "annual": s.get("annual"), "rating": rating_for(s.get(phase), org.rules)})
    queue = [{"employee": user_brief(e), "phase": p} for e in direct for p in PHASE_ORDER
             if sheets.get(e.id) and sheets[e.id].status(p) == St.PENDING]
    ids = [e.id for e in everyone]
    return {
        "direct_count": len(direct), "total": len(everyone), "members": members, "queue": queue,
        "team_avg": {p: avg(scores.get(i, {}).get(p) for i in ids) for p in ("h1", "annual")},
        "distribution": {p: distribution(ids, scores, p, org.rules) for p in ("h1", "annual")},
    }


# ================================================================== organisation (CEO / CHRO)
@app.get("/api/org")
def org_view(phase: str = "annual", user: User = Depends(require_talent), db: Session = Depends(get_db)):
    check_phase(phase, ("h1", "annual"))
    org = org_of(db, user)
    cycle = active_cycle(db, user.org_id)
    sheets = all_sheets(db, user.org_id, cycle.id)
    scores = scores_by_employee(sheets, org.rules)
    ids = [s.employee_id for s in sheets]
    board = db.scalar(select(User).where(User.org_id == org.id, User.kind == "BOARD"))
    ceo_sheet = next((s for s in sheets if board and s.employee.manager_id == board.id), None)
    depts = db.scalars(select(Department).where(Department.org_id == org.id).order_by(Department.name)).all()
    cap = org.rules["cap"]
    dept_rows, heat = [], []
    for d in depts:
        members = [s for s in sheets if s.employee.department_id == d.id]
        dept_rows.append({"code": d.code, "name": d.name, "headcount": len(members),
                          "h1": avg(scores[s.employee_id]["h1"] for s in members),
                          "annual": avg(scores[s.employee_id]["annual"] for s in members)})
        row = {"code": d.code, "name": d.name, "cells": []}
        for p in PILLARS:
            vals = [kra_achievement(k, phase, cap) for s in members for g in s.goals for k in g.kras
                    if k.kpi and k.kpi.pillar == p]
            v = avg(vals)
            row["cells"].append(None if v is None else round_half_up(v * 100))
        heat.append(row)
    # AOP tracker: each KPI read from its owner's goal sheet
    by_emp = {s.employee_id: s for s in sheets}
    tracker = []
    for k in db.scalars(select(AopKpi).where(AopKpi.cycle_id == cycle.id).order_by(AopKpi.code)).all():
        kra = None
        if k.owner_id in by_emp:
            kra = next((x for g in by_emp[k.owner_id].goals for x in g.kras if x.kpi_id == k.id), None)
        target = (kra.h1_target if phase == "h1" else kra.fy_target) if kra else (k.h1_target if phase == "h1" else k.fy_target)
        actual = (kra.h1_actual if phase == "h1" else kra.fy_actual) if kra else None
        a = kra_achievement(kra, phase, cap) if kra else None
        tracker.append({**kpi_dict(k), "target": target, "actual": actual, "ach": a})
    progress = []
    for p in PHASE_ORDER:
        c = {}
        for s in sheets:
            c[s.status(p)] = c.get(s.status(p), 0) + 1
        progress.append({"phase": p, "name": PHASE_NAME[p], "counts": c})
    ceo_score = final_score(ceo_sheet, phase, org.rules) if ceo_sheet else None
    return {
        "employees": len(ids),
        "entities": sorted({s.employee.entity.name for s in sheets if s.employee.entity}),
        "ceo_score": ceo_score,
        "org_avg": avg(scores[i][phase] for i in ids),
        "assessed": sum(1 for i in ids if scores[i][phase] is not None),
        "approved": sum(1 for s in sheets if s.status(phase) == St.APPROVED),
        "departments": dept_rows,
        "distribution": {p: distribution(ids, scores, p, org.rules) for p in ("h1", "annual")},
        "heatmap": {"pillars": PILLARS, "rows": heat},
        "aop": tracker,
        "progress": progress,
    }


# ================================================================== talent grid & rewards (CEO / CHRO)
def talent_rows(db: Session, user: User, dept: str | None):
    org = org_of(db, user)
    cycle = active_cycle(db, user.org_id)
    grid = {(b.perf, b.pot): b for b in db.scalars(select(GridBox).where(GridBox.org_id == org.id)).all()}
    rows = []
    for s in all_sheets(db, user.org_id, cycle.id):
        e = s.employee
        if dept and (not e.department or e.department.code != dept):
            continue
        rows.append({**user_brief(e), "ctc": e.ctc, "annual_status": s.annual_status, **talent(s, grid, org.rules)})
    return org, grid, rows


@app.get("/api/talent")
def talent_view(dept: str | None = None, user: User = Depends(require_talent), db: Session = Depends(get_db)):
    org, grid, rows = talent_rows(db, user, dept)
    cells = []
    for pot in range(5, 0, -1):
        for perf in range(1, 6):
            b = grid.get((perf, pot))
            cells.append({"perf": perf, "pot": pot, "name": b.name if b else "", "increment": b.increment if b else 0,
                          "people": [{"id": r["id"], "name": r["name"], "designation": r["designation"],
                                      "score": r["score"], "box": r.get("box")}
                                     for r in rows if r["placed"] and r["perf"] == perf and r["pot"] == pot]})
    placed = [r for r in rows if r["placed"]]
    ctc = sum(r["ctc"] for r in placed)
    inc = sum(r["increment_amt"] for r in placed)
    levels = db.scalars(select(Level).where(Level.org_id == org.id).order_by(Level.rank)).all()
    return {
        "rows": rows, "cells": cells,
        "totals": {"placed": len(placed), "ctc": ctc, "increment": inc, "new_ctc": ctc + inc,
                   "bonus": sum(r["bonus"] for r in placed), "avg_increment_pct": inc / ctc if ctc else None},
        "levels": [{"code": l.code, "name": l.name, "target_bonus": l.target_bonus} for l in levels],
        "rules": org.rules,
    }


# ================================================================== HR console
@app.get("/api/hr/overview")
def hr_overview(user: User = Depends(require_hr), db: Session = Depends(get_db)):
    cycle = active_cycle(db, user.org_id)
    sheets = all_sheets(db, user.org_id, cycle.id)
    names = {u.id: u.name for u in db.scalars(select(User).where(User.org_id == user.org_id)).all()}
    phases = []
    for i, p in enumerate(PHASE_ORDER):
        ph = (cycle.phases or {}).get(p, {})
        prev_on = i == 0 or (cycle.phases or {}).get(PHASE_ORDER[i - 1], {}).get("on")
        phases.append({"phase": p, "name": PHASE_NAME[p], "on": bool(ph.get("on")), "date": ph.get("date"),
                       "due": ph.get("due"), "can_open": bool(prev_on) and not ph.get("on"),
                       "pending": sum(1 for s in sheets if s.status(p) != St.APPROVED)})
    rows = [{**user_brief(s.employee), "approver": names.get(s.employee.manager_id),
             "status": {p: s.status(p) for p in PHASE_ORDER}} for s in sorted(sheets, key=lambda s: s.employee.code)]
    return {"cycle": cycle.name, "phases": phases, "rows": rows, "demo_mode": DEMO_MODE}


@app.post("/api/hr/phases/{phase}/open")
def open_phase(phase: str, user: User = Depends(require_hr), db: Session = Depends(get_db)):
    check_phase(phase)
    cycle = active_cycle(db, user.org_id)
    phases = dict(cycle.phases or {})
    i = PHASE_ORDER.index(phase)
    if phases.get(phase, {}).get("on"):
        raise HTTPException(409, "This stage is already open")
    if i > 0 and not phases.get(PHASE_ORDER[i - 1], {}).get("on"):
        raise HTTPException(409, f"Open the {PHASE_NAME[PHASE_ORDER[i - 1]].lower()} first")
    today = date.today()
    phases[phase] = {"on": True, "date": str(today), "due": str(today + timedelta(days=14))}
    cycle.phases = phases
    people = [u for u in employees(db, user.org_id) if u.is_active]
    for e in people:
        subj, body = phase_open_mail(phase, e, e.manager.name if e.manager else "your manager", today)
        db.add(Message(org_id=user.org_id, to_id=e.id, sender="HR Team", subject=subj, body=body,
                       link="/goals" if phase == "goal" else f"/review/{phase}"))
    audit(db, user, user.org_id, "cycle", cycle.id, f"{phase.upper()}_OPENED", f"{len(people)} emails")
    db.commit()
    return {"message": f"{PHASE_NAME[phase]} opened. {len(people)} emails sent."}


@app.post("/api/hr/phases/{phase}/remind")
def remind(phase: str, user: User = Depends(require_hr), db: Session = Depends(get_db)):
    check_phase(phase)
    cycle = active_cycle(db, user.org_id)
    pending = [s for s in all_sheets(db, user.org_id, cycle.id) if s.status(phase) != St.APPROVED and s.employee.is_active]
    for s in pending:
        e = s.employee
        first = e.name.replace("Dr. ", "").split(" ")[0]
        db.add(Message(org_id=user.org_id, to_id=e.id, sender="HR Team",
                       subject=f"Reminder: complete your {PHASE_NAME[phase].lower()}",
                       body=f"Dear {first},\n\nYour {PHASE_NAME[phase].lower()} is still {s.status(phase).lower()}. "
                            "Please complete it at the earliest.\n\nRegards,\nHR Team",
                       link="/goals" if phase == "goal" else f"/review/{phase}"))
    audit(db, user, user.org_id, "cycle", cycle.id, f"{phase.upper()}_REMINDED", f"{len(pending)} people")
    db.commit()
    return {"message": f"Reminder sent to {len(pending)} people."}


class ResetIn(BaseModel):
    mode: str = Field(pattern="^(sample|blank)$")


@app.post("/api/hr/reset")
def reset(body: ResetIn, user: User = Depends(require_hr), db: Session = Depends(get_db)):
    if not DEMO_MODE:
        raise HTTPException(403, "Reset is only available in demo mode")
    if body.mode == "sample":
        code = user.code
        db.close()
        reload_sample()
        # Row IDs can change on reload (MySQL keeps counting), which ends every session.
        # Hand the person who pressed the button a fresh session for their reloaded account.
        s = SessionLocal()
        try:
            me = s.scalar(select(User).where(User.code == code, User.kind == "EMPLOYEE"))
            token = create_token(me) if me is not None and me.is_active else None
        finally:
            s.close()
        return {"message": "Sample data reloaded. Everyone else will need to sign in again.", "token": token}
    cycle = active_cycle(db, user.org_id)
    sheet_ids = [s.id for s in db.scalars(select(Sheet).where(Sheet.cycle_id == cycle.id)).all()]
    for sh in db.scalars(select(Sheet).where(Sheet.id.in_(sheet_ids))).all():
        sh.goals.clear()
        sh.potential.clear()
        sh.goal_status = sh.h1_status = sh.annual_status = St.NOT_STARTED
    db.execute(delete(History).where(History.sheet_id.in_(sheet_ids)))
    db.execute(delete(Message).where(Message.org_id == user.org_id))
    cycle.phases = {p: {"on": False} for p in PHASE_ORDER}
    audit(db, user, user.org_id, "cycle", cycle.id, "RESET_BLANK")
    db.commit()
    return {"message": "Blank cycle ready. Open goal setting to begin."}


def reload_sample(path: str = WORKBOOK):
    """Replace all data in ONE transaction: concurrent requests see the old data or the new, never empty tables.
    If the import fails, everything rolls back and the old data stays."""
    s = SessionLocal()
    try:
        # users.manager_id points at users; MySQL checks that row by row, so break the links first
        s.execute(update(User).values(manager_id=None))
        for table in reversed(Base.metadata.sorted_tables):
            s.execute(table.delete())
        import_workbook(s, path, org_name="Sunrise Hospitals", org_code="SUNRISE", email_domain="sunrise.demo",
                        password="demo" if DEMO_MODE else None)
        s.commit()
    except Exception:
        s.rollback()
        raise
    finally:
        s.close()


# ================================================================== rules & setup
def can_edit_rules(user: User) -> bool:
    """HR can view the rules; only the CHRO (HR + talent access) can change money-related rules."""
    return user.is_hr and user.can_view_talent


def settings_payload(db: Session, user: User) -> dict:
    org = org_of(db, user)
    levels = db.scalars(select(Level).where(Level.org_id == org.id).order_by(Level.rank)).all()
    grid = db.scalars(select(GridBox).where(GridBox.org_id == org.id).order_by(GridBox.perf.desc(), GridBox.pot.desc())).all()
    qs = db.scalars(select(Question).where(Question.org_id == org.id).order_by(Question.number)).all()
    return {
        "can_edit": can_edit_rules(user),
        "rules": {"cap": org.rules["cap"], "bonus_min": org.rules["bonus_min"], "bands": org.rules["bands"],
                  "max_goals": org.rules["max_goals"], "max_kras": org.rules["max_kras"]},
        "levels": [{"code": l.code, "name": l.name, "target_bonus": l.target_bonus} for l in levels],
        "grid": [{"perf": b.perf, "pot": b.pot, "name": b.name, "increment": b.increment} for b in grid],
        "questions": [{"id": q.id, "number": q.number, "text": q.text} for q in qs],
        "demo_mode": DEMO_MODE,
    }


class LevelRuleIn(BaseModel):
    code: str
    target_bonus: float = Field(ge=0, le=1)


class GridIn(BaseModel):
    perf: int = Field(ge=1, le=5)
    pot: int = Field(ge=1, le=5)
    name: str = Field(min_length=2, max_length=60)
    increment: float = Field(ge=0, le=1)


class QuestionIn(BaseModel):
    id: int
    text: str = Field(min_length=10, max_length=300)


class SettingsIn(BaseModel):
    cap: float = Field(ge=1, le=2)
    bonus_min: float = Field(ge=0, le=100)
    levels: list[LevelRuleIn]
    grid: list[GridIn]
    questions: list[QuestionIn]


@app.get("/api/settings")
def get_settings(user: User = Depends(require_hr), db: Session = Depends(get_db)):
    return settings_payload(db, user)


@app.put("/api/settings")
def save_settings(body: SettingsIn, user: User = Depends(require_hr), db: Session = Depends(get_db)):
    if not can_edit_rules(user):
        raise HTTPException(403, "Only the CHRO can change rating, increment and bonus rules")
    org = org_of(db, user)
    changes = []
    rules = dict(org.rules)
    for key in ("cap", "bonus_min"):
        if rules[key] != getattr(body, key):
            changes.append(f"{key}: {rules[key]} → {getattr(body, key)}")
            rules[key] = getattr(body, key)
    org.rules = rules

    levels = {l.code: l for l in db.scalars(select(Level).where(Level.org_id == org.id)).all()}
    for x in body.levels:
        lv = levels.get(x.code)
        if lv is None:
            raise HTTPException(422, {"message": f"Unknown level {x.code}"})
        if abs(lv.target_bonus - x.target_bonus) > 1e-9:
            changes.append(f"{lv.code} target bonus: {lv.target_bonus:.0%} → {x.target_bonus:.0%}")
            lv.target_bonus = x.target_bonus

    boxes = {(b.perf, b.pot): b for b in db.scalars(select(GridBox).where(GridBox.org_id == org.id)).all()}
    if len({(g.perf, g.pot) for g in body.grid}) != len(body.grid):
        raise HTTPException(422, {"message": "Each grid box can appear only once"})
    for g in body.grid:
        b = boxes.get((g.perf, g.pot))
        if b is None:
            raise HTTPException(422, {"message": f"Unknown grid box {g.perf}-{g.pot}"})
        if b.name != g.name.strip() or abs(b.increment - g.increment) > 1e-9:
            changes.append(f"box {g.perf}-{g.pot}: {b.name} {b.increment:.0%} → {g.name.strip()} {g.increment:.0%}")
            b.name, b.increment = g.name.strip(), g.increment

    qs = {q.id: q for q in db.scalars(select(Question).where(Question.org_id == org.id)).all()}
    for x in body.questions:
        q = qs.get(x.id)
        if q is None:
            raise HTTPException(422, {"message": "Unknown question"})
        if q.text != x.text.strip():
            changes.append(f"question {q.number} reworded")
            q.text = x.text.strip()

    if changes:
        audit(db, user, org.id, "settings", org.id, "RULES_CHANGED", "; ".join(changes))
    db.commit()
    out = settings_payload(db, user)
    out["message"] = f"Saved {len(changes)} change{'' if len(changes) == 1 else 's'}." if changes else "No changes to save."
    return out


@app.get("/api/settings/history")
def settings_history(user: User = Depends(require_hr), db: Session = Depends(get_db)):
    rows = db.scalars(select(AuditLog).where(AuditLog.org_id == user.org_id, AuditLog.entity.in_(["settings", "cycle"]))
                      .order_by(AuditLog.created_at.desc()).limit(50)).all()
    names = {u.id: u.name for u in db.scalars(select(User).where(User.org_id == user.org_id)).all()}
    return [{"at": r.created_at.isoformat(), "by": names.get(r.actor_id, "System"), "action": r.action, "detail": r.detail}
            for r in rows]


@app.post("/api/settings/import")
async def import_settings_workbook(file: UploadFile = File(...), user: User = Depends(require_hr)):
    """Replace all data with an uploaded workbook in the client's Excel layout (demo mode only)."""
    if not DEMO_MODE:
        raise HTTPException(403, "Workbook replacement is only available in demo mode")
    if not can_edit_rules(user):
        raise HTTPException(403, "Only the CHRO can load a new workbook")
    if not (file.filename or "").lower().endswith(".xlsx"):
        raise HTTPException(422, {"message": "Upload an .xlsx file in the PMS model layout"})
    data = await file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(422, {"message": "Workbooks must be 10 MB or smaller."})
    folder = DATA_DIR / "imports"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{uuid.uuid4().hex}.xlsx"
    path.write_bytes(data)
    # dry run into a throwaway in-memory database first, so a bad file never wipes the live data
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    test_engine = create_engine("sqlite://")
    Base.metadata.create_all(test_engine)
    s = sessionmaker(bind=test_engine)()
    try:
        import_workbook(s, str(path), org_name="check", org_code="CHECK", email_domain="check.local")
        n = s.scalar(select(func.count()).select_from(User).where(User.kind == "EMPLOYEE"))
    except Exception as e:  # noqa: BLE001 - report any layout problem back to the user
        path.unlink(missing_ok=True)
        raise HTTPException(422, {"message": f"This workbook doesn't match the PMS model layout: {type(e).__name__}: {e}"[:300]})
    finally:
        s.close()
        test_engine.dispose()
    reload_sample(str(path))
    return {"message": f"Loaded {n} employees from {safe_name(file.filename)}. Everyone needs to sign in again."}


# ================================================================== inbox
@app.get("/api/inbox")
def inbox(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Message).where(Message.to_id == user.id)
                      .order_by(Message.created_at.desc(), Message.id.desc())).all()
    return [{"id": m.id, "sender": m.sender, "subject": m.subject, "body": m.body, "link": m.link, "read": m.read,
             "at": m.created_at.isoformat()} for m in rows]


@app.post("/api/inbox/read-all")
def read_all(user: User = Depends(current_user), db: Session = Depends(get_db)):
    msgs = db.scalars(select(Message).where(Message.to_id == user.id, Message.read.is_(False))).all()
    for m in msgs:
        m.read = True
    db.commit()
    return {"message": f"Marked {len(msgs)} message{'' if len(msgs) == 1 else 's'} as read."}


@app.post("/api/inbox/{message_id}/read")
def read_message(message_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    m = db.get(Message, message_id)
    if m is None or m.to_id != user.id:
        raise HTTPException(404, "Message not found")
    m.read = True
    db.commit()
    return {"ok": True}


# ================================================================== Excel export
@app.get("/api/export/scorecard")
def export_scorecard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not (user.is_hr or user.can_view_talent):
        raise HTTPException(403, "Only HR, the CEO and the CHRO can export the scorecard")
    org, _grid, rows = talent_rows(db, user, None)
    cycle = active_cycle(db, user.org_id)
    sheets = {s.employee_id: s for s in all_sheets(db, user.org_id, cycle.id)}
    money = user.can_view_talent
    wb = Workbook()
    ws = wb.active
    ws.title = "Employee_Scorecard"
    head = ["Emp ID", "Name", "Dept code", "Department", "Level", "Goal status", "H1 status", "Annual status",
            "H1 score", "H1 rating", "FY score", "Performance rating", "H1 potential", "Annual potential"]
    if money:
        head += ["CTC (₹ L)", "Grid box", "Increment %", "Increment (₹ L)", "New CTC (₹ L)", "Target bonus %", "Bonus (₹ L)"]
    ws.append(head)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="0D6B5F")
        c.alignment = Alignment(wrap_text=True, vertical="center")
    for r in rows:
        s = sheets[r["id"]]
        h1 = final_score(s, "h1", org.rules)
        line = [r["code"], r["name"], r["dept_code"], r["department"], r["level"], s.goal_status, s.h1_status,
                s.annual_status, h1, rating_for(h1, org.rules), r["score"], r["perf"],
                potential_rating(answers_for(s, "h1"), "mgr"), r["pot"]]
        if money:
            line += [r["ctc"], r.get("box"), r.get("increment_pct"), r.get("increment_amt"), r.get("new_ctc"),
                     r.get("target_bonus"), r.get("bonus")]
        ws.append(line)
    for col, w in zip("ABCDEFGHIJKLMNOPQRSTU", [8, 24, 9, 30, 22, 16, 16, 18, 9, 9, 9, 11, 10, 10, 10, 22, 11, 13, 13, 12, 11]):
        ws.column_dimensions[col].width = w
    if money:
        for row in ws.iter_rows(min_row=2):
            row[16].number_format = "0%"
            row[19].number_format = "0%"
            for i in (17, 18, 20):
                row[i].number_format = "0.00"
    ws.freeze_panes = "C2"
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="scorecard_{org.code}_{date.today():%Y%m%d}.xlsx"'})


# ================================================================== serve the built frontend
FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(404, "Not found")
        target = (FRONTEND_DIST / full_path).resolve()
        if full_path and target.is_file() and FRONTEND_DIST.resolve() in target.parents:
            return FileResponse(target)
        return FileResponse(FRONTEND_DIST / "index.html")
