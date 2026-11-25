"""Permissions, validation, aggregation and serialisation shared by the API routes."""
from collections import defaultdict
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .models import (
    AopKpi, AuditLog, Cycle, Goal, History, Kra, Message, Organization, PotentialAnswer, Sheet, St, User,
)
from .scoring import (
    answers_for, band_for, final_score, goal_achievement, kra_achievement, kra_weight, potential_rating,
    rating_for, round_half_up, sheet_score,
)

PHASE_NAME = {"goal": "Goal setting", "h1": "Half-year review", "annual": "Annual review"}
PHASE_WHEN = {"goal": "FY 2025-26 plan", "h1": "Actuals as on 30 Sep", "annual": "Actuals as on 31 Mar"}
PILLARS = ["Financial Health", "Business Growth", "Clinical Excellence", "Operational Excellence", "People & Culture"]


# ------------------------------------------------------------------ loading
def sheet_query():
    return select(Sheet).options(
        selectinload(Sheet.goals).selectinload(Goal.kras).selectinload(Kra.kpi),
        selectinload(Sheet.potential).selectinload(PotentialAnswer.evidence),
        selectinload(Sheet.potential).selectinload(PotentialAnswer.question),
        selectinload(Sheet.employee).selectinload(User.level),
        selectinload(Sheet.employee).selectinload(User.department),
    )


def active_cycle(db: Session, org_id: int) -> Cycle:
    c = db.scalar(select(Cycle).where(Cycle.org_id == org_id, Cycle.active.is_(True)))
    if c is None:
        raise HTTPException(404, "No active appraisal cycle")
    return c


def all_sheets(db: Session, org_id: int, cycle_id: int) -> list[Sheet]:
    return list(db.scalars(sheet_query().where(Sheet.org_id == org_id, Sheet.cycle_id == cycle_id)).all())


def get_sheet(db: Session, cycle: Cycle, employee_id: int) -> Sheet:
    sh = db.scalar(sheet_query().where(Sheet.cycle_id == cycle.id, Sheet.employee_id == employee_id))
    if sh is None:
        raise HTTPException(404, "No goal sheet for this employee in the current cycle")
    return sh


def employees(db: Session, org_id: int) -> list[User]:
    return list(db.scalars(select(User).where(User.org_id == org_id, User.kind == "EMPLOYEE")
                           .options(selectinload(User.level), selectinload(User.department))
                           .order_by(User.code)).all())


# ------------------------------------------------------------------ hierarchy & permissions
def reports_map(people: list[User]) -> dict[int, list[User]]:
    m = defaultdict(list)
    for u in people:
        if u.manager_id:
            m[u.manager_id].append(u)
    return m


def subtree(user_id: int, rmap: dict[int, list[User]]) -> list[User]:
    out, stack = [], list(rmap.get(user_id, []))
    while stack:
        e = stack.pop(0)
        out.append(e)
        stack.extend(rmap.get(e.id, []))
    return out


def can_view(db: Session, viewer: User, emp: User) -> bool:
    if viewer.org_id != emp.org_id:
        return False
    if viewer.id == emp.id or viewer.is_hr or viewer.can_view_talent:
        return True
    rmap = reports_map(list(db.scalars(select(User).where(User.org_id == viewer.org_id)).all()))
    return any(e.id == emp.id for e in subtree(viewer.id, rmap))


def require_view(db: Session, viewer: User, emp: User) -> None:
    if not can_view(db, viewer, emp):
        raise HTTPException(403, "You can't view this employee's sheet")


# ------------------------------------------------------------------ side effects
def notify(db: Session, to: User, sender: str, subject: str, body: str, link: str = "") -> None:
    db.add(Message(org_id=to.org_id, to_id=to.id, sender=sender, subject=subject, body=body, link=link))


def audit(db: Session, actor: User | None, org_id: int, entity: str, entity_id: int | None, action: str, detail: str = ""):
    db.add(AuditLog(org_id=org_id, actor_id=actor.id if actor else None, entity=entity, entity_id=entity_id,
                    action=action, detail=detail))


def touch(sheet: Sheet, phase: str) -> None:
    if sheet.status(phase) == St.NOT_STARTED:
        sheet.set_status(phase, St.DRAFT)


# ------------------------------------------------------------------ validation (mirrors the wireframe)
def validate_goals(sheet: Sheet, rules: dict) -> list[str]:
    er = []
    goals = sheet.goals
    if not goals:
        er.append("Add at least one goal.")
    if len(goals) > rules["max_goals"]:
        er.append(f"You can have at most {rules['max_goals']} goals.")
    for gi, g in enumerate(goals, 1):
        G = f"Goal {gi}"
        if not (g.title or "").strip():
            er.append(f"{G}: add a goal name.")
        if not (g.weight or 0) > 0:
            er.append(f"{G}: give it a weight above 0%.")
        if len(g.kras) > rules["max_kras"]:
            er.append(f"{G}: at most {rules['max_kras']} KRAs.")
        if len(g.kras) == 2 and abs(sum(k.share or 0 for k in g.kras) - 100) > 0.001:
            er.append(f"{G}: the two KRA shares must add up to 100%.")
        for ki, k in enumerate(g.kras, 1):
            K = f"{G}, KRA {ki}"
            if not (k.text or "").strip():
                er.append(f"{K}: describe the KRA.")
            if k.kpi is None:
                er.append(f"{K}: pick a KPI from the AOP list.")
            if not (k.h1_target or 0) > 0 or not (k.fy_target or 0) > 0:
                er.append(f"{K}: enter H1 and annual targets above 0.")
    w = round(sum(g.weight or 0 for g in goals), 4)
    if w > 100:
        er.append(f"Total weight is {w:g}%. It can't be more than 100%.")
    elif w < 100:
        er.append(f"Total weight is {w:g}%. Bring it to exactly 100% before submitting.")
    return er


def validate_review(sheet: Sheet, phase: str) -> list[str]:
    er = []
    field = "h1_actual" if phase == "h1" else "fy_actual"
    for gi, g in enumerate(sheet.goals, 1):
        for ki, k in enumerate(g.kras, 1):
            v = getattr(k, field)
            if v is None:
                er.append(f"Goal {gi}, KRA {ki}: enter the {'H1' if phase == 'h1' else 'annual'} actual for {k.kpi.name}.")
            elif v < 0:
                er.append(f"Goal {gi}, KRA {ki}: actual can't be negative.")
    p = answers_for(sheet, phase)
    if len(p) != 5:
        er.append("Answer exactly 5 potential questions.")
    for x in p:
        if x.question_id is None:
            er.append(f"Potential question {x.slot}: choose a question.")
        if len((x.answer or "").strip()) < 20:
            er.append(f"Potential question {x.slot}: write at least a short example (20+ characters).")
        if not x.self_rating:
            er.append(f"Potential question {x.slot}: give a self rating.")
    qs = [x.question_id for x in p if x.question_id is not None]
    if len(set(qs)) != len(qs):
        er.append("Each potential question can be picked only once.")
    w = round(sum(x.weight or 0 for x in p), 4)
    if p and w != 100:
        er.append(f"Potential weights add up to {w:g}%. Make them exactly 100%.")
    return er


# ------------------------------------------------------------------ aggregation
def scores_by_employee(sheets: list[Sheet], rules: dict) -> dict[int, dict]:
    return {sh.employee_id: {"h1": final_score(sh, "h1", rules), "annual": final_score(sh, "annual", rules)}
            for sh in sheets}


def avg(values):
    v = [x for x in values if x is not None]
    return sum(v) / len(v) if v else None


def distribution(ids, scores, phase, rules) -> list[int]:
    c = [0, 0, 0, 0, 0]
    for i in ids:
        r = rating_for(scores.get(i, {}).get(phase), rules)
        if r:
            c[r - 1] += 1
    return c


# ------------------------------------------------------------------ serialisation
def user_brief(u: User | None) -> dict | None:
    if u is None:
        return None
    return {
        "id": u.id, "code": u.code, "name": u.name, "designation": u.designation, "kind": u.kind,
        "level": u.level.name if u.level else None, "level_code": u.level.code if u.level else None,
        "department": u.department.name if u.department else None,
        "dept_code": u.department.code if u.department else None,
    }


def kpi_dict(k: AopKpi) -> dict:
    return {"id": k.id, "code": k.code, "name": k.name, "unit": k.unit, "pillar": k.pillar, "type": k.metric_type,
            "direction": k.direction, "h1_target": k.h1_target, "fy_target": k.fy_target,
            "owner": k.owner.name if k.owner else None}


def score_block(sheet: Sheet, phase: str, rules: dict) -> dict | None:
    s = sheet_score(sheet, phase, rules)
    if s is None:
        return None
    b = band_for(s.value, rules) if s.complete else None
    return {"raw": round(s.raw, 2), "value": s.value, "complete": s.complete,
            "band": b["label"] if b else None, "rating": b["rating"] if b else None}


def sheet_detail(db: Session, sheet: Sheet, viewer: User, cycle: Cycle, org: Organization,
                 dept_avg: dict | None = None, org_avg: dict | None = None, owner_refs: dict | None = None) -> dict:
    rules = org.rules
    emp = sheet.employee
    approver = emp.manager
    is_self = viewer.id == emp.id
    is_approver = approver is not None and viewer.id == approver.id
    cap = rules["cap"]

    goals = []
    for g in sheet.goals:
        kras = []
        for k in g.kras:
            kras.append({
                "id": k.id, "text": k.text, "share": k.share, "kpi": kpi_dict(k.kpi) if k.kpi else None,
                "h1_target": k.h1_target, "fy_target": k.fy_target, "h1_actual": k.h1_actual, "fy_actual": k.fy_actual,
                "weight": kra_weight(g.weight, k.share),
                "h1_ach": kra_achievement(k, "h1", cap), "fy_ach": kra_achievement(k, "annual", cap),
                "owner_ref": (owner_refs or {}).get(k.kpi_id) if k.kpi and k.kpi.owner_id != emp.id and not is_self else None,
            })
        ga_h1 = goal_achievement(g, "h1", cap)
        ga_fy = goal_achievement(g, "annual", cap)
        goals.append({"id": g.id, "title": g.title, "weight": g.weight, "kras": kras,
                      "h1_ach": round_half_up(ga_h1) if ga_h1 is not None else None,
                      "fy_ach": round_half_up(ga_fy) if ga_fy is not None else None})

    def pot(phase):
        status = sheet.status(phase)
        # the employee sees the manager's potential ratings only once the review is approved
        show_mgr = not is_self or status == St.APPROVED
        rows = []
        for x in answers_for(sheet, phase):
            rows.append({"id": x.id, "slot": x.slot, "question_id": x.question_id,
                         "question": x.question.text if x.question else None, "answer": x.answer,
                         "self_rating": x.self_rating, "mgr_rating": x.mgr_rating if show_mgr else None,
                         "weight": x.weight,
                         "evidence": [{"id": e.id, "filename": e.filename, "size": e.size,
                                       "downloadable": bool(e.stored_path)} for e in x.evidence]})
        ans = answers_for(sheet, phase)
        return {"answers": rows, "self_rating": potential_rating(ans, "self"),
                "mgr_rating": potential_rating(ans, "mgr") if show_mgr else None}

    phases = cycle.phases or {}
    perms = {}
    for ph in ("goal", "h1", "annual"):
        st = sheet.status(ph)
        open_ = bool(phases.get(ph, {}).get("on"))
        goals_ok = ph == "goal" or sheet.goal_status == St.APPROVED
        perms[ph] = {
            "open": open_,
            "can_edit": is_self and open_ and goals_ok and st in St.EDITABLE,
            "can_decide": is_approver and st == St.PENDING,
            "blocked_reason": None if open_ and goals_ok else (
                "not_open" if not open_ else "goals_not_approved"),
        }

    history = db.scalars(select(History).where(History.sheet_id == sheet.id).order_by(History.created_at)).all()

    return {
        "sheet_id": sheet.id,
        "employee": {**user_brief(emp), "email": emp.email},
        "approver": user_brief(approver),
        "status": {"goal": sheet.goal_status, "h1": sheet.h1_status, "annual": sheet.annual_status},
        "total_weight": round(sum(g.weight or 0 for g in sheet.goals), 4),
        "goals": goals,
        "scores": {"h1": score_block(sheet, "h1", rules), "annual": score_block(sheet, "annual", rules)},
        "potential": {"h1": pot("h1"), "annual": pot("annual")},
        "permissions": perms,
        "viewer": {"is_self": is_self, "is_approver": is_approver},
        "history": [{"phase": h.phase, "action": h.action, "comment": h.comment, "by": h.actor.name,
                     "at": h.created_at.isoformat()} for h in history],
        "compare": {"dept_avg": dept_avg or {}, "org_avg": org_avg or {}},
    }


def now() -> datetime:
    return datetime.utcnow()
