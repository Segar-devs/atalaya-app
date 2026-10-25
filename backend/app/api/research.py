from __future__ import annotations

import asyncio
import contextlib
import json
import logging

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse

from .. import __version__
from ..contracts import ResearchRequest
from ..pipeline.threads import Thread

log = logging.getLogger("atalaya.api")
router = APIRouter(prefix="/api")

SSE_HEADERS = {
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}


@router.get("/health")
async def health(request: Request) -> dict:
    settings = request.app.state.settings
    return {
        "status": "ok",
        "version": __version__,
        "mode": "mock" if settings.is_mock else "live",
        "model_fast": settings.model_fast if not settings.is_mock else "mock-fast",
        "model_deep": settings.model_deep if not settings.is_mock else "mock-deep",
    }


@router.post("/research")
async def research(payload: ResearchRequest, request: Request) -> StreamingResponse:
    """Investigación con streaming SSE. Eventos: stage, plan, sources, delta,
    thinking, reset, audit, done, error."""
    orchestrator = request.app.state.orchestrator

    async def event_stream():
        queue: asyncio.Queue[dict | None] = asyncio.Queue()

        async def worker() -> None:
            try:
                async for event in orchestrator.run(payload):
                    await queue.put(event)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                log.exception("fallo en el pipeline")
                await queue.put({"type": "error", "message": str(exc)[:400]})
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

    return StreamingResponse(
        event_stream(), media_type="text/event-stream", headers=SSE_HEADERS
    )


@router.post("/research/sync")
async def research_sync(payload: ResearchRequest, request: Request) -> dict:
    """Misma investigación sin streaming. Útil para curl, tests y depuración."""
    orchestrator = request.app.state.orchestrator
    final: dict | None = None
    try:
        async for event in orchestrator.run(payload):
            if event.get("type") == "done":
                final = event["result"]
            elif event.get("type") == "error":
                raise HTTPException(status_code=502, detail=event.get("message"))
    except HTTPException:
        raise
    except Exception as exc:
        log.exception("fallo en /research/sync")
        raise HTTPException(status_code=502, detail=str(exc)[:300]) from exc
    if final is None:
        raise HTTPException(status_code=502, detail="el pipeline no produjo resultado")
    return final


@router.get("/threads")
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
            }
            for thread in threads
        ]
    }


@router.get("/threads/{thread_id}")
async def get_thread(thread_id: str, request: Request) -> dict:
    thread = request.app.state.threads.get(thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="hilo no encontrado")
    return thread.model_dump(mode="json")


@router.delete("/threads/{thread_id}")
async def delete_thread(thread_id: str, request: Request) -> dict:
    deleted = request.app.state.threads.delete(thread_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="hilo no encontrado")
    return {"deleted": True, "thread_id": thread_id}
