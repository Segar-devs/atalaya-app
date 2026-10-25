from __future__ import annotations

import json

import httpx
import pytest

from app.config import Settings
from app.main import create_app


@pytest.fixture()
def app():
    return create_app(Settings(mock_mode=True, threads_file="", deepseek_api_key=""))


@pytest.fixture()
async def client(app):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://atalaya.test") as c:
        yield c


async def test_health_reports_mock_mode(client) -> None:
    response = await client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "mock"
    assert body["status"] == "ok"


async def test_sync_research_returns_contract_result(client) -> None:
    response = await client.post(
        "/api/research/sync", json={"question": "¿Cómo funciona Perplexity?", "mode": "quick"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["thread_id"]
    assert body["answer"]["markdown"]
    assert body["sources"]
    assert body["plan"]["queries"]


async def test_thread_endpoints_roundtrip(client) -> None:
    created = await client.post(
        "/api/research/sync", json={"question": "¿Qué es un pipeline RAG?", "mode": "quick"}
    )
    thread_id = created.json()["thread_id"]

    fetched = await client.get(f"/api/threads/{thread_id}")
    assert fetched.status_code == 200
    assert fetched.json()["turns"][0]["question"] == "¿Qué es un pipeline RAG?"

    listed = await client.get("/api/threads")
    assert listed.status_code == 200
    assert any(t["id"] == thread_id for t in listed.json()["threads"])

    deleted = await client.delete(f"/api/threads/{thread_id}")
    assert deleted.status_code == 200
    assert (await client.get(f"/api/threads/{thread_id}")).status_code == 404


async def test_research_streams_sse_until_done(client) -> None:
    events: list[dict] = []
    async with client.stream(
        "POST", "/api/research", json={"question": "¿Qué es RAG?", "mode": "quick"}
    ) as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        async for line in response.aiter_lines():
            if not line.startswith("data:"):
                continue
            events.append(json.loads(line[5:].strip()))
            if events[-1]["type"] == "done":
                break

    assert events[0]["type"] == "stage"
    assert events[-1]["type"] == "done"
    assert any(e["type"] == "delta" for e in events)


async def test_invalid_request_is_rejected(client) -> None:
    response = await client.post("/api/research/sync", json={"question": "x"})
    assert response.status_code == 422
