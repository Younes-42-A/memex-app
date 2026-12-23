
from dataclasses import dataclass
from http.client import HTTPException

from logic_api.app.contracts.schemas import Tier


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

