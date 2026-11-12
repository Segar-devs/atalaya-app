from __future__ import annotations

import asyncio
import json
import logging
import random
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx

from ..config import Settings

log = logging.getLogger("atalaya.deepseek")


class DeepSeekError(RuntimeError):
    """Error de la API de DeepSeek con contexto suficiente para depurar."""

    def __init__(
        self,
        message: str,
        *,
        status: int | None = None,
        retryable: bool = False,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.retryable = retryable


def parse_json_object(raw: str) -> dict[str, Any]:
    """Extrae el primer objeto JSON de una respuesta, aunque venga con fences."""
    text = raw.strip()
    if text.startswith("```"):
        text = text.split("```")[1] if "```" in text[3:] else text
        text = text.removeprefix("json").strip()
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise DeepSeekError(f"respuesta sin JSON: {raw[:200]!r}")
    try:
        parsed = json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        raise DeepSeekError(f"JSON inválido: {exc}") from exc
    if not isinstance(parsed, dict):
        raise DeepSeekError("se esperaba un objeto JSON")
    return parsed


class DeepSeekClient:
    """Cliente mínimo de la API de DeepSeek (chat + search + fetch)."""

    def __init__(
        self,
        settings: Settings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.settings = settings
        self._transport = transport
        self._client: httpx.AsyncClient | None = None
        self._headers = {
            "Authorization": f"Bearer {settings.deepseek_api_key.strip()}",
            "Content-Type": "application/json",
        }

    # ------------------------------------------------------------------ util
    def model_for(self, alias: str) -> str:
        return {"fast": self.settings.model_fast, "deep": self.settings.model_deep}.get(
            alias, alias
        )

    @asynccontextmanager
    async def _client_ctx(self) -> AsyncIterator[httpx.AsyncClient]:
        """Cliente reutilizado por proceso (pooling); en tests, uno por llamada."""
        if self._transport is not None:
            async with httpx.AsyncClient(
                timeout=self.settings.request_timeout, transport=self._transport
            ) as client:
                yield client
            return
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=self.settings.request_timeout)
        yield self._client

    async def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        url = f"{self.settings.deepseek_base_url.rstrip('/')}{path}"
        delay = self.settings.retry_base_delay
        last_error: Exception | None = None
        for attempt in range(4):
            try:
                async with self._client_ctx() as client:
                    response = await client.post(url, json=payload, headers=self._headers)
                if response.status_code in {408, 429} or response.status_code >= 500:
                    log.warning("%s %s: %s", path, response.status_code, response.text[:200])
                    last_error = DeepSeekError(
                        f"{path} {response.status_code}",
                        status=response.status_code,
                        retryable=True,
                    )
                elif response.status_code >= 400:
                    log.warning("%s %s: %s", path, response.status_code, response.text[:300])
                    raise DeepSeekError(
                        f"{path} {response.status_code}",
                        status=response.status_code,
                    )
                else:
                    return response.json()
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_error = exc
            if attempt < 3:
                wait = delay + random.uniform(0, 0.3)
                log.warning("%s falló (intento %s/4), reintento en %.1fs", path, attempt + 1, wait)
                await asyncio.sleep(wait)
                delay *= 2
        raise DeepSeekError(
            f"{path} sin respuesta tras reintentos: {last_error}", retryable=True
        )

    # --------------------------------------------------------------- tools
    async def search(
        self,
        query: str,
        *,
        count: int = 8,
        need_content: bool = True,
        ori_question: str | None = None,
    ) -> list[dict[str, Any]]:
        payload: dict[str, Any] = {
            "query": query[:128],
            "count": max(1, min(50, count)),
            "need_content": need_content,
        }
        if ori_question:
            payload["ori_question"] = ori_question[:128]
        data = await self._post("/v1/tools/search", payload)
        results = data.get("results") or []
        return [item for item in results if isinstance(item, dict)]

    async def fetch(self, url: str) -> dict[str, Any]:
        data = await self._post("/v1/tools/fetch", {"url": url})
        return {
            "title": str(data.get("title") or ""),
            "content": str(data.get("content") or ""),
        }

    # ---------------------------------------------------------------- chat
    def _chat_payload(
        self,
        *,
        messages: list[dict[str, Any]],
        model: str,
        thinking: bool,
        effort: str,
        json_mode: bool,
        max_tokens: int,
        stream: bool,
        temperature: float | None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": self.model_for(model),
            "messages": messages,
            "max_tokens": max_tokens,
            "stream": stream,
            "thinking": {"type": "enabled" if thinking else "disabled"},
        }
        if thinking:
            payload["reasoning_effort"] = effort
        elif temperature is not None:
            payload["temperature"] = temperature
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        return payload

    async def complete(
        self,
        messages: list[dict[str, Any]],
        *,
        model: str = "fast",
        thinking: bool = False,
        effort: str = "high",
        json_mode: bool = False,
        max_tokens: int = 2048,
        temperature: float | None = 0.2,
        purpose: str = "generic",
    ) -> str:
        payload = self._chat_payload(
            messages=messages,
            model=model,
            thinking=thinking,
            effort=effort,
            json_mode=json_mode,
            max_tokens=max_tokens,
            stream=False,
            temperature=temperature,
        )
        data = await self._post("/chat/completions", payload)
        try:
            return str(data["choices"][0]["message"].get("content") or "")
        except (KeyError, IndexError) as exc:
            raise DeepSeekError(f"respuesta de chat inesperada: {data}") from exc

    async def stream(
        self,
        messages: list[dict[str, Any]],
        *,
        model: str = "fast",
        thinking: bool = True,
        effort: str = "high",
        max_tokens: int = 8192,
        purpose: str = "answer",
    ):
        """Genera ("text"|"reasoning"|"finish", fragmento) según llegan los tokens.

        El evento "finish" (al final) permite distinguir una respuesta truncada
        (`length`) de una respuesta vacía por un error del servidor.
        """
        payload = self._chat_payload(
            messages=messages,
            model=model,
            thinking=thinking,
            effort=effort,
            json_mode=False,
            max_tokens=max_tokens,
            stream=True,
            temperature=None,
        )
        url = f"{self.settings.deepseek_base_url.rstrip('/')}/chat/completions"
        timeout = httpx.Timeout(
            connect=15.0, read=self.settings.stream_timeout, write=30.0, pool=15.0
        )
        last_error: Exception | None = None
        for attempt in range(3):
            emitted = False
            try:
                async with (
                    self._client_ctx() as client,
                    client.stream(
                        "POST", url, json=payload, headers=self._headers, timeout=timeout
                    ) as response,
                ):
                    if response.status_code >= 400:
                        body = (await response.aread()).decode("utf-8", "ignore")
                        log.warning("%s %s: %s", url, response.status_code, body[:300])
                        raise DeepSeekError(
                            f"stream {response.status_code}",
                            status=response.status_code,
                            retryable=(
                                response.status_code in {408, 429}
                                or response.status_code >= 500
                            ),
                        )
                    async for line in response.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        chunk = line[5:].strip()
                        if not chunk or chunk == "[DONE]":
                            continue
                        try:
                            parsed = json.loads(chunk)
                        except json.JSONDecodeError:
                            continue
                        if isinstance(parsed, dict) and parsed.get("error"):
                            raise DeepSeekError(f"error en el stream: {parsed['error']}")
                        choices = parsed.get("choices") or []
                        if not choices:
                            continue
                        finish = choices[0].get("finish_reason")
                        if finish:
                            yield ("finish", str(finish))
                        delta = choices[0].get("delta") or {}
                        text = delta.get("content")
                        if text:
                            emitted = True
                            yield ("text", str(text))
                        reasoning = delta.get("reasoning_content")
                        if reasoning:
                            emitted = True
                            yield ("reasoning", str(reasoning))
                return
            except DeepSeekError as exc:
                if emitted or not exc.retryable or attempt == 2:
                    raise
                last_error = exc
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                if emitted or attempt == 2:
                    raise DeepSeekError(
                        f"conexión interrumpida con DeepSeek: {exc}", retryable=True
                    ) from exc
                last_error = exc
            await asyncio.sleep(self.settings.retry_base_delay * (2**attempt) + 0.01)
        raise DeepSeekError(
            f"stream sin respuesta tras reintentos: {last_error}", retryable=True
        )
