
# Adjust origins to match the frontend teammate's dev/prod URLs
import os
from logic_api import app
from fastapi.middleware.cors import CORSMiddleware

from logic_api.app.config import TIER_CHAINS
class Orchestrator:
    def __init__(self):
        self.tier_chains = TIER_CHAINS
        app.add_middleware(
            CORSMiddleware,
            allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
            allow_credentials=True,
            allow_methods=["POST", "GET", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type", "X-User-Id"],
        )