from datetime import datetime, timedelta, timezone

import jwt

from core.config import Config


def create_access_token(user_id: int, role: str) -> str:
    payload = {
        "sub": str(user_id),
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=Config.ACCESS_TOKEN_MINUTES),
    }
    return jwt.encode(payload, Config.SECRET_KEY, algorithm=Config.ALGORITHM)
