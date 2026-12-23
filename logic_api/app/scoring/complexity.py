
# --- 1. Deterministic Scoring (0 API calls) ---
from logic_api.app.contracts.schemas import AskRequest, Tier

class ComplexityScorer:
    def __init__(self):
        self.DEEP_KEYWORDS = (
            "prove", "derive", "compare in depth", "trade-off", "architecture",
            "debug", "optimize", "multi-step", "analyze critically",
        )
        self.BALANCED_KEYWORDS = (
            "explain", "summarize", "compare", "how does", "example", "diagram",
            "flowchart", "اشرح", "لخّص", "قارن",
        )
    def _text_score(self, text: str) -> int:
        score_txt = 0
        q = text.lower()

        # Length & context signals
        total_chars = len(text)
        if total_chars > 500:
            score_txt += 2
        elif total_chars > 180:
            score_txt += 1
        return score_txt
    def _keyword_score(self, text: str) -> int:
        score_key = 0
        q = text.lower()
        # Check for keywords indicating complexity
        if any(kw in q for kw in self.BALANCED_KEYWORDS):
            score_key += 2
        if any(kw in q for kw in self.DEEP_KEYWORDS):
            score_key += 4
        return score_key
    def score_question(self, req: AskRequest) -> tuple[int, Tier]:
        q = req.question.lower()
        score = 0
        if len(req.recent_messages) >= 4:
            score += 1
        if req.want_svg:
            score += 2
        _keyword_score = self._keyword_score(q)
        _text_score = self._text_score(q)
        score += _keyword_score
        score += _text_score

        if score <= 2:
            return score, "fast"
        if score <= 5:
            return score, "balanced"
        return score, "deep"