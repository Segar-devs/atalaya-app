from __future__ import annotations

import httpx

from app.config import Settings
from app.main import create_app


async def test_feedback_roundtrip(client) -> None:
    response = await client.post(
        "/api/feedback",
        json={
            "question": "¿Qué es RAG?",
            "rating": "down",
            "mode": "quick",
            "confidence": "media",
            "comment": "faltó detalle en la sección 2",
        },
    )
    assert response.status_code == 200
    assert response.json()["ok"] is True
    assert response.json()["id"]

    summary = await client.get("/api/feedback/summary")
    body = summary.json()
    assert body["total"] == 1
    assert body["down"] == 1
    assert body["positive_rate"] == 0.0
    assert body["recent_negative"][0]["comment"] == "faltó detalle en la sección 2"


async def test_feedback_requires_token(anon_client) -> None:
    response = await anon_client.post(
        "/api/feedback", json={"question": "¿Qué es RAG?", "rating": "up"}
    )
    assert response.status_code == 401


async def test_source_reader_returns_extracted_text(client) -> None:
    research = await client.post(
        "/api/research/sync", json={"question": "¿Qué es RAG?", "mode": "quick"}
    )
    source = research.json()["sources"][0]
    assert source["id"]

    document = await client.get(f"/api/sources/{source['id']}")
    assert document.status_code == 200
    body = document.json()
    assert body["url"] == source["url"]
    assert len(body["content"]) > 50
    assert body["age_seconds"] >= 0


async def test_source_reader_unknown_id_returns_code(client) -> None:
    response = await client.get("/api/sources/no-existe")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "source_unavailable"


async def test_stats_exposes_spend_cache_and_feedback(client) -> None:
    await client.post(
        "/api/research/sync", json={"question": "¿Qué es RAG?", "mode": "quick"}
    )
    response = await client.get("/api/stats")
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"spend", "cache", "content", "feedback", "threads"}
    assert body["threads"] == 1
    assert body["cache"]["entries"] == 1


async def test_daily_budget_blocks_research() -> None:
    settings = Settings(
        mock_mode=True,
        threads_file="",
        deepseek_api_key="",
        api_token="",
        cache_ttl_seconds=0,
        daily_budget_usd=0.0001,
        spend_file="",
        feedback_file="",
    )
    app = create_app(settings)
    transport = httpx.ASGITransport(app=app)
    payload = {"question": "¿Qué es RAG?", "mode": "quick"}
    async with httpx.AsyncClient(transport=transport, base_url="http://atalaya.test") as c:
        first = await c.post("/api/research/sync", json=payload)
        assert first.status_code == 200

        second = await c.post("/api/research/sync", json=payload)
        assert second.status_code == 429
        error = second.json()["error"]
        assert error["code"] == "budget_exceeded"
        assert error["retryable"] is False

        stats = await c.get("/api/stats")
        assert stats.json()["spend"]["spent_today_usd"] > 0


async def test_config_exposes_features(anon_client) -> None:
    body = (await anon_client.get("/api/config")).json()
    assert body["features"]["feedback"] is True
    assert body["features"]["source_reader"] is True
