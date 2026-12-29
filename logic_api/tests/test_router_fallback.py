import asyncio

import pytest

from logic_api.app.config import ProviderTarget
from logic_api.app.contracts.schemas import AskRequest
from logic_api.app.providers.base import ProviderError
from logic_api.app.providers.router import Router, RouterError


class FakeScorer:
    def score_question(self, req):
        return 0, "fast"


class FailingProvider:
    def __init__(self, name, calls):
        self.name = name
        self.calls = calls

    async def generate(self, target, req):
        self.calls[self.name] += 1
        raise ProviderError(401, f"{self.name} simulated 401")


def test_pair_401_raises_router_error_and_calls_each_provider_once():
    calls = {"first": 0, "second": 0}
    router = Router(
        providers={
            "first": FailingProvider("first", calls),
            "second": FailingProvider("second", calls),
        }
    )
    router.scorer = FakeScorer()
    router.tier_chains = {
        "fast": [
            ProviderTarget("first", "first-model", credit_cost=1, timeout_s=1),
            ProviderTarget("second", "second-model", credit_cost=1, timeout_s=1),
        ]
    }
    request = AskRequest(question="test", session_id="test-session")

    with pytest.raises(RouterError) as exc_info:
        asyncio.run(router.execute(request))

    assert exc_info.value.status_code == 401
    assert calls == {"first": 1, "second": 1}