from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from api.routes import auth, users
from core.config import Config
from models.database_models import User
from db.session import get_db
from docs_page import build_docs_page

app = FastAPI(title="Memex API", version="1.0.0", docs_url=None)
app.include_router(auth.router)
app.include_router(users.router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=Config.ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/docs", include_in_schema=False)
async def docs():
    return HTMLResponse(build_docs_page())


@app.get("/")
async def root():
    return {"status": "ok"}


@app.get("/health/db")
async def health_db(db: AsyncSession = Depends(get_db)):
    await db.execute(text("SELECT 1"))
    users_count = await db.scalar(select(func.count()).select_from(User))
    return {"database": "connected", "users": users_count}
