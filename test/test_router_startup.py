import asyncio

from logic_api.app.contracts.schemas import AskRequest
from logic_api.app.providers.base import ProviderError
from logic_api.app.providers.router import Router


class FailingProvider:
    async def generate(self, target, req):
        raise ProviderError(503, "failed")


class SuccessfulProvider:
    async def generate(self, target, req):
        return {
            "answer": "ok",
            "example": "example",
            "quiz": "quiz",
            "svg": None,
        }


def test_router_starts(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")
    Router()


def test_fallback_chain_tries_next_provider():
    router = Router(
        providers={
            "gemini": SuccessfulProvider(),
            "groq": FailingProvider(),
        }
    )
    req = AskRequest(question="test", session_id="s")

    payload, target = asyncio.run(
        router.fallback_chain(req=req, primary="groq")
    )

    assert payload["answer"] == "ok"
    assert target.provider == "gemini"