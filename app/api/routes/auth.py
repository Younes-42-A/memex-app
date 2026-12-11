from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from api.deps import get_current_user
from core.config import Config
from core.mailer import send_reset_email
from core.security import (create_access_token, hash_password, hash_token,
                           new_reset_token, verify_password)
from db.session import get_db
from models.database_models import User
from models.pydantic_models import (AuthResponse, ChangePasswordRequest,
                                    ForgotPasswordRequest, GoogleLoginRequest,
                                    LoginRequest, Message, RegisterRequest,
                                    ResetPasswordRequest, SetPasswordRequest, UserOut)

router = APIRouter(prefix="/auth", tags=["auth"])

RESET_LINK_MINUTES = 60


def auth_response(user: User) -> AuthResponse:
    return AuthResponse(
        access_token=create_access_token(user.id, user.role),
        user=UserOut.model_validate(user),
    )


async def find_by_email(db: AsyncSession, email: str):
    return await db.scalar(select(User).where(func.lower(User.email) == email.lower()))


# ---------- register / login ----------
@router.post("/register", response_model=AuthResponse, status_code=201)
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)):
    if await find_by_email(db, body.email):
        raise HTTPException(409, "An account with this email already exists. "
                                 "Sign in with Google or reset your password.")
    user = User(
        display_name=body.display_name,
        email=body.email,
        password_hash=await run_in_threadpool(hash_password, body.password),
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:  # same email registered a split second ago
        await db.rollback()
        raise HTTPException(409, "An account with this email already exists.")
    await db.refresh(user)
    return auth_response(user)


@router.post("/login", response_model=AuthResponse)
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)):
    user = await find_by_email(db, body.email)
    # one message for unknown email, google-only account and wrong password
    ok = bool(
        user and user.password_hash
        and await run_in_threadpool(verify_password, user.password_hash, body.password)
    )
    if not ok:
        raise HTTPException(401, "Invalid email or password")

    user.last_login_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(user)
    return auth_response(user)


# ---------- continue with google ----------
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
        raise HTTPException(401, "Invalid Google token")

    if not info.get("email_verified"):
        raise HTTPException(400, "Google email is not verified")

    google_id = info["sub"]
    email = info["email"].lower()

    user = await db.scalar(select(User).where(User.google_id == google_id))
    if not user:
        # same email may already exist from a normal signup, link instead of duplicating
        user = await find_by_email(db, email)
        if user:
            if user.google_id:
                raise HTTPException(409, "This email is linked to another Google account")
            if not user.email_verified:
                # nobody proved they own this email before, so that password can't be trusted
                user.password_hash = None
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
    return auth_response(user)


# ---------- passwords (logged in) ----------
@router.post("/set-password", response_model=Message)
async def set_password(
    body: SetPasswordRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """For people who signed up with Google and want to log in with a password too."""
    if user.password_hash:
        raise HTTPException(400, "You already have a password. Use change-password.")
    user.password_hash = await run_in_threadpool(hash_password, body.new_password)
    await db.commit()
    return Message(message="Password set. You can now log in with your email and password.")


@router.post("/change-password", response_model=Message)
async def change_password(
    body: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not user.password_hash:
        raise HTTPException(400, "This account has no password yet. Use set-password.")
    if not await run_in_threadpool(verify_password, user.password_hash, body.current_password):
        raise HTTPException(400, "Current password is wrong")
    user.password_hash = await run_in_threadpool(hash_password, body.new_password)
    await db.commit()
    return Message(message="Password changed.")


# ---------- forgot / reset (by email) ----------
@router.post("/forgot-password", response_model=Message)
async def forgot_password(
    body: ForgotPasswordRequest,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    user = await find_by_email(db, body.email)
    if user:
        token, token_hash = new_reset_token()
        user.password_reset_token_hash = token_hash
        user.password_reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=RESET_LINK_MINUTES)
        await db.commit()
        link = f"{Config.WEBSITE_URL}/reset-password?token={token}"
        background.add_task(send_reset_email, user.email, user.display_name, link)
    # same answer whether the email exists or not
    return Message(message="If that email has an account, we sent a reset link.")


@router.post("/reset-password", response_model=Message)
async def reset_password(body: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    user = await db.scalar(
        select(User).where(
            User.password_reset_token_hash == hash_token(body.token),
            User.password_reset_expires_at > datetime.now(timezone.utc),
        )
    )
    if not user:
        raise HTTPException(400, "This reset link is invalid or has expired")

    user.password_hash = await run_in_threadpool(hash_password, body.new_password)
    user.password_reset_token_hash = None
    user.password_reset_expires_at = None
    user.email_verified = True  # they received the email, so the address is theirs
    await db.commit()
    return Message(message="Password changed. You can log in now.")
