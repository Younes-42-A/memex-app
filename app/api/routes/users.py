from fastapi import APIRouter, Depends

from api.deps import get_current_user
from models.database_models import User
from models.pydantic_models import UserOut

router = APIRouter(prefix="/api", tags=["users"])


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)):
    return user
