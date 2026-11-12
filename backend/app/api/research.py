from __future__ import annotations

import asyncio
import contextlib
import json
import logging

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from .. import __version__
from ..contracts import ResearchRequest
from ..errors import AppError, ErrorCode, from_exception
from ..limiter import RateLimiter
from ..pipeline.threads import Thread
from ..policies import MODE_META, POLICIES
from .security import require_token

log = logging.getLogger("atalaya.api")
router = APIRouter(prefix="/api")

SSE_HEADERS = {
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


def _ensure_budget(request: Request) -> None:
    spend = request.app.state.spend
    if not spend.can_spend():
        limit = spend.daily_limit_usd
        money = f"${limit:.2f}" if limit >= 0.01 else f"${limit:.4f}"
        raise AppError(
            ErrorCode.BUDGET_EXCEEDED,
            (
                f"límite diario de {money} alcanzado. "
                "Mañana se reinicia o súbelo en backend/.env"
            ),
            status=429,
        )

# --------------------------------------------------------------------------
# Público
# --------------------------------------------------------------------------
@router.get("/health")
async def health(request: Request) -> dict:
    settings = request.app.state.settings
    limiter: RateLimiter = request.app.state.limiter
    return {
        "status": "ok",
        "version": __version__,
        "mode": "mock" if settings.is_mock else "live",
        "auth_required": settings.auth_required,
        "model_fast": settings.model_fast if not settings.is_mock else "mock-fast",
        "model_deep": settings.model_deep if not settings.is_mock else "mock-deep",
        "active_research": limiter.active,
        "cache": request.app.state.orchestrator.cache.stats(),
    }


@router.get("/config")
async def config(request: Request) -> dict:
    """Todo lo que la app necesita para construir su UI sin valores mágicos."""
    settings = request.app.state.settings
    return {
        "version": __version__,
        "mode": "mock" if settings.is_mock else "live",
        "auth_required": settings.auth_required,
        "limits": {
            "max_question_chars": 500,
            "max_concurrent": settings.max_concurrent_research,
            "rate_limit_per_minute": settings.rate_limit_per_minute,
        },
        "citation_pattern": r"\[(\d{1,2})\]",
        "default_language": "es",
        "languages": [
            {"code": "es", "label": "Español"},
            {"code": "en", "label": "English"},
        ],
        "cache": {
            "enabled": settings.cache_ttl_seconds > 0,
            "ttl_seconds": settings.cache_ttl_seconds,
        },
        "features": {
            "feedback": True,
            "source_reader": settings.content_ttl_seconds > 0,
            "cache": settings.cache_ttl_seconds > 0,
            "budget_guard": settings.daily_budget_usd > 0,
        },
        "modes": [
            {
                "id": mode,
                "label": MODE_META[mode]["label"],
                "summary": MODE_META[mode]["summary"],
                "audited": POLICIES[mode].audit,
                "typical_seconds": MODE_META[mode]["seconds"],
                "min_sources": POLICIES[mode].min_sources,
            }
            for mode in ("quick", "deep", "academic", "news")
        ],
    }


# --------------------------------------------------------------------------
# Protegido por token
# --------------------------------------------------------------------------
@router.post("/research", dependencies=[Depends(require_token)])
async def research(payload: ResearchRequest, request: Request) -> StreamingResponse:
    """Investigación con streaming SSE.

    Eventos: stage, plan, sources, delta, thinking, reset, audit, done, error.
    """
    orchestrator = request.app.state.orchestrator
    limiter: RateLimiter = request.app.state.limiter
    _ensure_budget(request)
    await limiter.acquire()  # si no hay cupo: 429 antes de abrir el stream

    async def event_stream():
        queue: asyncio.Queue[dict | None] = asyncio.Queue()

        async def worker() -> None:
            try:
                async for event in orchestrator.run(payload):
                    await queue.put(event)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                error = from_exception(exc)
                log.exception("fallo en el pipeline (%s)", error.code.value)
                await queue.put(error.to_event())
            finally:
                await queue.put(None)

        task = asyncio.create_task(worker())
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15)
                except TimeoutError:
                    yield ": ping\n\n"  # mantiene viva la conexión en Android/proxies
                    continue
                if event is None:
                    break
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        finally:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task
            limiter.release()

    return StreamingResponse(
        event_stream(), media_type="text/event-stream", headers=SSE_HEADERS
    )


@router.post("/research/sync", dependencies=[Depends(require_token)])
async def research_sync(payload: ResearchRequest, request: Request) -> dict:
    """Misma investigación sin streaming. Útil para curl, tests y depuración."""
    orchestrator = request.app.state.orchestrator
    limiter: RateLimiter = request.app.state.limiter
    final: dict | None = None
    _ensure_budget(request)
    async with limiter.slot():
        try:
            async for event in orchestrator.run(payload):
                if event.get("type") == "done":
                    final = event["result"]
                elif event.get("type") == "error":
                    raise AppError(
                        event.get("code", "pipeline_error"),
                        event.get("message", "el pipeline falló"),
                    )
        except AppError:
            raise
        except Exception as exc:
            raise from_exception(exc) from exc
    if final is None:
        raise AppError(
            ErrorCode.PIPELINE_ERROR, "el pipeline no produjo resultado", status=502
        )
    return final


@router.get("/threads", dependencies=[Depends(require_token)])
async def list_threads(request: Request, limit: int = 30) -> dict:
    store = request.app.state.threads
    threads: list[Thread] = store.list_recent(limit=max(1, min(100, limit)))
    return {
        "threads": [
            {
                "id": thread.id,
                "updated_at": thread.updated_at.isoformat(),
                "turns": len(thread.turns),
                "last_question": thread.turns[-1].question if thread.turns else "",
                "last_confidence": thread.turns[-1].confidence if thread.turns else "",
            }
            for thread in threads
        ]
    }


@router.get("/threads/{thread_id}", dependencies=[Depends(require_token)])
async def get_thread(thread_id: str, request: Request) -> dict:
    thread = request.app.state.threads.get(thread_id)
    if not thread:
        raise AppError("not_found", "hilo no encontrado", status=404)
    return thread.model_dump(mode="json")


@router.delete("/threads/{thread_id}", dependencies=[Depends(require_token)])
async def delete_thread(thread_id: str, request: Request) -> dict:
    deleted = request.app.state.threads.delete(thread_id)
    if not deleted:
        raise AppError("not_found", "hilo no encontrado", status=404)
    return {"deleted": True, "thread_id": thread_id}
