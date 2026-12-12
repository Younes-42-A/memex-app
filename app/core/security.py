import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from core.config import Config

ph = PasswordHasher()


def create_access_token(user_id: int, role: str) -> str:
    payload = {
        "sub": str(user_id),
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=Config.ACCESS_TOKEN_MINUTES),
    }
    return jwt.encode(payload, Config.SECRET_KEY, algorithm=Config.ALGORITHM)


def hash_password(password: str) -> str:
    return ph.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return ph.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_reset_token() -> tuple[str, str]:
    """(token that goes in the email link, hash that we keep in the db)"""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def new_refresh_token() -> tuple[str, str]:
    """(token for the cookie, hash that we keep in the db)"""
    token = secrets.token_urlsafe(48)
    return token, hash_token(token)
