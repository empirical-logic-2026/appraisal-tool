"""Data model for the goal → review → talent cycle.

Mirrors the client's Excel model (Sunrise_PMS_Model.xlsx):
  Employee_Master, Level_Master, AOP_KPI_Library, Goal_Sheet (one row per KRA),
  Potential, Question_Bank, Grid_Matrix, Rating_Rules.
Every business table carries org_id so one deployment can serve several hospital groups.
Weights and shares are stored as percentages (30 = 30%).
"""
from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, Double, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

PHASES = ("goal", "h1", "annual")
REVIEW_PHASES = ("h1", "annual")


class St:
    NOT_STARTED = "Not started"
    DRAFT = "Draft"
    PENDING = "Pending approval"
    DISCUSSION = "Discussion requested"
    APPROVED = "Approved"
    EDITABLE = (NOT_STARTED, DRAFT, DISCUSSION)


class Organization(Base):
    __tablename__ = "organizations"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    code: Mapped[str] = mapped_column(String(20), unique=True)
    # Rating_Rules: cap, bonus threshold, bands [[lower, upper, label, rating], ...]
    rules: Mapped[dict] = mapped_column(JSON, default=dict)


class Entity(Base):
    __tablename__ = "entities"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    name: Mapped[str] = mapped_column(String(200))


class Department(Base):
    __tablename__ = "departments"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    code: Mapped[str] = mapped_column(String(10))
    name: Mapped[str] = mapped_column(String(120))


class Level(Base):
    __tablename__ = "levels"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    code: Mapped[str] = mapped_column(String(10))
    name: Mapped[str] = mapped_column(String(80))
    rank: Mapped[int] = mapped_column(Integer)
    target_bonus: Mapped[float] = mapped_column(Double)  # fraction of CTC, e.g. 0.12


class User(Base):
    """An employee, or the Board (kind=BOARD), which approves the CEO."""
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    code: Mapped[str] = mapped_column(String(20))  # E001 / BOARD
    kind: Mapped[str] = mapped_column(String(10), default="EMPLOYEE")
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    gender: Mapped[str] = mapped_column(String(10), default="")
    joined_on: Mapped[date | None] = mapped_column(Date)
    designation: Mapped[str] = mapped_column(String(160), default="")
    level_id: Mapped[int | None] = mapped_column(ForeignKey("levels.id"))
    department_id: Mapped[int | None] = mapped_column(ForeignKey("departments.id"))
    entity_id: Mapped[int | None] = mapped_column(ForeignKey("entities.id"))
    manager_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    ctc: Mapped[float] = mapped_column(Double, default=0)  # ₹ lakh per year
    is_hr: Mapped[bool] = mapped_column(Boolean, default=False)
    can_view_talent: Mapped[bool] = mapped_column(Boolean, default=False)  # CEO, CHRO
    # account lifecycle
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    token_version: Mapped[int] = mapped_column(Integer, default=0)  # bump to end every session
    failed_logins: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime)
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime)
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime)

    level: Mapped[Level | None] = relationship()
    department: Mapped[Department | None] = relationship()
    entity: Mapped[Entity | None] = relationship()
    manager: Mapped["User | None"] = relationship(remote_side=[id])


class Cycle(Base):
    __tablename__ = "cycles"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    name: Mapped[str] = mapped_column(String(40))  # FY 2025-26
    # {"goal": {"on": true, "date": "2025-04-05", "due": "2025-04-19"}, "h1": {...}, "annual": {...}}
    phases: Mapped[dict] = mapped_column(JSON, default=dict)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class AopKpi(Base):
    __tablename__ = "aop_kpis"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    cycle_id: Mapped[int] = mapped_column(ForeignKey("cycles.id"), index=True)
    code: Mapped[str] = mapped_column(String(10))
    name: Mapped[str] = mapped_column(String(160))
    unit: Mapped[str] = mapped_column(String(40))
    pillar: Mapped[str] = mapped_column(String(60))
    metric_type: Mapped[str] = mapped_column(String(40))  # Cumulative / As-on-date / Period average / Period ratio
    direction: Mapped[str] = mapped_column(String(10))  # Higher / Lower
    h1_target: Mapped[float] = mapped_column(Double)
    fy_target: Mapped[float] = mapped_column(Double)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))

    owner: Mapped[User | None] = relationship()


class Question(Base):
    __tablename__ = "questions"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    number: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text)


class GridBox(Base):
    __tablename__ = "grid_boxes"
    __table_args__ = (UniqueConstraint("org_id", "perf", "pot"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    perf: Mapped[int] = mapped_column(Integer)
    pot: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(60))
    increment: Mapped[float] = mapped_column(Double)  # fraction, e.g. 0.12


class Sheet(Base):
    """One employee's goal sheet for one cycle, with a status per phase."""
    __tablename__ = "sheets"
    __table_args__ = (UniqueConstraint("cycle_id", "employee_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    cycle_id: Mapped[int] = mapped_column(ForeignKey("cycles.id"), index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    goal_status: Mapped[str] = mapped_column(String(30), default=St.NOT_STARTED)
    h1_status: Mapped[str] = mapped_column(String(30), default=St.NOT_STARTED)
    annual_status: Mapped[str] = mapped_column(String(30), default=St.NOT_STARTED)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee: Mapped[User] = relationship()
    goals: Mapped[list["Goal"]] = relationship(order_by="Goal.order", cascade="all, delete-orphan")
    potential: Mapped[list["PotentialAnswer"]] = relationship(order_by="PotentialAnswer.slot", cascade="all, delete-orphan")

    def status(self, phase: str) -> str:
        return getattr(self, f"{phase}_status")

    def set_status(self, phase: str, value: str) -> None:
        setattr(self, f"{phase}_status", value)


class Goal(Base):
    __tablename__ = "goals"
    id: Mapped[int] = mapped_column(primary_key=True)
    sheet_id: Mapped[int] = mapped_column(ForeignKey("sheets.id"), index=True)
    order: Mapped[int] = mapped_column(Integer, default=0)
    title: Mapped[str] = mapped_column(String(200), default="")
    weight: Mapped[float] = mapped_column(Double, default=0)  # % of the sheet
    kras: Mapped[list["Kra"]] = relationship(order_by="Kra.order", cascade="all, delete-orphan")


class Kra(Base):
    """One KRA, measured by exactly one AOP KPI (a row of the Excel Goal_Sheet)."""
    __tablename__ = "kras"
    id: Mapped[int] = mapped_column(primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goals.id"), index=True)
    order: Mapped[int] = mapped_column(Integer, default=0)
    text: Mapped[str] = mapped_column(String(200), default="")
    share: Mapped[float] = mapped_column(Double, default=100)  # % of the goal
    kpi_id: Mapped[int | None] = mapped_column(ForeignKey("aop_kpis.id"))
    h1_target: Mapped[float | None] = mapped_column(Double)
    fy_target: Mapped[float | None] = mapped_column(Double)
    h1_actual: Mapped[float | None] = mapped_column(Double)
    fy_actual: Mapped[float | None] = mapped_column(Double)

    kpi: Mapped[AopKpi | None] = relationship()


class PotentialAnswer(Base):
    __tablename__ = "potential_answers"
    id: Mapped[int] = mapped_column(primary_key=True)
    sheet_id: Mapped[int] = mapped_column(ForeignKey("sheets.id"), index=True)
    phase: Mapped[str] = mapped_column(String(10))  # h1 / annual
    slot: Mapped[int] = mapped_column(Integer)  # 1..5
    question_id: Mapped[int | None] = mapped_column(ForeignKey("questions.id"))
    answer: Mapped[str] = mapped_column(Text, default="")
    self_rating: Mapped[int | None] = mapped_column(Integer)
    mgr_rating: Mapped[int | None] = mapped_column(Integer)
    weight: Mapped[float] = mapped_column(Double, default=20)

    question: Mapped[Question | None] = relationship()
    evidence: Mapped[list["Evidence"]] = relationship(cascade="all, delete-orphan")


class Evidence(Base):
    __tablename__ = "evidence"
    id: Mapped[int] = mapped_column(primary_key=True)
    answer_id: Mapped[int] = mapped_column(ForeignKey("potential_answers.id"), index=True)
    filename: Mapped[str] = mapped_column(String(255))
    stored_path: Mapped[str | None] = mapped_column(String(500))  # None for imported sample names
    size: Mapped[int] = mapped_column(Integer, default=0)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class History(Base):
    """Workflow trail: submitted / approved / discussion requested, per phase."""
    __tablename__ = "history"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    sheet_id: Mapped[int] = mapped_column(ForeignKey("sheets.id"), index=True)
    phase: Mapped[str] = mapped_column(String(10))
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(40))
    comment: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    actor: Mapped[User] = relationship()


class Message(Base):
    """In-app inbox. Real email delivery hooks in here later."""
    __tablename__ = "messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    to_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    sender: Mapped[str] = mapped_column(String(80))  # "HR Team" / "Workflow"
    subject: Mapped[str] = mapped_column(String(240))
    body: Mapped[str] = mapped_column(Text)
    link: Mapped[str] = mapped_column(String(200), default="")
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class AccountToken(Base):
    """One-time link for setting a password (invite) or resetting it. Only a SHA-256 of the token is stored."""
    __tablename__ = "account_tokens"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    purpose: Mapped[str] = mapped_column(String(10))  # invite / reset
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    used_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class AuditLog(Base):
    """Every data change of consequence: who changed what, when."""
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    entity: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[int | None] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(60))
    detail: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
