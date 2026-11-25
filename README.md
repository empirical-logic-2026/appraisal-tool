# Sunrise Hospitals – Performance Management System

Goals tied to the Annual Operating Plan (AOP), half-year and annual reviews, a potential questionnaire, and a 25-box performance × potential grid that drives increment and bonus. Built from the client's wireframe (`Sunrise_PMS_App.html`) and Excel model (`Sunrise_PMS_Model.xlsx`).

## The cycle

| Stage | Employee | Approver (reporting manager; the Board for the CEO) |
|---|---|---|
| 1. Goal setting | Up to 6 goals with weights totalling 100%. Up to 2 KRAs per goal, each tied to one AOP KPI (targets pre-filled from the AOP) | Approve, or request a discussion with a comment |
| 2. Half-year review | Actuals as on 30 Sep, plus 5 of 10 potential questions with evidence, self-rating and weights | Adjust potential ratings, then approve or request a discussion. Actuals are cross-checked against the KPI owner's figure |
| 3. Annual review | Actuals as on 31 Mar (half-year values locked), plus potential questionnaire | Same as the half-year |

HR opens each stage, which messages every employee in the in-app inbox. The CEO and CHRO see the Organisation view and the Talent grid & rewards.

**Rules & setup** (HR can view; only the CHRO can edit): achievement cap, bonus threshold, target bonus % by level, name and increment % for all 25 grid boxes, and the question bank. Every view recalculates immediately and every change is written to the audit log. In demo mode the CHRO can also load a whole hospital from a workbook in the client's Excel layout. The file is test-loaded first and only replaces the live data if it loads cleanly.

## Scoring (matches the Excel model exactly)

- KPI achievement = actual ÷ target, or target ÷ actual when lower is better. Floored at 0, capped at 150%.
- Score = ROUND(Σ goal weight × KRA share × achievement), as a whole number.
- Rating: <50% = 1, 50–75% = 2, 75–100% = 3, 100–125% = 4, 125–150% = 5.
- Potential = ROUND(Σ weight × manager rating).
- Increment = CTC × increment % of the grid box. Bonus = CTC × level target bonus × MIN(score, 150)/100, and 0 below 50%.

The logic is in `backend/app/scoring.py` (mirrored in `frontend/src/scoring.js` for live previews). `tests/test_scoring_golden.py` checks every employee in the workbook against Excel's own calculated values.

## Stack

- **Backend:** Python 3.12, FastAPI, SQLAlchemy (SQLite for the demo; set `DATABASE_URL` for PostgreSQL), JWT auth, openpyxl.
- **Frontend:** React 18, Vite, Tailwind CSS 4. Uses the client's visual language and supports dark mode.
- **Data import:** `backend/app/importer.py` reads the client's workbook layout (employee master, levels, AOP library, goal sheet, potential, grid and rules).
- **Multi-organisation:** every record carries `org_id`.

## Run locally (Windows)

```powershell
# one-time setup
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
cd ..\frontend
npm install
npm run build

# reset to the client's sample data and start
cd ..
.\start-demo.ps1
```

Open http://localhost:8765. Sign in with any user from the list; the password is `demo`. The quick buttons cover the CEO, the CHRO (who is also HR), a manager, an executive and the Board. Set `DEMO_MODE=0` to hide the picker and the demo reset buttons.

For frontend work with hot reload: start the backend on 8765, then run `npm run dev` in `frontend/` and open http://localhost:5173.

## Tests

```powershell
cd backend
.\.venv\Scripts\python tests\test_scoring_golden.py   # engine vs the Excel model, 23 employees × 9 measures
.\.venv\Scripts\python tests\test_api_workflow.py     # full cycle, validation, permissions, exports
```

## Deploy (single server)

```bash
docker build -t sunrise-pms .
docker run -d -p 80:8765 -e SECRET_KEY=<long-random-string> -e DEMO_MODE=0 -v pms-data:/app/backend/data sunrise-pms
```

Put it behind the company domain with HTTPS (for example Nginx or Caddy with Let's Encrypt).

## Not built yet

SSO, real email (SMTP), editing the rating bands, incremental employee/AOP updates (today's upload replaces everything), an MIS feed for KPI actuals, PostgreSQL migrations, and multiple cycles side by side.
