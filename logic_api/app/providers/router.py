import asyncio
import os

import httpx

from logic_api.app.config import TIER_CHAINS, ProviderTarget
from logic_api.app.contracts.schemas import AskRequest, AskResponse, RoutingMeta
from logic_api.app.providers.base import BaseProvider, ProviderError
from logic_api.app.providers.gemini import GeminiProvider
from logic_api.app.providers.groq import GroqProvider
from logic_api.app.scoring.complexity import ComplexityScorer


class RouterError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code

RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


class Router:

    def __init__(
        self,
        providers: dict[str, BaseProvider] | None = None,
        fallback_list: list[str] | None = None,
    ):
        self.tier_chains = TIER_CHAINS
        self.scorer = ComplexityScorer()
        self.providers = (
            providers
            if providers is not None
            else {
                "gemini": GeminiProvider(api_key=os.getenv("GEMINI_API_KEY", "")),
                "groq": GroqProvider(api_key=os.getenv("GROQ_API_KEY", "")),
            }
        )
        self.fallback_list = fallback_list or ["gemini", "groq"]

    def is_retryable(self, status_code: int) -> bool:
        return status_code in RETRYABLE_STATUS_CODES

    async def fallback_chain(
        self,
        req: AskRequest,
        primary: str | None = None,
    ) -> tuple[dict, ProviderTarget]:
        chain = self.fallback_list.copy()
        if primary and primary in chain:
            chain.remove(primary)
            chain.insert(0, primary)
        last_error = None

        for provider_name in chain:
            provider = self.providers.get(provider_name)
            if not provider:
                continue
            provider_target = next(
                (
                    candidate
                    for candidate in self.tier_chains[
                        self.scorer.score_question(req)[1]
                    ]
                    if candidate.provider == provider_name
                ),
                None,
            )
            if provider_target is None:
                continue
            try:
                payload = await provider.generate(provider_target, req)
                return payload, provider_target
            except ProviderError as e:
                last_error = e
                status_code = getattr(e, "status_code", None)
                if status_code is not None and self.is_retryable(status_code):
                    continue
                raise
        raise RuntimeError(str(last_error)) from last_error

    async def execute(self, req: AskRequest) -> AskResponse:
        score, tier = self.scorer.score_question(req)
        chain = self.tier_chains[tier]
        attempts = 0
        last_status = 503
        last_message = "All providers unavailable"

        for idx, target in enumerate(chain):
            provider = self.providers[target.provider]

            for retry in range(2):
                attempts += 1
                response_target = target
                fallback_used = idx > 0

                try:
                    payload = await provider.generate(target, req)

                except httpx.TimeoutException:
                    last_status = 504
                    last_message = f"{target.provider} timed out"

                    if retry == 0:
                        await asyncio.sleep(0.25)

                except ProviderError as exc:
                    last_status = exc.status_code
                    last_message = str(exc)

                    try:
                        payload, response_target = await self.fallback_chain(
                            req=req,
                            primary=(
                                "groq"
                                if target.provider == "gemini"
                                else "gemini"
                            ),
                        )
                        attempts += 1
                        fallback_used = True
                    except RuntimeError:
                        if exc.status_code == 429:
                            break
                        if retry == 0:
                            await asyncio.sleep(0.25)
                        continue

                cost = response_target.credit_cost + (1 if payload["svg"] else 0)
                credits_left = max(0, req.client_credits_hint - cost)

                return AskResponse(
                    answer=payload["answer"],
                    example=payload["example"],
                    quiz=payload["quiz"],
                    svg=payload["svg"],
                    routing=RoutingMeta(
                        score=score,
                        tier=tier,
                        provider=response_target.provider,
                        model=response_target.model,
                        fallback_used=fallback_used,
                        attempts=attempts,
                    ),
                    credits_charged=cost,
                    credits_left=credits_left,
                )

        raise RouterError(
            status_code=429 if last_status == 429 else 503,
            message=last_message,
        )