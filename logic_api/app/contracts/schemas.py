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

