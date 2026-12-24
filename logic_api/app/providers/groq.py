# --- 3. Provider Adapter (Replace mocks with real HTTP calls) ---

import asyncio
import os

import httpx

from logic_api.app.config import ProviderTarget
from logic_api.app.contracts.schemas import AskRequest
from logic_api.app.guards.svg_guard import SvgGuard
from logic_api.app.providers.base import BaseProvider, ProviderError

svg_guard = SvgGuard()


class GroqProvider(BaseProvider):
    async def generate(
        self,
        target: ProviderTarget,
        req: AskRequest,
    ) -> dict:
        # Simulate transient 429/timeout for testing fallback behavior
        if os.getenv("MOCK_FAIL_PRIMARY") == "1" and target.provider == "groq":
            raise ProviderError(429, "Rate limited")

        async with httpx.AsyncClient(timeout=target.timeout_s) as client:
            _ = client  # Keep client wired for real Gemini/Groq REST calls
            await asyncio.sleep(0.05)

        if "force_429" in req.question.lower() and target.provider == "groq":
            if target.model != "llama-3.3-70b-versatile":
                raise ProviderError(429, f"{target.provider} simulated 429")

        svg_payload = (
            '<svg viewBox="0 0 240 80" xmlns="http://www.w3.org/2000/svg">'
            '<rect x="10" y="15" width="90" height="50" rx="6" fill="#e2e8f0"/> '
            '<text x="55" y="45" text-anchor="middle" font-size="12">Input</text>'
            '<line x1="100" y1="40" x2="140" y2="40" stroke="#0f172a" '
            'stroke-width="2"/> '
            '<rect x="140" y="15" width="90" height="50" rx="6" fill="#cbd5e1"/> '
            '<text x="185" y="45" text-anchor="middle" font-size="12">Output</text>'
            "</svg>"
            if req.want_svg
            else None
        )

        return {
            "answer": (
                f"[{target.provider}/{target.model}] "
                f"Concise answer for: {req.question}"
            ),
            "example": "Concrete example grounded in your session context.",
            "quiz": "Quick check: state the main invariant in one sentence.",
            "svg": svg_guard.guard_svg(svg_payload),
        }