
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
        ProviderTarget("gemini", "gemini-3.5-flash-lite", credit_cost=1, timeout_s=10.0),
        ProviderTarget("groq", "openai/gpt-oss-20b", credit_cost=1, timeout_s=8.0),
        ProviderTarget("groq", "gemma2-9b-it", credit_cost=1, timeout_s=8.0),
        ProviderTarget("openrouter", "openrouter/free", credit_cost=1, timeout_s=12.0),
        ProviderTarget("cloudflare", "@cf/meta/llama-3.1-8b-instruct", credit_cost=1, timeout_s=10.0),
    ],
    "balanced": [
        ProviderTarget("gemini", "gemini-3.5-flash-lite", credit_cost=3, timeout_s=14.0),
        ProviderTarget("groq", "openai/gpt-oss-20b", credit_cost=3, timeout_s=14.0),
        ProviderTarget("openrouter", "openrouter/free", credit_cost=3, timeout_s=15.0),
        ProviderTarget("cohere", "command-r", credit_cost=3, timeout_s=14.0),
        ProviderTarget("github", "gpt-4o-mini", credit_cost=3, timeout_s=15.0),
    ],
    "deep": [
        ProviderTarget("gemini", "gemini-pro", credit_cost=8, timeout_s=22.0),
        ProviderTarget("groq", "openai/gpt-oss-20b", credit_cost=6, timeout_s=18.0),
        ProviderTarget("nvidia", "nvidia/llama-3.1-nemotron-70b-instruct", credit_cost=6, timeout_s=25.0),
        ProviderTarget("openrouter", "openrouter/free", credit_cost=6, timeout_s=25.0),
    ],
}
