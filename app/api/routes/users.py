from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.deps import NOT_LOGGED_IN, error_responses, get_current_user
from db.session import get_db
from models.database_models import Course, User
from models.pydantic_models import UserOut, UserUpdate

router = APIRouter(tags=["users"])


@router.get("/me", response_model=UserOut, responses=error_responses({401: NOT_LOGGED_IN}))
async def me(user: User = Depends(get_current_user)):
    return user


@router.patch("/me", response_model=UserOut,
              responses=error_responses({400: "default course is not yours", 401: NOT_LOGGED_IN}))
async def update_me(
    body: UserUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    for field, value in body.model_dump(exclude_unset=True).items():
        # most columns can't be empty, so a null for them is ignored
        if value is None and field not in ("photo_url", "default_course_id"):
            continue
        if field == "default_course_id" and value is not None:
            owns = await db.scalar(
                select(Course.id).where(Course.id == value, Course.user_id == user.id)
            )
            if not owns:
                raise HTTPException(status_code=400, detail="That course is not yours")
        setattr(user, field, value)

    await db.commit()
    await db.refresh(user)
    return user
