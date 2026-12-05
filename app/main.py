from fastapi import Depends, FastAPI
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from models.database_models import User
from db.session import get_db
from models.pydantic_models import UserOut

app = FastAPI(
    title="Memex API",
    description="Backend for the Memex study platform",
    version="1.0.0",
)


@app.get("/")
async def root():
    return {"status": "ok"}


@app.get("/health/db")
async def health_db(db: AsyncSession = Depends(get_db)):
    await db.execute(text("SELECT 1"))
 
    users = await db.scalar(select(func.count()).select_from(User))
    return {"database": "connected", "users": users}



@app.get("/users", response_model=list[UserOut])
async def list_users(db: AsyncSession = Depends(get_db)):
    result = await db.scalars(select(User).order_by(User.id))
    return result.all()