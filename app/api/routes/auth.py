from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import Config
from core.security import create_access_token
from models.database_models import User
from db.session import get_db
from models.pydantic_models import AuthResponse, GoogleLoginRequest, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/google", response_model=AuthResponse)
async def google_login(body: GoogleLoginRequest, db: AsyncSession = Depends(get_db)):
    try:
        info = await run_in_threadpool(
            id_token.verify_oauth2_token,
            body.id_token,
            google_requests.Request(),
            Config.GOOGLE_CLIENT_ID,
        )
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid Google token")

    if not info.get("email_verified"):
        raise HTTPException(status_code=400, detail="Google email is not verified")

    google_id = info["sub"]
    email = info["email"].lower()

    user = await db.scalar(select(User).where(User.google_id == google_id))

    if not user:
        user = await db.scalar(select(User).where(func.lower(User.email) == email))
        if user:
            user.google_id = google_id
            user.email_verified = True
        else:
            user = User(
                display_name=info.get("name") or email.split("@")[0],
                email=email,
                google_id=google_id,
                email_verified=True,
            )
            db.add(user)

    if not user.photo_url:
        user.photo_url = info.get("picture")
    user.last_login_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(user) 

    return AuthResponse(
        access_token=create_access_token(user.id, user.role),
        user=UserOut.model_validate(user),
    )
