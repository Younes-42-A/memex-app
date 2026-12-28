from logic_api.app.providers.router import Router

def test_router_starts(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-key") 
    Router()  