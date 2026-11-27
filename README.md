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

## Accounts and sign-in

There is no open self-registration. HR adds people on the **People** page, and each person sets their own password.

| Situation | What happens |
|---|---|
| **New joiner** | HR adds them (ID, email, department, level, designation, reporting manager; the CHRO sets CTC). The app creates a one-time **invite link** (72 h) for HR to send. The joiner opens it and sets a password, and immediately joins the current cycle; their manager is notified. |
| **Forgot password** | “Forgot password?” on the sign-in page notifies HR (without revealing whether the account exists). HR confirms it’s them and sends a one-time **reset link** (2 h). |
| **Change password** | Key icon in the header. All other sessions are signed out. |
| **Mover** | HR edits manager, department, level or designation. Pending approvals move to the new manager. Reporting loops are blocked. |
| **Leaver** | HR deactivates the account: sessions end at once, sign-in is refused, history is kept. Someone who still manages people can’t be deactivated until their team is moved. |

Password rules: at least 10 characters, letters and numbers, not the person’s name, ID or email, and not a common password. Five wrong attempts lock the account for 15 minutes; a reset link also unlocks it. Only hashes of passwords and links are stored.

**Demo vs production:** with `DEMO_MODE=1` the sample accounts share the password `demo` so the presentation works. With `DEMO_MODE=0` imported employees have **no password** until HR sends their invite, and the demo sign-in picker and reset buttons are hidden. Until email (SMTP) is connected, HR copies the links and sends them; SSO can replace passwords later.

## Scoring (matches the Excel model exactly)

- KPI achievement = actual ÷ target, or target ÷ actual when lower is better. Floored at 0, capped at 150%.
- Score = ROUND(Σ goal weight × KRA share × achievement), as a whole number.
- Rating: <50% = 1, 50–75% = 2, 75–100% = 3, 100–125% = 4, 125–150% = 5.
- Potential = ROUND(Σ weight × manager rating).
- Increment = CTC × increment % of the grid box. Bonus = CTC × level target bonus × MIN(score, 150)/100, and 0 below 50%.

The logic is in `backend/app/scoring.py` (mirrored in `frontend/src/scoring.js` for live previews). `tests/test_scoring_golden.py` checks every employee in the workbook against Excel's own calculated values.

## Stack

- **Backend:** Python 3.12, FastAPI, SQLAlchemy (SQLite for the demo; set `DATABASE_URL` for PostgreSQL), JWT auth, openpyxl.
- **Frontend:** React 18, Vite, Tailwind CSS 4. Uses the client’s visual language, with a System / Light / Dark theme menu (saved per device).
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

### Run for development (frontend + backend together)

From the project root in PowerShell:

```powershell
.\dev.ps1          # backend on :8765 (auto-reload) + frontend on :5173 (hot reload); opens http://localhost:5173
.\dev.ps1 -Seed    # same, after resetting the database to the client's sample data
.\dev.ps1 -Stop    # stop this project's servers, including leftover background workers
```

Each server opens in its own window. Close a window or press Ctrl+C in it to stop that server. If PowerShell blocks the script, run it once as `powershell -ExecutionPolicy Bypass -File .\dev.ps1`.

To start them by hand in two terminals:

```powershell
# terminal 1: backend
cd backend; .\.venv\Scripts\python -m uvicorn app.main:app --port 8765 --reload --reload-dir app
# terminal 2: frontend
cd frontend; npm run dev
```

Use **http://localhost:5173** while developing; it forwards `/api` calls to the backend. `start-demo.ps1` instead serves the *built* app from the backend alone on http://localhost:8765 (run `npm run build` first).

## Database: SQLite (default) or MySQL

With no settings, the app uses the SQLite file `backend/appraisal.db`. To use MySQL (8.0+):

1. In MySQL Workbench, as root:
   ```sql
   CREATE DATABASE sunrise_pms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'pms_app'@'localhost' IDENTIFIED BY '<strong password>';
   GRANT ALL PRIVILEGES ON sunrise_pms.* TO 'pms_app'@'localhost';
   FLUSH PRIVILEGES;
   ```
   Use letters, digits and `_ ! * -` in the password. Characters such as `@ : / # %` must be URL-encoded in the next step (`@` → `%40`).
2. Copy `backend/.env.example` to `backend/.env` (git ignores it) and set
   `DATABASE_URL=mysql+pymysql://pms_app:<password>@localhost:3306/sunrise_pms?charset=utf8mb4`
3. `.\.venv\Scripts\python seed.py` creates the tables and loads the sample. Then start the server.

Number columns are `DOUBLE`, not `FLOAT`, so money and achievement values keep full precision. Scores computed from MySQL are verified identical to the Excel model.

## Tests

```powershell
cd backend
.\.venv\Scripts\python tests\test_scoring_golden.py   # engine vs the Excel model, 23 employees × 9 measures
.\.venv\Scripts\python tests\test_api_workflow.py     # full cycle, validation, permissions, exports
.\.venv\Scripts\python tests\test_accounts.py         # joiners, invites, passwords, lockout, leavers
```

## Deploy (single server)

```bash
docker build -t sunrise-pms .
docker run -d -p 80:8765 -e SECRET_KEY=<long-random-string> -e DEMO_MODE=0 -v pms-data:/app/backend/data sunrise-pms
```

Put it behind the company domain with HTTPS (for example Nginx or Caddy with Let's Encrypt).

## Not built yet

SSO, real email (SMTP), editing the rating bands, incremental employee/AOP updates (today's upload replaces everything), an MIS feed for KPI actuals, PostgreSQL migrations, and multiple cycles side by side.
