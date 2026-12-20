import asyncio
import os
import re
import time
from dataclasses import dataclass
from typing import Literal, Optional

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title=" Logic API (Stage 1)", version="0.1.0")

# Adjust origins to match the frontend teammate's dev/prod URLs
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_credentials=True,
    allow_methods=["POST", "GET", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-User-Id"],
)

Tier = Literal["fast", "balanced", "deep"]


# --- Contract Schemas ---
class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class AskRequest(BaseModel):
    question: str = Field(
    min_length=1,
    max_length=8000,
    description="User's question or learning request"
    )
    session_id: str = Field(min_length=1, max_length=128)
    context_summary: str = Field(default="", max_length=2000)
    recent_messages: list[ChatTurn] = Field(default_factory=list, max_length=6)
    want_svg: bool = False
    client_credits_hint: int = Field(default=100, ge=0)


class RoutingMeta(BaseModel):
    score: int
    tier: Tier
    provider: str
    model: str
    fallback_used: bool
    attempts: int


class AskResponse(BaseModel):
    answer: str
    example: str
    quiz: str
    svg: Optional[str] = None
    routing: RoutingMeta
    credits_charged: int
    credits_left: int


# --- Provider Config ---
@dataclass(frozen=True)
class ProviderTarget:
    provider: str
    model: str
    credit_cost: int
    timeout_s: float


TIER_CHAINS: dict[Tier, list[ProviderTarget]] = {
    "fast": [
        ProviderTarget("groq", "llama-3.1-8b-instant", credit_cost=1, timeout_s=8.0),
        ProviderTarget("gemini", "gemini-flash-lite", credit_cost=1, timeout_s=10.0),
    ],
    "balanced": [
        ProviderTarget("gemini", "gemini-flash", credit_cost=3, timeout_s=14.0),
        ProviderTarget("groq", "llama-3.3-70b-versatile", credit_cost=3, timeout_s=14.0),
    ],
    "deep": [
        ProviderTarget("gemini", "gemini-pro", credit_cost=8, timeout_s=22.0),
        ProviderTarget("groq", "llama-3.3-70b-versatile", credit_cost=6, timeout_s=18.0),
    ],
}


# --- 1. Deterministic Scoring (0 API calls) ---
DEEP_KEYWORDS = (
    "prove", "derive", "compare in depth", "trade-off", "architecture",
    "debug", "optimize", "multi-step", "analyze critically",
)
BALANCED_KEYWORDS = (
    "explain", "summarize", "compare", "how does", "example", "diagram",
    "flowchart", "اشرح", "لخّص", "قارن",
)


def score_question(req: AskRequest) -> tuple[int, Tier]:
    q = req.question.lower()
    score = 0

    # Length & context signals
    total_chars = len(req.question) + len(req.context_summary)
    if total_chars > 500:
        score += 2
    elif total_chars > 180:
        score += 1

    if len(req.recent_messages) >= 4:
        score += 1

    if req.want_svg:
        score += 2

    if any(kw in q for kw in BALANCED_KEYWORDS):
        score += 2

    if any(kw in q for kw in DEEP_KEYWORDS):
        score += 4

    if score <= 2:
        return score, "fast"
    if score <= 5:
        return score, "balanced"
    return score, "deep"


# --- 2. SVG Structural Guard (Sanitize XSS in frontend with DOMPurify) ---
def guard_svg(raw_svg: Optional[str]) -> Optional[str]:
    if not raw_svg:
        return None
    cleaned = raw_svg.strip()
    if not cleaned.startswith("<svg") or not cleaned.endswith("</svg>"):
        return None
    if re.search(r"<\s*script|on\w+\s*=|javascript:", cleaned, re.IGNORECASE):
        return None
    return cleaned


# --- 3. Provider Adapter (Replace mocks with real HTTP calls) ---
class ProviderError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


async def call_provider(target: ProviderTarget, req: AskRequest) -> dict:
    # Simulate transient 429/timeout for testing fallback behavior
    if os.getenv("MOCK_FAIL_PRIMARY") == "1" and target.provider == "groq" and target.tier_check if False else False:
        raise ProviderError(429, "Rate limited")

    async with httpx.AsyncClient(timeout=target.timeout_s) as client:
        _ = client  # Keep client wired for real Gemini/Groq REST calls
        await asyncio.sleep(0.05)

    if "force_429" in req.question.lower() and target.provider in ("groq", "gemini"):
        if target.model != "llama-3.3-70b-versatile":
            raise ProviderError(429, f"{target.provider} simulated 429")

    svg_payload = (
        '<svg viewBox="0 0 240 80" xmlns="http://www.w3.org/2000/svg">'
        '<rect x="10" y="15" width="90" height="50" rx="6" fill="#e2e8f0"/>'
        '<text x="55" y="45" text-anchor="middle" font-size="12">Input</text>'
        '<line x1="100" y1="40" x2="140" y2="40" stroke="#0f172a" stroke-width="2"/>'
        '<rect x="140" y="15" width="90" height="50" rx="6" fill="#cbd5e1"/>'
        '<text x="185" y="45" text-anchor="middle" font-size="12">Output</text>'
        "</svg>"
        if req.want_svg
        else None
    )

    return {
        "answer": f"[{target.provider}/{target.model}] Concise answer for: {req.question}",
        "example": "Concrete example grounded in your session context.",
        "quiz": "Quick check: state the main invariant in one sentence.",
        "svg": guard_svg(svg_payload),
    }


# --- 4. Router + Retry + Fallback ---
@app.get("/health")
async def health():
    return {"status": "ok", "ts": int(time.time())}


@app.post("/ask", response_model=AskResponse)
async def ask(req: AskRequest):
    score, tier = score_question(req)
    chain = TIER_CHAINS[tier]

    attempts = 0
    last_status = 503
    last_message = "All providers unavailable"

    for idx, target in enumerate(chain):
        # 1 quick retry for transient 5xx/timeouts before moving to next provider
        for retry in range(2):
            attempts += 1
            try:
                payload = await call_provider(target, req)
                cost = target.credit_cost + (1 if payload["svg"] else 0)
                credits_left = max(0, req.client_credits_hint - cost)

                return AskResponse(
                    answer=payload["answer"],
                    example=payload["example"],
                    quiz=payload["quiz"],
                    svg=payload["svg"],
                    routing=RoutingMeta(
                        score=score,
                        tier=tier,
                        provider=target.provider,
                        model=target.model,
                        fallback_used=(idx > 0),
                        attempts=attempts,
                    ),
                    credits_charged=cost,
                    credits_left=credits_left,
                )
            except httpx.TimeoutException:
                last_status = 504
                last_message = f"{target.provider} timed out"
                if retry == 0:
                    await asyncio.sleep(0.25)
            except ProviderError as exc:
                last_status = exc.status_code
                last_message = str(exc)
                if exc.status_code == 429:
                    break  # Fail over immediately instead of burning retry budget on rate limit
                if retry == 0:
                    await asyncio.sleep(0.25)

    raise HTTPException(
        status_code=429 if last_status == 429 else 503,
        detail={
            "error": {
                "code": "ALL_PROVIDERS_EXHAUSTED",
                "message": last_message,
                "retry_after_seconds": 30,
            }
        },
    )