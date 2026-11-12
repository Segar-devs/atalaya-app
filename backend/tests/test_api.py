from __future__ import annotations

import json

import httpx
import pytest

from app.config import Settings
from app.main import create_app


async def test_health_is_public_and_reports_mode(anon_client) -> None:
    response = await anon_client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["mode"] == "mock"
    assert body["auth_required"] is True


async def test_config_describes_modes_for_the_app(anon_client) -> None:
    response = await anon_client.get("/api/config")
    assert response.status_code == 200
    body = response.json()
    assert body["limits"]["max_question_chars"] == 500
    assert body["citation_pattern"] == r"\[(\d{1,2})\]"
    modes = {mode["id"] for mode in body["modes"]}
    assert modes == {"quick", "deep", "academic", "news"}
    assert all("label" in mode and "typical_seconds" in mode for mode in body["modes"])


async def test_research_requires_token(anon_client) -> None:
    response = await anon_client.post(
        "/api/research/sync", json={"question": "¿Qué es RAG?", "mode": "quick"}
    )
    assert response.status_code == 401
    error = response.json()["error"]
    assert error["code"] == "unauthorized"
    assert error["retryable"] is False


async def test_research_rejects_wrong_token(anon_client) -> None:
    response = await anon_client.post(
        "/api/research/sync",
        json={"question": "¿Qué es RAG?", "mode": "quick"},
        headers={"X-Atalaya-Token": "otro-token"},
    )
    assert response.status_code == 401


async def test_bearer_token_is_accepted(anon_client) -> None:
    response = await anon_client.get(
        "/api/threads", headers={"Authorization": "Bearer test-token"}
    )
    assert response.status_code == 200


async def test_validation_error_has_stable_shape(anon_client) -> None:
    response = await anon_client.post(
        "/api/research/sync",
        json={"question": "x"},
        headers={"X-Atalaya-Token": "test-token"},
    )
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "invalid_request"
    assert error["fields"][0]["field"] == "question"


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
    missing = await client.get(f"/api/threads/{thread_id}")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "not_found"


async def test_research_streams_sse_until_done(client) -> None:
    events: list[dict] = []
    async with client.stream(
        "POST", "/api/research", json={"question": "¿Qué es RAG?", "mode": "quick"}
    ) as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        assert response.headers["x-request-id"]
        async for line in response.aiter_lines():
            if not line.startswith("data:"):
                continue
            events.append(json.loads(line[5:].strip()))
            if events[-1]["type"] == "done":
                break

    assert events[0]["type"] == "stage"
    assert events[-1]["type"] == "done"
    assert any(e["type"] == "delta" for e in events)


async def test_rate_limit_returns_429_with_code() -> None:
    settings = Settings(
        mock_mode=True,
        threads_file="",
        deepseek_api_key="",
        api_token="",
        rate_limit_per_minute=1,
        max_concurrent_research=1,
    )
    app = create_app(settings)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://atalaya.test") as c:
        first = await c.post(
            "/api/research/sync", json={"question": "¿Qué es RAG?", "mode": "quick"}
        )
        assert first.status_code == 200
        second = await c.post(
            "/api/research/sync", json={"question": "¿Qué es RAG?", "mode": "quick"}
        )
        assert second.status_code == 429
        assert second.json()["error"]["code"] == "rate_limited"
        assert second.json()["error"]["retryable"] is True


async def test_open_mode_when_no_token_configured() -> None:
    settings = Settings(
        mock_mode=True, threads_file="", deepseek_api_key="", api_token=""
    )
    app = create_app(settings)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://atalaya.test") as c:
        response = await c.post(
            "/api/research/sync", json={"question": "¿Qué es RAG?", "mode": "quick"}
        )
        assert response.status_code == 200


async def test_live_without_token_is_closed() -> None:
    settings = Settings(
        mock_mode=False, threads_file="", deepseek_api_key="sk-fake", api_token=""
    )
    app = create_app(settings)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://atalaya.test") as c:
        response = await c.post(
            "/api/research/sync", json={"question": "¿Qué es RAG?", "mode": "quick"}
        )
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "unauthorized"


@pytest.mark.parametrize("mode", ["quick", "deep"])
async def test_modes_end_to_end(client, mode: str) -> None:
    response = await client.post(
        "/api/research/sync", json={"question": "¿Qué es RAG?", "mode": mode}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == mode
    assert body["answer"]["citations"]


async def test_cache_hit_is_free_and_reuses_answer(client) -> None:
    payload = {"question": "¿Qué es una caché de resultados?", "mode": "quick"}
    first = await client.post("/api/research/sync", json=payload)
    assert first.status_code == 200
    first_body = first.json()
    assert first_body["cached"] is False
    assert first_body["usage"]["llm_calls"] > 0

    second = await client.post("/api/research/sync", json=payload)
    assert second.status_code == 200
    body = second.json()
    assert body["cached"] is True
    assert body["cache_age_seconds"] is not None
    assert body["usage"]["llm_calls"] == 0
    assert body["usage"]["estimated_cost_usd"] == 0
    assert body["answer"]["markdown"] == first_body["answer"]["markdown"]
    assert body["thread_id"] != first_body["thread_id"]


async def test_cache_hit_emits_cached_event(client) -> None:
    payload = {"question": "¿Qué es RAG?", "mode": "quick"}
    await client.post("/api/research/sync", json=payload)

    events: list[dict] = []
    async with client.stream("POST", "/api/research", json=payload) as response:
        async for line in response.aiter_lines():
            if line.startswith("data:"):
                events.append(json.loads(line[5:].strip()))
                if events[-1]["type"] == "done":
                    break

    assert events[0]["type"] == "cached"
    assert events[-1]["result"]["cached"] is True
    assert any(e["type"] == "sources" for e in events)


async def test_cache_can_be_disabled() -> None:
    settings = Settings(
        mock_mode=True,
        threads_file="",
        deepseek_api_key="",
        api_token="",
        cache_ttl_seconds=0,
    )
    app = create_app(settings)
    transport = httpx.ASGITransport(app=app)
    payload = {"question": "¿Qué es RAG?", "mode": "quick"}
    async with httpx.AsyncClient(transport=transport, base_url="http://atalaya.test") as c:
        first = await c.post("/api/research/sync", json=payload)
        second = await c.post("/api/research/sync", json=payload)
        assert first.json()["cached"] is False
        assert second.json()["cached"] is False


async def test_language_is_restricted_to_es_and_en(client) -> None:
    response = await client.post(
        "/api/research/sync",
        json={"question": "¿Qué es RAG?", "mode": "quick", "language": "fr"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_request"


async def test_english_is_accepted(client) -> None:
    response = await client.post(
        "/api/research/sync",
        json={"question": "What is RAG?", "mode": "quick", "language": "en"},
    )
    assert response.status_code == 200
    assert response.json()["mode"] == "quick"
