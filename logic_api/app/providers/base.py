

import asyncio
from abc import ABC, abstractmethod

import httpx
from logic_api.app.config import ProviderTarget
from logic_api.app.contracts.schemas import AskRequest
from logic_api.app.guards.svg_guard import SvgGuard

svg_guard = SvgGuard()

class ProviderError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code

class BaseProvider(ABC):
    def __init__(self, api_key: str, timeout_s: float = 15.0):
        self.api_key = api_key
        self.timeout_s = timeout_s

    @abstractmethod
    async def generate(self, target: ProviderTarget, req: AskRequest) -> dict:
        raise NotImplementedError ()
