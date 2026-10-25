from __future__ import annotations

import json

import httpx
import pytest

from app.config import Settings
from app.errors import ErrorCode, from_exception
from app.services.deepseek import DeepSeekClient, DeepSeekError


def make_client(handler, **overrides) -> DeepSeekClient:
    settings = Settings(
        deepseek_api_key="sk-test",
        threads_file="",
        retry_base_delay=0.0,
        **overrides,
    )
    return DeepSeekClient(settings, transport=httpx.MockTransport(handler))


async def test_search_sends_expected_payload() -> None:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["body"] = json.loads(request.content)
        seen["auth"] = request.headers["authorization"]
        return httpx.Response(
            200,
            json={
                "results": [
                    {"title": "Fuente", "url": "https://a.org/x", "summary": "texto"}
                ]
            },
        )

    client = make_client(handler)
    results = await client.search("rag", count=5, ori_question="¿qué es rag?")

    assert seen["path"] == "/v1/tools/search"
    assert seen["body"] == {
        "query": "rag",
        "count": 5,
        "need_content": True,
        "ori_question": "¿qué es rag?",
    }
    assert seen["auth"] == "Bearer sk-test"
    assert results[0]["url"] == "https://a.org/x"


async def test_complete_uses_json_mode_and_disables_thinking() -> None:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return httpx.Response(
            200, json={"choices": [{"message": {"content": '{"ok": true}'}}]}
        )

    client = make_client(handler)
    text = await client.complete(
        [{"role": "user", "content": "devuelve json"}],
        json_mode=True,
        purpose="plan",
    )

    assert text == '{"ok": true}'
    assert seen["response_format"] == {"type": "json_object"}
    assert seen["thinking"] == {"type": "disabled"}
    assert "reasoning_effort" not in seen


async def test_stream_parses_reasoning_text_and_finish() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        payload = "\n\n".join(
            [
                'data: {"choices":[{"delta":{"reasoning_content":"pienso"},"finish_reason":null}]}',
                'data: {"choices":[{"delta":{"content":"Hola "},"finish_reason":null}]}',
                'data: {"choices":[{"delta":{"content":"mundo"},"finish_reason":"stop"}]}',
                "data: [DONE]",
            ]
        )
        return httpx.Response(
            200,
            content=(payload + "\n\n").encode(),
            headers={"content-type": "text/event-stream"},
        )

    client = make_client(handler)
    events = [event async for event in client.stream([{"role": "user", "content": "hola"}])]

    assert ("text", "Hola ") in events
    assert ("text", "mundo") in events
    assert ("reasoning", "pienso") in events
    assert ("finish", "stop") in events


async def test_empty_or_malformed_chunks_are_ignored() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        payload = "\n\n".join(
            ['data: {"choices":[]}', "data: {malformado", ": comentario", "data: [DONE]"]
        )
        return httpx.Response(200, content=(payload + "\n\n").encode())

    client = make_client(handler)
    events = [event async for event in client.stream([{"role": "user", "content": "x"}])]
    assert events == []


async def test_401_maps_to_invalid_api_key() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": {"message": "bad key"}})

    client = make_client(handler)
    with pytest.raises(DeepSeekError) as info:
        await client.search("rag")

    assert info.value.status == 401
    assert info.value.retryable is False
    mapped = from_exception(info.value)
    assert mapped.code == ErrorCode.INVALID_API_KEY
    assert mapped.status == 502


async def test_402_maps_to_insufficient_balance() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(402, json={"error": {"message": "no balance"}})

    client = make_client(handler)
    with pytest.raises(DeepSeekError):
        await client.complete([{"role": "user", "content": "x"}])
    assert from_exception(DeepSeekError("x", status=402)).code == ErrorCode.INSUFFICIENT_BALANCE


async def test_retries_429_then_succeeds() -> None:
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(429, json={"error": {"message": "slow down"}})
        return httpx.Response(
            200, json={"choices": [{"message": {"content": "ok"}}]}
        )

    client = make_client(handler)
    assert await client.complete([{"role": "user", "content": "x"}]) == "ok"
    assert calls["n"] == 2


async def test_stream_retries_before_first_token() -> None:
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(503, content=b"unavailable")
        body = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'
        return httpx.Response(200, content=body.encode())

    client = make_client(handler)
    events = [event async for event in client.stream([{"role": "user", "content": "x"}])]
    assert ("text", "ok") in events
    assert calls["n"] == 2


async def test_timeout_is_retryable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timeout", request=request)

    client = make_client(handler)
    with pytest.raises(DeepSeekError) as info:
        await client.complete([{"role": "user", "content": "x"}])
    assert info.value.retryable is True
    assert from_exception(info.value).retryable is True
