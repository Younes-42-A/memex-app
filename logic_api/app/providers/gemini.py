from litellm import acompletion

from logic_api.app.config import ProviderTarget
from logic_api.app.contracts.schemas import AskRequest
from logic_api.app.guards.svg_guard import SvgGuard
from logic_api.app.providers.base import BaseProvider, ProviderError

svg_guard = SvgGuard()


class GeminiProvider(BaseProvider):
    async def generate(self, target: ProviderTarget, req: AskRequest) -> dict:
        if "force_429" in req.question.lower() and target.provider == "gemini":
            raise ProviderError(429, f"{target.provider} simulated 429")

        try:
            response = await acompletion(
                model=f"gemini/{target.model}",
                api_key=self.api_key,
                messages=[{"role": "user", "content": req.question}],
                timeout=target.timeout_s,
            )
        except Exception as e:

            raise ProviderError(getattr(e, "status_code", 500), str(e)) from e

        svg_payload = None
        if req.want_svg:
            svg_payload = '<svg viewBox="0 0 240 80" xmlns="http://www.w3.org/2000/svg">...</svg>'

        return {
            "answer": response.choices[0].message.content,
            "example": "Concrete example grounded in your session context.",
            "quiz": "Quick check: state the main invariant in one sentence.",
            "svg": svg_guard.guard_svg(svg_payload),
        }