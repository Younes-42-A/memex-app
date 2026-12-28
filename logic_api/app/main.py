import os
from time import time

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from logic_api.app.contracts.schemas import AskRequest, AskResponse
from logic_api.app.providers.router import Router, RouterError
from dotenv import load_dotenv

load_dotenv()
app = FastAPI(title=" Logic API (Stage 1)", version="0.1.0")
app.add_middleware(
        CORSMiddleware,
        allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
        allow_credentials=True,
        allow_methods=["POST", "GET", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-User-Id"],
        )

router = Router()
@app.get("/health")
async def health():
    return {"status": "ok", "ts": int(time())}
@app.post("/ask", response_model=AskResponse)
async def ask(req: AskRequest):
    try:
        return await router.execute(req)
    except RouterError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={
                "error": {
                    "code": "ALL_PROVIDERS_EXHAUSTED",
                    "message": str(exc),
                    "retry_after_seconds": 30,
                }
            },
        ) from exc