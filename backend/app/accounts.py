"""Account lifecycle: invites, password set/reset/change, and HR's People management (joiners, movers, leavers)."""
import re
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .auth import (
    INVITE_HOURS, NO_PASSWORD, RESET_HOURS, create_token, current_user, find_account_token, has_password,
    hash_password, issue_account_token, password_problems, require_hr, verify_password,
)
from .db import get_db
from .importer import phase_open_mail
from .models import AccountToken, Cycle, Department, Entity, Level, Message, Sheet, User
from .services import audit, notify, user_brief

router = APIRouter()


def can_edit_pay(user: User) -> bool:
    """Only the CHRO (HR + talent access) sees or sets CTC."""
    return user.is_hr and user.can_view_talent


def account_status(u: User) -> str:
    if not u.is_active:
        return "Deactivated"
    if u.locked_until and u.locked_until > datetime.utcnow():
        return "Locked"
    return "Active" if has_password(u) else "Invited"


def link_payload(raw: str, purpose: str) -> dict:
    hours = INVITE_HOURS if purpose == "invite" else RESET_HOURS
    return {"path": f"/activate/{raw}", "purpose": purpose, "expires_in_hours": hours}


# ================================================================== public: one-time links
@router.get("/api/auth/link/{token}")
def open_link(token: str, db: Session = Depends(get_db)):
    t = find_account_token(db, token)
    u = db.get(User, t.user_id)
    if not u.is_active:
        raise HTTPException(410, "This account has been deactivated. Contact HR.")
    return {"purpose": t.purpose, "name": u.name, "code": u.code, "email": u.email, "expires_at": t.expires_at.isoformat()}


class SetPasswordIn(BaseModel):
    token: str
    password: str = Field(max_length=200)


@router.post("/api/auth/set-password")
def set_password(body: SetPasswordIn, db: Session = Depends(get_db)):
    t = find_account_token(db, body.token)
    u = db.get(User, t.user_id)
    if not u.is_active:
        raise HTTPException(410, "This account has been deactivated. Contact HR.")
    problems = password_problems(body.password, u)
    if problems:
        raise HTTPException(422, {"message": problems[0], "errors": problems})
    u.password_hash = hash_password(body.password)
    u.password_changed_at = datetime.utcnow()
    u.token_version += 1
    u.failed_logins, u.locked_until = 0, None
    t.used_at = datetime.utcnow()
    audit(db, u, u.org_id, "user", u.id, "PASSWORD_SET" if t.purpose == "invite" else "PASSWORD_RESET")
    db.commit()
    return {"message": "Your password is set.", "login": u.code}


class ForgotIn(BaseModel):
    login: str


@router.post("/api/auth/forgot")
def forgot(body: ForgotIn, db: Session = Depends(get_db)):
    """Never reveals whether an account exists. Without email set up, HR gets the request in their inbox."""
    key = body.login.strip()
    u = db.scalar(select(User).where((func.lower(User.email) == key.lower()) | (func.upper(User.code) == key.upper())))
    if u is not None and u.is_active and u.kind == "EMPLOYEE":
        for hr in db.scalars(select(User).where(User.org_id == u.org_id, User.is_hr.is_(True), User.is_active.is_(True))).all():
            notify(db, hr, "Account request", f"{u.name} ({u.code}) asked to reset their password",
                   f"{u.name} used “Forgot password” on the sign-in page.\n\nOpen People, find {u.code} and choose "
                   "“Reset link” to give them a new one-time link. Confirm it’s really them before sending it.",
                   f"/people?focus={u.id}")
        audit(db, None, u.org_id, "user", u.id, "PASSWORD_RESET_REQUESTED")
        db.commit()
    return {"message": "If that account exists, HR has been asked to send you a reset link. "
                       "They’ll get in touch to confirm it’s you."}


# ================================================================== signed in: change password
class ChangePasswordIn(BaseModel):
    current: str
    new: str = Field(max_length=200)


@router.post("/api/auth/change-password")
def change_password(body: ChangePasswordIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current, user.password_hash):
        raise HTTPException(422, {"message": "Your current password is not correct."})
    problems = password_problems(body.new, user)
    if body.new == body.current:
        problems.insert(0, "Choose a password different from your current one.")
    if problems:
        raise HTTPException(422, {"message": problems[0], "errors": problems})
    user.password_hash = hash_password(body.new)
    user.password_changed_at = datetime.utcnow()
    user.token_version += 1  # signs out every other session
    audit(db, user, user.org_id, "user", user.id, "PASSWORD_CHANGED")
    db.commit()
    return {"message": "Password changed. You were signed out everywhere else.", "token": create_token(user)}


# ================================================================== HR: People
def org_options(db: Session, org_id: int) -> dict:
    return {
        "departments": [{"code": d.code, "name": d.name} for d in db.scalars(select(Department).where(Department.org_id == org_id).order_by(Department.name))],
        "levels": [{"code": l.code, "name": l.name} for l in db.scalars(select(Level).where(Level.org_id == org_id).order_by(Level.rank))],
        "entities": [e.name for e in db.scalars(select(Entity).where(Entity.org_id == org_id).order_by(Entity.name))],
        "managers": [{"id": u.id, "code": u.code, "name": u.name, "designation": u.designation}
                     for u in db.scalars(select(User).where(User.org_id == org_id, User.is_active.is_(True)).order_by(User.kind.desc(), User.code))],
    }


def person_row(u: User, reports: int, pay: bool) -> dict:
    return {
        **user_brief(u), "email": u.email, "entity": u.entity.name if u.entity else None,
        "manager_id": u.manager_id, "manager": u.manager.name if u.manager else None,
        "joined_on": u.joined_on.isoformat() if u.joined_on else None,
        "status": account_status(u), "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
        "reports": reports, "is_hr": u.is_hr, "can_view_talent": u.can_view_talent,
        "ctc": u.ctc if pay else None,
    }


@router.get("/api/people")
def people(user: User = Depends(require_hr), db: Session = Depends(get_db)):
    rows = db.scalars(select(User).where(User.org_id == user.org_id, User.kind == "EMPLOYEE").order_by(User.code)).all()
    counts = dict(db.execute(select(User.manager_id, func.count()).where(User.org_id == user.org_id, User.is_active.is_(True))
                             .group_by(User.manager_id)).all())
    pay = can_edit_pay(user)
    return {"rows": [person_row(u, counts.get(u.id, 0), pay) for u in rows], "options": org_options(db, user.org_id),
            "can_edit_pay": pay, "me": user.id}


class PersonIn(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=200)
    designation: str = Field(min_length=2, max_length=160)
    department_code: str
    level_code: str
    manager_id: int
    entity: str
    joined_on: date | None = None
    ctc: float | None = Field(None, ge=0, le=100000)


def _resolve(db: Session, actor: User, body: PersonIn, existing: User | None = None):
    code = body.code.strip().upper()
    if not re.fullmatch(r"[A-Z0-9-]{2,20}", code):
        raise HTTPException(422, {"message": "Employee ID can use letters, numbers and dashes only."})
    email = body.email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(422, {"message": "Enter a valid email address."})
    clash = db.scalar(select(User).where(User.org_id == actor.org_id, func.upper(User.code) == code))
    if clash and (existing is None or clash.id != existing.id):
        raise HTTPException(422, {"message": f"Employee ID {code} already belongs to {clash.name}."})
    clash = db.scalar(select(User).where(func.lower(User.email) == email))
    if clash and (existing is None or clash.id != existing.id):
        raise HTTPException(422, {"message": f"{email} is already used by {clash.name}."})
    dept = db.scalar(select(Department).where(Department.org_id == actor.org_id, Department.code == body.department_code))
    level = db.scalar(select(Level).where(Level.org_id == actor.org_id, Level.code == body.level_code))
    entity = db.scalar(select(Entity).where(Entity.org_id == actor.org_id, Entity.name == body.entity))
    manager = db.get(User, body.manager_id)
    if dept is None or level is None or entity is None:
        raise HTTPException(422, {"message": "Choose a department, level and company from the lists."})
    if manager is None or manager.org_id != actor.org_id or not manager.is_active:
        raise HTTPException(422, {"message": "Choose an active reporting manager."})
    if existing is not None:
        # a person can't report to themselves or to anyone in their own reporting line
        m = manager
        while m is not None:
            if m.id == existing.id:
                raise HTTPException(422, {"message": f"{manager.name} reports to {existing.name}, so they can’t be {existing.name.split()[0]}’s manager."})
            m = m.manager
    return code, email, dept, level, entity, manager


@router.post("/api/people")
def add_person(body: PersonIn, user: User = Depends(require_hr), db: Session = Depends(get_db)):
    code, email, dept, level, entity, manager = _resolve(db, user, body)
    u = User(org_id=user.org_id, code=code, kind="EMPLOYEE", name=body.name.strip(), email=email, password_hash=NO_PASSWORD,
             designation=body.designation.strip(), level=level, department=dept, entity=entity, manager_id=manager.id,
             joined_on=body.joined_on or date.today(), ctc=(body.ctc or 0) if can_edit_pay(user) else 0,
             is_hr=dept.code == "HRM")
    db.add(u)
    db.flush()
    # join the current cycle straight away
    cycle = db.scalar(select(Cycle).where(Cycle.org_id == user.org_id, Cycle.active.is_(True)))
    if cycle:
        db.add(Sheet(org_id=user.org_id, cycle_id=cycle.id, employee_id=u.id))
        for phase, ph in (cycle.phases or {}).items():
            if ph.get("on"):
                subj, msg = phase_open_mail(phase, u, manager.name, date.today())
                db.add(Message(org_id=u.org_id, to_id=u.id, sender="HR Team", subject=subj, body=msg,
                               link="/goals" if phase == "goal" else f"/review/{phase}"))
    db.add(Message(org_id=u.org_id, to_id=u.id, sender="HR Team", subject="Welcome to Sunrise Hospitals Performance",
                   body=f"Welcome, {u.name.replace('Dr. ', '').split()[0]}.\n\nYour reporting manager is {manager.name}. "
                        "This is where you set your goals, record results and see your reviews. Start on My dashboard."))
    notify(db, manager, "Workflow", f"{u.name} joined your team",
           f"{u.name} ({u.designation}) now reports to you. They’ll appear in My team and submit their goals to you.",
           "/team")
    raw = issue_account_token(db, u, "invite")
    audit(db, user, user.org_id, "user", u.id, "EMPLOYEE_ADDED", f"{u.code} {u.name}, reports to {manager.code}")
    db.commit()
    return {"message": f"{u.name} was added and joined the current cycle.", "person": person_row(u, 0, can_edit_pay(user)),
            "link": link_payload(raw, "invite")}


@router.put("/api/people/{person_id}")
def edit_person(person_id: int, body: PersonIn, user: User = Depends(require_hr), db: Session = Depends(get_db)):
    u = db.get(User, person_id)
    if u is None or u.org_id != user.org_id or u.kind != "EMPLOYEE":
        raise HTTPException(404, "Employee not found")
    code, email, dept, level, entity, manager = _resolve(db, user, body, existing=u)
    changes = []
    for label, old, new in (("ID", u.code, code), ("name", u.name, body.name.strip()), ("email", u.email, email),
                            ("designation", u.designation, body.designation.strip()),
                            ("department", u.department.code if u.department else None, dept.code),
                            ("level", u.level.code if u.level else None, level.code),
                            ("manager", u.manager.code if u.manager else None, manager.code),
                            ("company", u.entity.name if u.entity else None, entity.name)):
        if old != new:
            changes.append(f"{label}: {old} → {new}")
    if manager.id != u.manager_id:
        notify(db, manager, "Workflow", f"{u.name} now reports to you",
               f"{u.name} moved into your team. Any submission still waiting for approval now comes to you.", "/team")
    u.code, u.name, u.email, u.designation = code, body.name.strip(), email, body.designation.strip()
    u.department, u.level, u.entity, u.manager_id = dept, level, entity, manager.id
    if can_edit_pay(user) and body.ctc is not None and body.ctc != u.ctc:
        changes.append("CTC updated")
        u.ctc = body.ctc
    if changes:
        audit(db, user, user.org_id, "user", u.id, "EMPLOYEE_UPDATED", "; ".join(changes))
    db.commit()
    return {"message": f"Saved {len(changes)} change{'' if len(changes) == 1 else 's'} for {u.name}." if changes else "No changes to save."}


@router.post("/api/people/{person_id}/link")
def send_link(person_id: int, user: User = Depends(require_hr), db: Session = Depends(get_db)):
    u = db.get(User, person_id)
    if u is None or u.org_id != user.org_id or u.kind != "EMPLOYEE":
        raise HTTPException(404, "Employee not found")
    if not u.is_active:
        raise HTTPException(409, "Reactivate this account before sending a link.")
    purpose = "reset" if has_password(u) else "invite"
    raw = issue_account_token(db, u, purpose)
    u.locked_until, u.failed_logins = None, 0
    audit(db, user, user.org_id, "user", u.id, "INVITE_SENT" if purpose == "invite" else "RESET_LINK_SENT")
    db.commit()
    return {"message": f"New {'invite' if purpose == 'invite' else 'password reset'} link for {u.name}. Any earlier link no longer works.",
            "link": link_payload(raw, purpose)}


@router.post("/api/people/{person_id}/deactivate")
def deactivate(person_id: int, user: User = Depends(require_hr), db: Session = Depends(get_db)):
    u = db.get(User, person_id)
    if u is None or u.org_id != user.org_id or u.kind != "EMPLOYEE":
        raise HTTPException(404, "Employee not found")
    if u.id == user.id:
        raise HTTPException(409, "You can’t deactivate your own account.")
    team = db.scalars(select(User).where(User.manager_id == u.id, User.is_active.is_(True))).all()
    if team:
        names = ", ".join(t.name for t in team[:3]) + (f" and {len(team) - 3} more" if len(team) > 3 else "")
        raise HTTPException(409, f"{u.name} still manages {names}. Move them to another manager first.")
    u.is_active = False
    u.deactivated_at = datetime.utcnow()
    u.token_version += 1  # ends every session immediately
    for t in db.scalars(select(AccountToken).where(AccountToken.user_id == u.id, AccountToken.used_at.is_(None))).all():
        t.used_at = datetime.utcnow()
    audit(db, user, user.org_id, "user", u.id, "EMPLOYEE_DEACTIVATED", f"{u.code} {u.name}")
    db.commit()
    return {"message": f"{u.name} can no longer sign in. Their goals and reviews are kept for records."}


@router.post("/api/people/{person_id}/reactivate")
def reactivate(person_id: int, user: User = Depends(require_hr), db: Session = Depends(get_db)):
    u = db.get(User, person_id)
    if u is None or u.org_id != user.org_id or u.kind != "EMPLOYEE":
        raise HTTPException(404, "Employee not found")
    u.is_active = True
    u.deactivated_at = None
    audit(db, user, user.org_id, "user", u.id, "EMPLOYEE_REACTIVATED", f"{u.code} {u.name}")
    db.commit()
    return {"message": f"{u.name} is active again. Send them a reset link if they need a new password."}
