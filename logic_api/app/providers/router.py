
import asyncio
from time import time
from fastapi import HTTPException
import httpx

from logic_api.app.config import TIER_CHAINS
from logic_api.app.contracts.schemas import AskRequest, AskResponse, RoutingMeta, app
from logic_api.app.providers.gemini import (
    ProviderError as GeminiProviderError,
    call_provider as call_gemini,
)
from logic_api.app.providers.groq import (
    ProviderError as GroqProviderError,
    call_provider as call_groq,
)
from logic_api.app.scoring.complexity import ComplexityScorer
class Router:
    def __init__(self):
        self.tier_chains = TIER_CHAINS
        self.scorer = ComplexityScorer()
    # --- 4. Router + Retry + Fallback ---
    @app.get("/health")
    async def health(self):
        return {"status": "ok", "ts": int(time.time())}


    @app.post("/ask", response_model=AskResponse)
    async def ask(self, req: AskRequest):
        score, tier = self.scorer.score_question(req)
        chain = self.tier_chains[tier]

        self.attempts = 0
        self.last_status = 503
        self.last_message = "All providers unavailable"

        for idx, target in enumerate(chain):
            # 1 quick retry for transient 5xx/timeouts before moving to next provider
            for retry in range(2):
                self.attempts += 1
                try:
                    if target.provider == "gemini":
                        payload = await call_gemini(target, req)
                    else:
                        payload = await call_groq(target, req)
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
                            attempts=self.attempts,
                        ),
                        credits_charged=cost,
                        credits_left=credits_left,
                    )
                except httpx.TimeoutException:
                    self.last_status = 504
                    self.last_message = f"{target.provider} timed out"
                    if retry == 0:
                        await asyncio.sleep(0.25)
                except (GroqProviderError, GeminiProviderError) as exc:
                    self.last_status = exc.status_code
                    self.last_message = str(exc)
                    if exc.status_code == 429:
                        break  # Fail over immediately instead of burning retry budget on rate limit
                    if retry == 0:
                        await asyncio.sleep(0.25)

        raise HTTPException(
                status_code=429 if self.last_status == 429 else 503,
                detail={
                    "error": {
                        "code": "ALL_PROVIDERS_EXHAUSTED",
                        "message": "All providers exhausted",
                        "retry_after_seconds": 30,
                    }
                },
            )