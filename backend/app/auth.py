"""Authentication: password hashing, password policy, one-time account links, JWT sessions, lockout."""
import hashlib
import hmac
import os
import re
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import get_db
from .models import AccountToken, User

SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-change-me")
TOKEN_HOURS = 12
INVITE_HOURS = 72
RESET_HOURS = 2
MAX_FAILED_LOGINS = 5
LOCK_MINUTES = 15
NO_PASSWORD = "!"  # stored hash for accounts that haven't set a password yet; never matches anything

bearer = HTTPBearer(auto_error=False)

COMMON_PASSWORDS = {
    "password", "password1", "password123", "123456789", "1234567890", "qwerty123", "qwertyuiop", "welcome123",
    "letmein123", "admin12345", "iloveyou12", "hospital123", "sunrise123", "changeme123", "abc1234567", "demo",
}


# ------------------------------------------------------------------ passwords
def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    if not stored or "$" not in stored:
        return False
    salt, digest = stored.split("$", 1)
    check = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()
    return hmac.compare_digest(check, digest)


def has_password(user: User) -> bool:
    return bool(user.password_hash) and user.password_hash != NO_PASSWORD


def password_problems(password: str, user: User | None = None) -> list[str]:
    """Plain-language list of what's wrong with a proposed password (empty list = acceptable)."""
    p = password or ""
    out = []
    if len(p) < 10:
        out.append("Use at least 10 characters.")
    if not re.search(r"[A-Za-z]", p) or not re.search(r"\d", p):
        out.append("Include both letters and numbers.")
    if p.lower() in COMMON_PASSWORDS:
        out.append("That password is too common.")
    if user is not None:
        low = p.lower()
        parts = [user.code.lower(), user.email.split("@")[0].lower()] + [w.lower() for w in user.name.replace("Dr. ", "").split() if len(w) >= 3]
        if any(x and x in low for x in parts):
            out.append("Don’t use your name, employee ID or email in the password.")
    return out


# ------------------------------------------------------------------ one-time links (invite / reset)
def _digest(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def issue_account_token(db: Session, user: User, purpose: str) -> str:
    """Creates a one-time link token. Only its hash is stored; earlier unused tokens are revoked."""
    now = datetime.utcnow()
    for t in db.scalars(select(AccountToken).where(AccountToken.user_id == user.id, AccountToken.used_at.is_(None))).all():
        t.used_at = now  # revoke
    raw = secrets.token_urlsafe(32)
    hours = INVITE_HOURS if purpose == "invite" else RESET_HOURS
    db.add(AccountToken(user_id=user.id, purpose=purpose, token_hash=_digest(raw), expires_at=now + timedelta(hours=hours)))
    return raw


def find_account_token(db: Session, raw: str) -> AccountToken:
    t = db.scalar(select(AccountToken).where(AccountToken.token_hash == _digest(raw or "")))
    if t is None or t.used_at is not None:
        raise HTTPException(410, "This link has already been used or replaced. Ask HR for a new one.")
    if t.expires_at < datetime.utcnow():
        raise HTTPException(410, "This link has expired. Ask HR for a new one.")
    return t


# ------------------------------------------------------------------ sessions
def create_token(user: User) -> str:
    payload = {
        "sub": str(user.id),
        "org": user.org_id,
        "code": user.code,          # a reloaded dataset can't map a token to someone else
        "ver": user.token_version,  # bumped on password change / deactivation, which ends old sessions
        "exp": datetime.now(timezone.utc) + timedelta(hours=TOKEN_HOURS),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm="HS256")


def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    try:
        payload = jwt.decode(creds.credentials, SECRET_KEY, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session")
    user = db.get(User, int(payload["sub"]))
    if (user is None or user.code != payload.get("code") or user.org_id != payload.get("org")
            or user.token_version != payload.get("ver") or not user.is_active):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session has expired. Please sign in again.")
    return user


def check_login(db: Session, user: User | None, password: str) -> User:
    """Validates a sign-in attempt with lockout. Raises with a message that doesn't reveal which part was wrong."""
    generic = HTTPException(401, "Incorrect user or password")
    if user is None:
        raise generic
    now = datetime.utcnow()
    if user.locked_until and user.locked_until > now:
        mins = max(1, int((user.locked_until - now).total_seconds() // 60) + 1)
        raise HTTPException(423, f"Too many failed attempts. Try again in {mins} minute{'' if mins == 1 else 's'}, or use “Forgot password”.")
    if not user.is_active:
        raise HTTPException(403, "This account has been deactivated. Contact HR if you think this is a mistake.")
    if not has_password(user):
        raise HTTPException(403, "Your account isn’t activated yet. Open the invite link HR sent you to set your password.")
    if not verify_password(password, user.password_hash):
        user.failed_logins = (user.failed_logins or 0) + 1
        if user.failed_logins >= MAX_FAILED_LOGINS:
            user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
            user.failed_logins = 0
            db.commit()
            raise HTTPException(423, f"Too many failed attempts. Your account is locked for {LOCK_MINUTES} minutes.")
        db.commit()
        raise generic
    user.failed_logins = 0
    user.locked_until = None
    user.last_login_at = now
    db.commit()
    return user


def require_hr(user: User = Depends(current_user)) -> User:
    if not user.is_hr:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only HR can open this page")
    return user


def require_talent(user: User = Depends(current_user)) -> User:
    if not user.can_view_talent:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the CEO and CHRO can open this page")
    return user
