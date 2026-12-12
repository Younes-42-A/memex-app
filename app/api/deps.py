import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import Config
from db.session import get_db
from models.database_models import User
from models.pydantic_models import Detail

NOT_LOGGED_IN = "Missing, invalid or expired access token"


def error_responses(errors: dict[int, str]) -> dict:
    """Shows the error codes (and what they mean) in swagger for the frontend dev."""
    return {code: {"model": Detail, "description": text} for code, text in errors.items()}


# auto_error=False so a missing token gives 401 (not 403)
bearer = HTTPBearer(auto_error=False)


async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: AsyncSession = Depends(get_db),
) -> User:
    if not creds:
        raise HTTPException(status_code=401, detail="Not logged in")
    try:
        payload = jwt.decode(creds.credentials, Config.SECRET_KEY, algorithms=[Config.ALGORITHM])
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user
