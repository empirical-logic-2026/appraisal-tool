"""Reset the database and load the client's sample cycle from the Excel model.

Run:  .venv\\Scripts\\python seed.py            (sample FY 2025-26 data)
Every account's password is: demo
"""
import os
import sys
from pathlib import Path

from app.db import Base, SessionLocal, engine
from app.importer import import_workbook
from app.models import User

WORKBOOK = os.getenv("PMS_WORKBOOK", str(Path(__file__).resolve().parents[1] / "Sunrise_PMS_Model.xlsx"))


def seed(quiet: bool = False):
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    db = SessionLocal()
    demo = os.getenv("DEMO_MODE", "1") == "1"
    org = import_workbook(db, WORKBOOK, org_name="Sunrise Hospitals", org_code="SUNRISE", email_domain="sunrise.demo",
                          password="demo" if demo else None)
    db.commit()
    if not quiet:
        n = db.query(User).filter(User.org_id == org.id, User.kind == "EMPLOYEE").count()
        print(f"Loaded {org.name}: {n} employees from {Path(WORKBOOK).name}. "
              + ("Demo mode: every sample account uses the password demo" if demo else "Production mode: no passwords set; HR must send invites"))
    db.close()


if __name__ == "__main__":
    seed(quiet="-q" in sys.argv)
