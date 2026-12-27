from logic_api.app.providers.router import Router

def test_router_starts(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key")  # مفتاح وهمي، ما يعيطش لـ Google
    Router()  # إذا طاح، الـ test يفشل