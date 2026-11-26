import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

# Private settings (database password, SECRET_KEY) live in backend/.env, which git ignores.
# Real environment variables win over the file.
load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)

# Default: SQLite file for the demo. For MySQL set, in backend/.env:
#   DATABASE_URL=mysql+pymysql://pms_app:<password>@localhost:3306/sunrise_pms?charset=utf8mb4
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./appraisal.db")
IS_SQLITE = DATABASE_URL.startswith("sqlite")

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if IS_SQLITE else {},
    # server databases drop idle connections; check before use and recycle hourly
    **({} if IS_SQLITE else {"pool_pre_ping": True, "pool_recycle": 3600}),
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
