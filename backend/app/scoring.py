"""Scoring engine — a line-by-line port of the client's Excel model (Sunrise_PMS_Model.xlsx).

KPI achievement   Higher is better: actual / target. Lower is better: target / actual
                  (actual <= 0 earns the cap). Floored at 0, capped at rules.cap (150%).
KPI weight        goal weight % × KRA share % / 100
Score             ROUND(Σ KPI weight × achievement), whole number, half rounds up
Rating            bands: <50 → 1, 50–75 → 2, 75–100 → 3, 100–125 → 4, ≥125 → 5
Potential         ROUND(Σ weight × rating / 100) over exactly 5 answers with weights = 100
Increment         CTC × increment % of the performance-potential grid box
Bonus             CTC × level target bonus × MIN(score, 150) / 100; 0 below rules.bonus_min
"""
import math
from dataclasses import dataclass

DEFAULT_RULES = {
    "cap": 1.5,
    "bonus_min": 50,
    "bands": [  # lower bound (inclusive), label, rating
        [0, "Below 50%", 1],
        [50, "50–75%", 2],
        [75, "75–100%", 3],
        [100, "100–125%", 4],
        [125, "125–150%", 5],
    ],
    "max_goals": 6,
    "max_kras": 2,
}


def round_half_up(x: float) -> int:
    """Excel ROUND(x, 0) for positive numbers (Python's round() is banker's rounding)."""
    return math.floor(x + 0.5 + 1e-9)


def achievement(actual, target, direction: str, cap: float = 1.5) -> float | None:
    if actual is None or target in (None, 0):
        return None
    a, t = float(actual), float(target)
    if direction == "Higher":
        v = a / t
    else:
        v = cap if a <= 0 else t / a
    return max(0.0, min(cap, v))


def kra_weight(goal_weight: float, share: float) -> float:
    """KPI weight as % of the whole sheet."""
    return (goal_weight or 0) * (share or 0) / 100


def _target_actual(kra, phase: str):
    if phase == "h1":
        return kra.h1_actual, kra.h1_target
    return kra.fy_actual, kra.fy_target


def kra_achievement(kra, phase: str, cap: float = 1.5) -> float | None:
    if kra.kpi is None:
        return None
    actual, target = _target_actual(kra, phase)
    return achievement(actual, target, kra.kpi.direction, cap)


@dataclass
class Score:
    raw: float       # unrounded weighted achievement in %
    value: int       # whole-number score
    complete: bool   # every KRA has an actual


def sheet_score(sheet, phase: str, rules: dict | None = None) -> Score | None:
    """phase: 'h1' or 'annual'. None when nothing has been entered."""
    cap = (rules or DEFAULT_RULES)["cap"]
    total, complete, any_value = 0.0, True, False
    for g in sheet.goals:
        for k in g.kras:
            a = kra_achievement(k, phase, cap)
            if a is None:
                complete = False
            else:
                any_value = True
                total += kra_weight(g.weight, k.share) * a
    if not sheet.goals or not any_value:
        return None
    return Score(raw=total, value=round_half_up(total), complete=complete)


def final_score(sheet, phase: str, rules: dict | None = None) -> int | None:
    s = sheet_score(sheet, phase, rules)
    return s.value if s and s.complete else None


def goal_achievement(goal, phase: str, cap: float = 1.5) -> float | None:
    """Goal-level achievement in %, or None if any KRA is missing an actual."""
    total = 0.0
    for k in goal.kras:
        a = kra_achievement(k, phase, cap)
        if a is None:
            return None
        total += (k.share or 0) * a
    return total


def band_for(score: float | None, rules: dict | None = None):
    if score is None:
        return None
    bands = (rules or DEFAULT_RULES)["bands"]
    chosen = bands[0]
    for b in bands:
        if score >= b[0]:
            chosen = b
    return {"label": chosen[1], "rating": chosen[2]}


def rating_for(score: float | None, rules: dict | None = None) -> int | None:
    b = band_for(score, rules)
    return b["rating"] if b else None


def potential_rating(answers, who: str = "mgr") -> int | None:
    """who='self' uses self ratings; 'mgr' uses manager rating, falling back to self."""
    if len(answers) != 5:
        return None
    w_total, s = 0.0, 0.0
    for x in answers:
        r = x.self_rating if who == "self" else (x.mgr_rating if x.mgr_rating is not None else x.self_rating)
        if not r or x.question_id is None:
            return None
        w_total += x.weight or 0
        s += (x.weight or 0) * r
    if abs(w_total - 100) > 0.001:
        return None
    return round_half_up(s / 100)


def answers_for(sheet, phase: str):
    return [x for x in sheet.potential if x.phase == phase]


def talent(sheet, grid: dict, rules: dict | None = None) -> dict:
    """grid: {(perf, pot): GridBox}. Placement uses the annual score and manager-agreed annual potential."""
    rules = rules or DEFAULT_RULES
    emp = sheet.employee
    s = final_score(sheet, "annual", rules)
    perf = rating_for(s, rules)
    pot = potential_rating(answers_for(sheet, "annual"), "mgr")
    out = {"score": s, "perf": perf, "pot": pot, "placed": False}
    if s is None or pot is None:
        return out
    box = grid.get((perf, pot))
    inc = box.increment if box else 0.0
    tb = emp.level.target_bonus if emp.level else 0.0
    bonus = 0.0 if s < rules["bonus_min"] else emp.ctc * tb * min(s, rules["cap"] * 100) / 100
    out.update({
        "placed": True,
        "box": box.name if box else None,
        "key": f"{perf}-{pot}",
        "increment_pct": inc,
        "increment_amt": emp.ctc * inc,
        "new_ctc": emp.ctc * (1 + inc),
        "target_bonus": tb,
        "bonus_factor": 0 if s < rules["bonus_min"] else min(s, rules["cap"] * 100) / 100,
        "bonus": bonus,
    })
    return out
