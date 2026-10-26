from __future__ import annotations

import httpx
import pytest

from app.config import Settings
from app.main import create_app

TOKEN = "test-token"


@pytest.fixture()
def settings() -> Settings:
    return Settings(
        mock_mode=True,
        threads_file="",
        deepseek_api_key="",
        api_token=TOKEN,
        rate_limit_per_minute=50,
        max_concurrent_research=2,
        retry_base_delay=0.0,
        daily_budget_usd=0.0,
        spend_file="",
        feedback_file="",
    )


@pytest.fixture()
def app(settings: Settings):
    return create_app(settings)


@pytest.fixture()
async def client(app):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport,
        base_url="http://atalaya.test",
        headers={"X-Atalaya-Token": TOKEN},
    ) as http_client:
        yield http_client


@pytest.fixture()
async def anon_client(app):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://atalaya.test"
    ) as http_client:
        yield http_client
