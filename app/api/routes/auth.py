import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from api.deps import NOT_LOGGED_IN, error_responses, get_current_user
from core.config import Config
from core.mailer import send_reset_email
from core.security import (create_access_token, hash_password, hash_token,
                           new_refresh_token, new_reset_token, verify_password)
from db.session import get_db
from models.database_models import RefreshToken, User
from models.pydantic_models import (AuthResponse, ChangePasswordRequest,
                                    ForgotPasswordRequest, GoogleLoginRequest,
                                    LoginRequest, Message, RegisterRequest,
                                    ResetPasswordRequest, SetPasswordRequest,
                                    TokenResponse, UserOut)

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE_NAME = "refresh_token"
COOKIE_PATH = f"{Config.API_PREFIX}/auth"  # browser only sends the cookie to these routes
RESET_LINK_MINUTES = 60


def now() -> datetime:
    return datetime.now(timezone.utc)


# ---------- helpers ----------
async def find_by_email(db: AsyncSession, email: str):
    return await db.scalar(select(User).where(func.lower(User.email) == email.lower()))


def set_refresh_cookie(response: Response, token: str):
    response.set_cookie(
        COOKIE_NAME, token,
        max_age=Config.REFRESH_TOKEN_DAYS * 86400,
        httponly=True,  # javascript can't read it
        secure=Config.COOKIE_SECURE,
        samesite=Config.COOKIE_SAMESITE,
        path=COOKIE_PATH,
    )


def clear_refresh_cookie(response: Response):
    response.delete_cookie(COOKIE_NAME, path=COOKIE_PATH, httponly=True,
                           secure=Config.COOKIE_SECURE, samesite=Config.COOKIE_SAMESITE)


def check_origin(request: Request):
    """The cookie is cross-site, so only our own frontends may call refresh/logout."""
    origin = request.headers.get("origin")
    same_site = origin and urlparse(origin).netloc == request.headers.get("host")
    if origin and not same_site and origin not in Config.ALLOWED_ORIGINS:
        raise HTTPException(403, "Origin not allowed")


async def start_session(db: AsyncSession, user: User, request: Request,
                        response: Response, family_id: uuid.UUID | None = None) -> str:
    """Saves a new refresh token, puts it in the cookie, returns the access token."""
    token, token_hash = new_refresh_token()
    db.add(RefreshToken(
        user_id=user.id,
        token_hash=token_hash,
        family_id=family_id or uuid.uuid4(),
        expires_at=now() + timedelta(days=Config.REFRESH_TOKEN_DAYS),
        user_agent=(request.headers.get("user-agent") or "")[:255],
    ))
    await db.commit()
    set_refresh_cookie(response, token)
    return create_access_token(user.id, user.role)


async def login_response(db, user: User, request, response) -> AuthResponse:
    access = await start_session(db, user, request, response)
    return AuthResponse(access_token=access, user=UserOut.model_validate(user))


async def revoke_sessions(db: AsyncSession, user_id: int, keep_hash: str | None = None):
    query = update(RefreshToken).where(RefreshToken.user_id == user_id,
                                       RefreshToken.revoked_at.is_(None))
    if keep_hash:
        query = query.where(RefreshToken.token_hash != keep_hash)
    await db.execute(query.values(revoked_at=now()))


# ---------- register / login ----------
@router.post("/register", response_model=AuthResponse, status_code=201,
             responses=error_responses({409: "Email already registered"}))
async def register(body: RegisterRequest, request: Request, response: Response,
                   db: AsyncSession = Depends(get_db)):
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
    return await login_response(db, user, request, response)


@router.post("/login", response_model=AuthResponse,
             responses=error_responses({401: "Invalid email or password"}))
async def login(body: LoginRequest, request: Request, response: Response,
                db: AsyncSession = Depends(get_db)):
    user = await find_by_email(db, body.email)
    # one message for unknown email, google-only account and wrong password
    ok = bool(
        user and user.password_hash
        and await run_in_threadpool(verify_password, user.password_hash, body.password)
    )
    if not ok:
        raise HTTPException(401, "Invalid email or password")

    user.last_login_at = now()
    await db.commit()
    await db.refresh(user)
    return await login_response(db, user, request, response)


# ---------- continue with google ----------
@router.post("/google", response_model=AuthResponse,
             responses=error_responses({
                 400: "Google email is not verified",
                 401: "Invalid Google token",
                 409: "Email is linked to another Google account"}))
async def google_login(body: GoogleLoginRequest, request: Request, response: Response,
                       db: AsyncSession = Depends(get_db)):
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
    user.last_login_at = now()

    await db.commit()
    await db.refresh(user)
    return await login_response(db, user, request, response)


# ---------- keep the user logged in ----------
@router.post("/refresh", response_model=TokenResponse,
             responses=error_responses({
                 401: "Refresh cookie missing, expired, revoked or already used",
                 403: "Origin not allowed"}))
async def refresh(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    """No body. The browser sends the refresh cookie by itself (fetch with credentials: 'include')."""
    check_origin(request)
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(401, "No refresh cookie")

    row = await db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(token)))
    if not row or row.expires_at <= now():
        raise HTTPException(401, "Session expired, please log in again")

    if row.revoked_at:
        # an old token came back: it was probably copied, so close the whole login
        await db.execute(update(RefreshToken)
                         .where(RefreshToken.family_id == row.family_id,
                                RefreshToken.revoked_at.is_(None))
                         .values(revoked_at=now()))
        await db.commit()
        raise HTTPException(401, "Session expired, please log in again")

    user = await db.get(User, row.user_id)
    row.revoked_at = now()  # each token works once, then we hand out a new one
    access = await start_session(db, user, request, response, family_id=row.family_id)
    return TokenResponse(access_token=access)


@router.post("/logout", status_code=204,
             responses=error_responses({403: "Origin not allowed"}))
async def logout(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    """Always succeeds, even if there was no cookie."""
    check_origin(request)
    token = request.cookies.get(COOKIE_NAME)
    if token:
        row = await db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(token)))
        if row and not row.revoked_at:
            row.revoked_at = now()
            await db.commit()
    clear_refresh_cookie(response)


# ---------- passwords (logged in) ----------
@router.post("/set-password", response_model=Message,
             responses=error_responses({400: "Account already has a password", 401: NOT_LOGGED_IN}))
async def set_password(body: SetPasswordRequest, user: User = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)):
    """For people who signed up with Google and want to log in with a password too."""
    if user.password_hash:
        raise HTTPException(400, "You already have a password. Use change-password.")
    user.password_hash = await run_in_threadpool(hash_password, body.new_password)
    await db.commit()
    return Message(message="Password set. You can now log in with your email and password.")


@router.post("/change-password", response_model=Message,
             responses=error_responses({
                 400: "Wrong current password, or the account has no password yet",
                 401: NOT_LOGGED_IN}))
async def change_password(body: ChangePasswordRequest, request: Request,
                          user: User = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)):
    if not user.password_hash:
        raise HTTPException(400, "This account has no password yet. Use set-password.")
    if not await run_in_threadpool(verify_password, user.password_hash, body.current_password):
        raise HTTPException(400, "Current password is wrong")
    user.password_hash = await run_in_threadpool(hash_password, body.new_password)

    # log out every other device, keep this one
    current = request.cookies.get(COOKIE_NAME)
    await revoke_sessions(db, user.id, keep_hash=hash_token(current) if current else None)
    await db.commit()
    return Message(message="Password changed.")


# ---------- forgot / reset (by email) ----------
@router.post("/forgot-password", response_model=Message)
async def forgot_password(body: ForgotPasswordRequest, background: BackgroundTasks,
                          db: AsyncSession = Depends(get_db)):
    user = await find_by_email(db, body.email)
    if user:
        token, token_hash = new_reset_token()
        user.password_reset_token_hash = token_hash
        user.password_reset_expires_at = now() + timedelta(minutes=RESET_LINK_MINUTES)
        await db.commit()
        link = f"{Config.WEBSITE_URL}/reset-password?token={token}"
        background.add_task(send_reset_email, user.email, user.display_name, link)
    # same answer whether the email exists or not
    return Message(message="If that email has an account, we sent a reset link.")


@router.post("/reset-password", response_model=Message,
             responses=error_responses({400: "Reset link is invalid or has expired"}))
async def reset_password(body: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    user = await db.scalar(
        select(User).where(
            User.password_reset_token_hash == hash_token(body.token),
            User.password_reset_expires_at > now(),
        )
    )
    if not user:
        raise HTTPException(400, "This reset link is invalid or has expired")

    user.password_hash = await run_in_threadpool(hash_password, body.new_password)
    user.password_reset_token_hash = None
    user.password_reset_expires_at = None
    user.email_verified = True  # they received the email, so the address is theirs
    await revoke_sessions(db, user.id)  # log out everywhere
    await db.commit()
    return Message(message="Password changed. You can log in now.")
